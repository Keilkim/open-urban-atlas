"""A building that is put down on a house of an imported map takes its place."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_deformation import MODEL

ROOT = Path(__file__).resolve().parents[1]
LOT = '''()=>{const {version,sha256}=ATLAS.items['sidewalk.paving']
  return {...Recipes.create('raised','sidewalk.paving',-4000,9000,0,0,{site:true,repeat:3,walkHeightMm:3000}),version,sha256}}'''
# Outlines on the ground, in screen pixels: of the preview, and of what stands there.
PREVIEW = '''()=>{const m=document.querySelector('#world').getScreenCTM(),n=document.querySelector('#snapGuide polygon')
  return n.getAttribute('points').split(' ').map(p=>{const q=new DOMPoint(...p.split(',').map(Number)).matrixTransform(m);return [q.x,q.y]})}'''
FOOT = 'o=>AtlasConstraints.footprint(o)'
MEETS = '([a,b])=>AtlasMapClearance.prepare([{kind:"building",points:b}])(a)'
SHOWN = "()=>[...document.querySelectorAll('#draw .mapUnit')].map(n=>+n.dataset.id.slice(9)).filter(i=>i>4)"


def turned(x, y):
    return [round(x*.9271839-y*.3746066), round(x*.3746066+y*.9271839)]


def check(browser, source):
    context = browser.new_context(viewport=dict(width=1366, height=850), accept_downloads=True)
    page = context.new_page()
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def at(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [*turned(x, y), z])

    def save():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())

    # The file lists what came with the map as objects that carry their outline.
    def own(data):
        return [o for o in data['objects'] if 'mapPreset' not in o['options']]

    def shown(*houses):
        page.wait_for_timeout(60)
        assert sorted(page.evaluate(SHOWN)) == list(houses), (page.evaluate(SHOWN), page.inner_text('#hint'))

    def put(code, x, y):
        page.evaluate('code=>pickAsset(code)', code)
        page.mouse.move(*at(x-300, y-300))
        page.mouse.move(*at(x, y))
        page.wait_for_timeout(60)
        said = page.inner_text('#hint')
        page.mouse.click(*at(x, y))
        page.wait_for_timeout(60)
        return said

    # Draw a building to a size. It has to be the one that the preview showed.
    def draw(code, start, end):
        page.evaluate('code=>pickAsset(code)', code)
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=5)
        page.wait_for_timeout(60)
        # A drag shorter than the smallest building is still a press, and shows no size.
        seen, size = page.evaluate(PREVIEW), page.inner_text('#readout').split(' m')[0] if page.is_visible('#readout') else ''
        page.mouse.up()
        page.wait_for_timeout(60)
        rows = [o for o in own(save()) if o['code'] == code]
        assert len(rows) == 1 and size in page.inner_text('#hint'), (code, start, end, size, page.inner_text('#hint'))
        foot = page.evaluate(FOOT, rows[0])
        for (x, y), p in zip(foot, seen):
            q = page.locator('#world').evaluate("""(world,[x,y,z,a])=>{
              const [u,v]=AtlasBearing.rot([x,y],a),p=new DOMPoint((u-v)*.8660254,(u+v)/2-z).matrixTransform(world.getScreenCTM())
              return [p.x,p.y]}""", [x, y, rows[0]['position'][2], view-45])
            assert abs(p[0]-q[0]) < 2 and abs(p[1]-q[1]) < 2, ('preview', code, start, end, p, q)
        return foot

    view = 45
    try:
        page.goto((ROOT/source).as_uri(), timeout=40000)
        page.click('#blank')
        # A block with four streets, a lot and three houses, all of it slanted.
        R = 24000
        corners = [turned(x, y) for x, y in ((-R, -R), (R, -R), (R, R), (-R, R))]
        house = lambda x, y, w, d: dict(kind='building', style='house', floors=2, points=[turned(x+a*w/2, y+b*d/2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        block = [dict(kind='road', points=[a, b], widthMm=7200, walks=dict(right=dict(walkWidthMm=3000, walkHeightMm=150))) for a, b in zip(corners, corners[1:]+corners[:1])]
        block += [dict(kind='site', points=corners, axisDeg=22, walkHeightMm=200), house(-8000, -8000, 9000, 8000), house(8000, -8000, 9000, 9000), house(8000, 6000, 8000, 7000)]
        scene = dict(save(), objects=[], mapShapes=block, mapSource='OpenStreetMap', drawings={'drawing.1': dict(MODEL, kind='building')})
        page.set_input_files('#sceneFile', dict(name='block.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_selector('#draw .mapUnit', state='attached')
        page.click('#fit')
        shown(5, 6, 7)

        # Pressed on a house, a building stands right there. The preview says so.
        for code in ('building.villa', 'drawing.1', 'landmark.sungnyemun'):
            said = put(code, 8000, -8000)
            assert '지도 건물' in said and '숨김' in said, (code, said)
            rows = own(save())
            assert len(rows) == 1, (code, page.inner_text('#hint'), [(o['code'], o['position']) for o in rows])
            placed = rows[0]
            spot = turned(8000, -8000)
            off = max(abs(a-b) for a, b in zip(placed['position'], spot))
            assert off < (6200 if code.startswith('landmark') else 700), (code, placed['position'], spot)
            assert 6 not in page.evaluate(SHOWN) and 5 in page.evaluate(SHOWN), code
            assert '숨겼어요' in page.inner_text('#hint') and page.is_hidden('#mapCheckAssets'), page.inner_text('#hint')
            page.click('#undo')
            shown(5, 6, 7)
            page.click('#pointer')

        # The hand is on the picture of the house, not on the ground behind it: on the
        # roof it means that house as well, from every side.
        for view in (135, 225, 315, 45):
            for index in (5, 6, 7):
                roof = page.evaluate('''i=>{
                  const n=document.querySelector(`#draw .mapUnit[data-id$="${i}"]`),r=n.getBoundingClientRect()
                  return [r.x+r.width/2,r.y+r.height*.2]}''', index)
                page.evaluate("pickAsset('building.house')")
                page.mouse.move(roof[0]-4, roof[1]-3)
                page.mouse.move(*roof)
                page.wait_for_timeout(60)
                assert '숨김' in page.inner_text('#hint'), (index, page.inner_text('#hint'))
                page.mouse.click(*roof)
                shown(*[i for i in (5, 6, 7) if i != index])
                page.click('#undo')
                shown(5, 6, 7)
                page.click('#pointer')
            page.click('#chooseView')
            page.click(f'#paletteDirections [data-angle="{view}"]')

        # Drawn to a size from the roof or the wall of a house it takes that one as well,
        # whichever way the hand goes, and what it showed is what it builds.
        for view, code in ((45, 'building.commercial'), (135, 'building.villa'), (225, 'building.commercial'), (315, 'building.villa')):
            if view > 45:
                page.click('#chooseView')
                page.click(f'#paletteDirections [data-angle="{view}"]')
            for index, height, (dx, dy) in ((6, .25, (70, 45)), (6, .25, (-20, -80)), (5, .25, (-80, 30)), (7, .25, (10, 130)), (7, .8, (80, 35)), (5, .8, (0, 85))):
                x, y = page.evaluate('''([i,h])=>{
                  const r=document.querySelector(`#draw .mapUnit[data-id$="${i}"]`).getBoundingClientRect()
                  return [r.x+r.width*.45,r.y+r.height*h]}''', [index, height])
                draw(code, (x, y), (x+dx, y+dy))
                assert index not in page.evaluate(SHOWN), (view, code, index, height, dx, dy, page.inner_text('#hint'))
                page.click('#undo')
                shown(5, 6, 7)
                page.click('#pointer')
        page.click('#chooseView')
        page.click('#paletteDirections [data-angle="45"]')
        view = 45
        # On open ground in front of the house the corner lies under the hand. On a street
        # it ends before the walk, and on a raised lot in front of its wall.
        roof = at(8000, -8000, 6000)
        gap = lambda foot, x, y: min(max(abs(a-c), abs(b-d)) for (a, b), (c, d) in zip(foot, [turned(x, y)]*4))
        assert gap(draw('building.commercial', roof, at(16500, 500, 200)), 16500, 500) < 300
        page.click('#undo')
        foot = draw('building.commercial', roof, at(24000, -2000))
        assert not page.evaluate(MEETS, [foot, [turned(x, y) for x, y in ((17420, -30000), (30000, -30000), (30000, 30000), (17420, 30000))]]), foot
        shown(5, 7)
        page.click('#undo')
        shown(5, 6, 7)
        page.click('#redo')
        shown(5, 7)
        page.click('#undo')
        page.click('#pointer')
        block = save()
        hill = page.evaluate(LOT)
        page.set_input_files('#sceneFile', dict(name='raised.json', mimeType='application/json', buffer=json.dumps(dict(block, objects=block['objects']+[hill])).encode()))
        page.wait_for_selector('#draw [data-id="raised"]', state='attached')
        page.click('#fit')
        top = page.locator('#world').evaluate('''(world,[x,y,z])=>{const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM());return [p.x,p.y]}''', [-4000, 9000, 3000])
        foot = draw('building.commercial', at(-8000, -8000, 6000), top)
        shown(6, 7)
        assert not page.evaluate(MEETS, [foot, page.evaluate(FOOT, hill)]), foot
        page.click('#undo')
        page.click('#pointer')
        page.set_input_files('#sceneFile', dict(name='block.json', mimeType='application/json', buffer=json.dumps(block).encode()))
        page.wait_for_selector('#draw [data-id="raised"]', state='detached')
        page.click('#fit')
        shown(5, 6, 7)

        # Dragged away, it gives the house back, and hides the one it is put on.
        put('building.villa', 8000, -8000)
        page.click('#finishPick')
        shown(5, 7)
        page.mouse.move(*at(8000, -8000))
        page.mouse.down()
        page.mouse.move(*at(0, 0), steps=6)
        page.mouse.move(*at(-8000, 9000), steps=6)
        shown(5, 6, 7)
        page.mouse.move(*at(-8000, -8000), steps=6)
        shown(6, 7)
        page.mouse.up()
        shown(6, 7)
        assert '숨겼어요' in page.inner_text('#hint'), page.inner_text('#hint')
        # A copy goes where no house has to make room. Without such a place it says so.
        copied = page.evaluate(SHOWN)
        page.keyboard.press('Control+d')
        assert page.evaluate(SHOWN) == copied and len(own(save())) == 2, page.inner_text('#hint')
        page.click('#undo')
        page.click('#redo')
        page.click('#undo')
        page.mouse.click(*at(-8000, -8000))
        # Nothing of the map is lost on the way.
        kept = save()
        assert len(own(kept)) == 1 and len(kept['objects']) == 9
        page.keyboard.press('Delete')
        shown(5, 6, 7)
        assert not errors, errors
        print('PASS', source, '· villa, own building and landmark on a map house, sizes drawn from its roof and walls, undo, drag, delete, file')
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as browser:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(browser, entry)
