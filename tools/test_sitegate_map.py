"""python3 -B tools/test_sitegate_map.py [--index] [picture folder]
The entrance of a building site on a slanted street of a map, by hand: the walk opens, moves along, and comes back with undo."""
import json, math, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
args = [a for a in sys.argv[1:] if not a.startswith('--')]
page_file = ROOT / ('index.html' if '--index' in sys.argv else 'Open-Urban-Atlas.html')
FENCE, GATE, TREE = 'street_furniture.construction_fence', 'street_furniture.construction_gate', 'landscape.sapling'
DEG = 41.33

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_page(viewport={'width': 1440, 'height': 920}, accept_downloads=True)
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(page_file.as_uri())
    page.click('#blank')

    def world(x, y):
        a = math.radians(DEG)
        return x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)

    def pt(x, y, z=0):
        return page.locator('#world').evaluate("""(a,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const p=new DOMPoint((u-v)*.8660254,(u+v)/2-z).matrixTransform(a.getScreenCTM())
          return [p.x,p.y]}""", [*world(x, y), z])

    def save():
        page.click('#save')
        with page.expect_download() as d:
            page.click('#jsonOut')
        return json.loads(d.value.path().read_text())

    def load(doc):
        page.click('#blank')
        page.set_input_files('#sceneFile', dict(name='map.json', mimeType='application/json', buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw .unit', state='attached')

    def shot(name):
        if args:
            page.wait_for_timeout(250)
            page.screenshot(path=str(Path(args[0]) / (name + '.png')))

    of = lambda doc, code: [o for o in doc['objects'] if o['code'] == code]
    ways = lambda: page.locator('#draw [data-site-way]').count()
    # The walk that is drawn at a place: its height, or none.
    level = lambda doc, x, y: page.evaluate('''([doc,p])=>{const s=AtlasScene.decode(doc)
      return AtlasMapOrient.surface(AtlasAccess.openMap(s.mapShapes,s.objects),p)?.z}''', [doc, list(world(x, y))])
    streets = lambda doc: page.evaluate('doc=>AtlasScene.decode(doc).mapShapes', doc)

    fence = page.evaluate("""([deg,FENCE])=>{
      const {rotation,mapAngleDeg}=AtlasMapOrient.split(deg),{version,sha256}=ATLAS.items[FENCE],[x,y]=AtlasBearing.rot([0,8300,0],deg)
      return {...Recipes.create('f',FENCE,x,y,rotation,0,{repeat:9,mapAngleDeg}),version,sha256}}""", [DEG, FENCE])
    doc = dict(save(), view=45, objects=[fence], mapSource='OpenStreetMap', mapShapes=[
        dict(kind='road', points=[[round(n) for n in world(x, 0)] for x in (-24000, 24000)], widthMm=4000,
             walks=dict(right=dict(walkWidthMm=3000, walkHeightMm=150)))])
    load(doc)
    plain = save()
    assert ways() == 0 and level(plain, 0, 3500) == 150

    # On its way the entrance shows what it will open. Put down, the walk is open.
    page.evaluate('c=>pickAsset(c)', GATE)
    page.mouse.move(*pt(0, 8300, 1200))
    page.wait_for_timeout(150)
    assert page.locator('#snapGuide polygon').count() == 1 and page.inner_text('#hint') == '울타리 세 칸이 입구로 바뀌어요.'
    shot('map-hover')
    page.mouse.click(*pt(0, 8300, 1200))
    page.click('#finishPick')
    before = save()
    gate, = of(before, GATE)
    assert ways() == 1 and [level(before, x, 3500) for x in (-3200, -2800, 0, 2800, 3200)] == [150, 0, 0, 0, 150]
    assert streets(before) == streets(plain), 'the map itself is as it was'
    shot('map-gate')

    # A tree or a crossing in the way is refused, beside it is room.
    for code, y, far in ((TREE, 3500, 9000), ('crossing.assembly', 0, 14000)):
        page.evaluate('c=>pickAsset(c)', code)
        page.mouse.click(*pt(0, y))
        assert '입구 앞' in page.locator('#obstacle').text_content() + page.inner_text('#hint'), (code, page.inner_text('#hint'))
        page.mouse.click(*pt(far, y))
        page.keyboard.press('Escape')
        now = save()
        assert len(of(now, TREE)) + len(streets(now)[0].get('crossings', [])) == 1, code
        page.click('#undo')
        assert save()['objects'] == before['objects'] and streets(save()) == streets(before), code

    # Along the fence, and with the fence: the old way closes and the new one opens.
    page.click('#pointer')
    page.mouse.click(*pt(0, 8300, 5150))
    page.click('#moveHere')
    page.mouse.click(*pt(4800, 8300, 1200))
    moved = save()
    assert level(moved, 4800, 3500) == 0 and level(moved, 0, 3500) == 150 and ways() == 1
    page.click('#undo')
    assert save()['objects'] == before['objects']

    # Without its street nothing is open, and undo brings back both.
    page.keyboard.press('Escape')
    page.mouse.click(*pt(-15000, 0))
    # A wider street takes ground from the walk, which moves out with its way.
    if not page.is_visible('#map-widthMm'):
        page.click('#toggleProperties')
    page.fill('#map-widthMm', '6')
    page.press('#map-widthMm', 'Enter')
    wide = save()
    assert streets(wide)[0]['widthMm'] == 6000 and ways() == 1 and level(wide, 0, 5500) == 0 and level(wide, 5000, 5500) == 150
    page.click('#undo')
    assert streets(save()) == streets(before) and ways() == 1
    page.keyboard.press('Escape')
    page.mouse.click(*pt(-15000, 0))
    page.keyboard.press('Delete')
    gone = save()
    assert not gone.get('mapShapes') and ways() == 0 and len(of(gone, GATE)) == 1, gone.get('mapShapes')
    page.click('#undo')
    back = save()
    assert streets(back) == streets(before) and ways() == 1
    # Without the entrance the walk is whole again.
    page.keyboard.press('Escape')
    page.mouse.click(*pt(0, 8300, 5150))
    page.keyboard.press('Delete')
    assert ways() == 0 and level(save(), 0, 3500) == 150
    page.click('#undo')
    assert ways() == 1
    load(before)
    assert save()['objects'] == before['objects'] and ways() == 1
    for view in (135, 225, 315):
        load({**before, 'view': view})
        assert ways() == 1
        shot('map-%d' % view)
    assert not errors, errors
    browser.close()
print('PASS · an entrance on a slanted street of a map: preview, open walk, tree, crossing, moves, street deleted and back, saved file')
