"""Where a stream, a footbridge, a roundabout, a public building and a raised lot meet, with the mouse and in files:
turning, light, steps to undo, copies, a space of one's own, files that cannot be drawn, slopes and the words of the search."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ROAD, WALK, RING, STREAM, BRIDGE, FOUR = 'road.straight', 'sidewalk.paving', 'road.intersection.roundabout', 'water.stream', 'crossing.footbridge', 'road.intersection.four_way'
# How much of the plain picture of a large drawing is painted at each of some places.
PAINTED = """places=>{
  const sheet=document.getElementById('masses'),ctx=sheet.getContext('2d',{willReadFrequently:true}),b=sheet.getBoundingClientRect()
  return places.map(([x,y])=>ctx.getImageData(Math.round((x-b.x)*sheet.width/b.width),Math.round((y-b.y)*sheet.height/b.height),1,1).data[3])
}"""
SHADOWS = "()=>document.querySelectorAll('#draw [data-shadow=sun] path').length"


def lot(y, depth, high):
    """The strips of a lot of 36 m with its middle at y."""
    return [[f'lot{i}', WALK, 0, y - depth / 2 + 1500 + 3000 * i, 0, 0, dict(site=True, pavingGroup='lot', repeat=12, walkWidthMm=3000, walkHeightMm=high)]
            for i in range(depth // 3000)]


def trees(*rows):
    """Rows of 50 trees. With more than 150 things the view turns as a plain picture."""
    return [[f'tree{k}-{i}', 'landscape.zelkova', 3000 * i - 73500, y, 0, 0, {}] for k, y in enumerate(rows) for i in range(50)]


class Editor:
    def __init__(self, browser):
        self.page = p = browser.new_page(viewport=dict(width=1500, height=1000), offline=True, accept_downloads=True)
        p.set_default_timeout(20000)
        self.errors = []
        p.on('pageerror', lambda e: self.errors.append(str(e).split('\n')[0]))
        p.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        p.goto((ROOT / 'index.html').as_uri(), timeout=60000)

    def sound(self):
        assert not self.errors, self.errors[:3]

    def scene(self, *rows, **more):
        """Things as [id, code, x, y, z, rotation, options]."""
        return self.page.evaluate("""([rows,more])=>({...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:rows.map(([id,code,x,y,z,turn,options])=>{
            const {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,x,y,turn,z,options),version,sha256}
        }),...more})""", [rows, more])

    def open(self, scene):
        """Open a file. Returns the sentence with which it is refused, or nothing."""
        p = self.page
        p.evaluate("()=>{document.getElementById('hint').textContent=''}")
        p.set_input_files('#sceneFile', dict(name='meeting.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        p.wait_for_function("()=>!document.getElementById('fileNotice').hidden||document.getElementById('hint').textContent.includes('작업본을 열었어요')")
        p.wait_for_timeout(150)
        return '' if p.is_hidden('#fileNotice') else p.inner_text('#fileNotice')

    def show(self, *rows, **more):
        said = self.open(self.scene(*rows, **more))
        assert not said, said
        self.page.click('#fit')
        self.page.wait_for_timeout(150)

    def file(self):
        self.page.click('#save')
        with self.page.expect_download() as output:
            self.page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())

    def objects(self):
        return {o['instanceId']: o for o in self.file()['objects']}

    def point(self, x, y, z=0):
        """Where a place is seen, from every side."""
        return self.page.evaluate("""([x,y,z])=>{
            const B=AtlasBearing,[a,b]=B.rot([x,y],Number(document.getElementById('viewHeading').value)-45)
            const q=new DOMPoint(.8660254*(a-b),(a+b)/2*B.g-z*B.h).matrixTransform(document.getElementById('world').getScreenCTM())
            return [q.x,q.y]
        }""", [x, y, z])

    def click(self, *at):
        self.page.mouse.move(*self.point(*at))
        self.page.wait_for_timeout(100)
        self.page.mouse.click(*self.point(*at))
        self.page.wait_for_timeout(200)

    def drag(self, start, end):
        mouse = self.page.mouse
        mouse.move(*self.point(*start))
        mouse.down()
        mouse.move(*self.point(*end), steps=12)
        mouse.up()
        self.page.wait_for_timeout(300)

    def escape(self):
        self.page.keyboard.press('Escape')
        self.page.keyboard.press('Escape')

    def undo(self):
        self.page.keyboard.press('Control+z')
        self.page.wait_for_timeout(250)

    def select(self, *at):
        self.escape()
        self.click(*at)
        if self.page.get_attribute('#toggleProperties', 'aria-pressed') != 'true':
            self.page.click('#toggleProperties')

    def hold(self, dx, *places):
        """Turn with the wheel button and keep it down. All these places are painted in every step."""
        mouse = self.page.mouse
        mouse.move(760, 900)
        mouse.down(button='middle')
        for i in range(1, 5):
            mouse.move(760 + dx * i / 4, 900)
            self.page.wait_for_timeout(100)
            self.sound()
            # The first of these only leaves the slack of the hand.
            if i > 1:
                self.painted(*places)

    def release(self):
        self.page.mouse.up(button='middle')
        self.page.wait_for_function("()=>document.getElementById('masses').hidden&&!canvas.classList.contains('orbiting')")

    def painted(self, *places):
        self.page.wait_for_function("()=>!document.getElementById('masses').hidden")
        found = self.page.evaluate(PAINTED, [self.point(*at) for at in places])
        assert all(found), list(zip(places, found))


def larger_drawing(e, browser):
    """A larger drawing with a lift at its footbridge keeps everything while it turns and while its light changes."""
    p = e.page
    e.show(['road', ROAD, 0, 0, 0, 0, dict(lengthMm=60000, roadWidthMm=7200)],
           *[[f'walk{x}{y}', WALK, x, y, 0, 0, dict(repeat=6, walkWidthMm=6000, walkHeightMm=150)] for x in (-18000, 0, 18000) for y in (-6600, 6600)],
           ['bridge', BRIDGE, 0, 0, 0, 0, dict(widthMm=3000, lift=True, liftA=True, liftB=True, roadWidthMm=7200, stairWidthMm=1500, stairA='right', stairB='right')],
           ['stream', STREAM, 0, 24000, 0, 0, dict(widthMm=60000)], *lot(-24000, 24000, 3000),
           ['library', 'building.public', 0, -24000, 3000, 0, p.evaluate("AtlasLots.preset('library')")], *trees(-42000, -46000, 40000, 44000),
           environment=p.evaluate('AtlasDaylight.presets.day'))
    whole = e.file()
    # The deck, the roof, the wall and the top of the lot, and the wall under the far bank of the stream.
    places = [(0, 0, 5250), (0, -24000, 6000), (17000, -12000, 1500), (17500, -20000, 3000), (-20000, 16000, -1500)]
    e.hold(240, *places)
    e.release()
    turned = e.file()
    assert turned['objects'] == whole['objects'] and turned['view'] != whole['view'], 'only the view is another'

    # The hour and the lamps paint the same plain picture.
    slider = p.locator('#lightHours').bounding_box()
    y = slider['y'] + slider['height'] / 2
    ring = p.locator('#lightHours i').bounding_box()
    p.mouse.move(ring['x'] + ring['width'] / 2, ring['y'] + ring['height'] / 2)
    p.mouse.down()
    for part in (.5, .75, .95):
        p.mouse.move(slider['x'] + slider['width'] * part, y, steps=3)
        p.wait_for_timeout(100)
        e.sound()
        e.painted(*places)
    p.mouse.up()
    p.wait_for_function("()=>document.getElementById('masses').hidden")
    assert e.file()['environment']['time'] > 60


def lot_at_roundabout(e, browser):
    """A lot over the corner of a roundabout is raised by half a metre, saved and lowered again."""
    p = e.page
    e.show(['ring', RING, 0, 0, 0, 0, dict(ring='mini', roadWidthMm=7200)],
           *[[f'walk{i}', WALK, -12500, y, 0, 90, dict(walkHeightMm=150, repeat=1, pavingGroup='walk')] for i, y in enumerate((-18500, -15500, -12500))])
    before = e.objects()
    p.click('[data-shelf=road]')
    if not p.locator('[data-brush=site]:visible').count():
        p.click(f'#tiles [data-code="{WALK}"]')
    p.locator('[data-brush=site]:visible').first.click()
    for _ in range(4):
        p.click('#decrease')
    e.drag((-24500, -17500), (-15500, -2500))
    flat = e.objects()
    assert len(flat) > len(before)
    e.select(-22000, -12000)
    p.fill('#plotHeight', '0.5')
    p.press('#plotHeight', 'Enter')
    p.wait_for_timeout(300)
    e.sound()
    assert {o['options']['walkHeightMm'] for o in e.objects().values() if o['options'].get('site')} == {500}
    e.undo()
    assert e.objects() == flat, 'one step back is the lot at the height of the kerb'


def own_space_on_lot(e, browser):
    """A space of one's own on a raised lot is seen whole, turned, saved and opened again."""
    p, high = e.page, 3000
    e.show(*lot(0, 24000, high), *trees(-24000, 24000, 28000, 32000))
    drawing = dict(nameKo='물빛 정원', kind='space', widthMm=8000, depthMm=6000, heightMm=100, profile=[[0, 0], [1, 0], [1, 1], [0, 1]], color='#94bb79', details=[],
                   faces=dict(top=dict(color='#94bb79', details=[dict(x=0, y=.35, w=1, h=.24, color='#f4dbaf'), dict(x=.32, y=.27, w=.3, h=.4, color='#c9785d')])))
    data = json.dumps(dict(format='open-urban-atlas.facility', schemaVersion=1, drawing=drawing)).encode()
    p.set_input_files('#sceneFile', dict(name='garden.facility.json', mimeType='application/json', buffer=data))
    p.wait_for_selector('#drawingDialog[open]')
    p.click('#drawingPlace')
    p.wait_for_selector('#drawingDialog', state='hidden')
    e.escape()
    p.click('#fit')
    e.sound()
    saved = e.file()
    [garden] = [o for o in saved['objects'] if o['code'].startswith('drawing.')]
    x, y, z = garden['position']
    assert z == high and abs(x) < 12000 and abs(y) < 9000, garden
    e.hold(100, (x, y, high), (15000, 0, high))
    e.release()

    # Another day in another window.
    again = Editor(browser)
    said = again.open(saved)
    assert not said, said
    again.page.click('#fit')
    assert again.page.locator(f'#draw [data-id^="{garden["instanceId"]}"]').count()
    assert again.file()['objects'] == saved['objects']
    again.sound()
    again.page.close()


def shadows_come_back(e, browser):
    """With a stream and a raised lot the shadows go down to nothing and come back."""
    p = e.page
    e.show(['stream', STREAM, 0, 9000, 0, 0, {}], *lot(-15000, 24000, 3000),
           ['library', 'building.public', 0, -15000, 3000, 0, p.evaluate("AtlasLots.preset('library')")], environment=p.evaluate('AtlasDaylight.presets.day'))
    if p.get_attribute('#lightMore', 'aria-expanded') == 'false':
        p.click('#lightMore')
    slider = p.locator('[data-light=shadow]')
    slider.focus()
    assert p.evaluate(SHADOWS)
    p.keyboard.press('Home')
    p.wait_for_timeout(200)
    assert slider.input_value() == '0' and not p.evaluate(SHADOWS)
    # Drawn once more from another side while there are none.
    p.mouse.move(760, 900)
    p.mouse.down(button='middle')
    p.mouse.move(900, 900, steps=4)
    e.release()
    slider.focus()
    for _ in range(4):
        p.keyboard.press('PageUp')
    p.wait_for_timeout(300)
    e.sound()
    assert int(slider.input_value()) > 0 and p.evaluate(SHADOWS) > 1, 'of the lot and of the house'


def file_not_drawn(e, browser):
    """A file that cannot be drawn is refused in words, and the open scene stays as it was."""
    p = e.page
    e.show(['cherry', 'landscape.cherry', 0, 0, 0, 0, {}], ['person', 'people.walking', 2000, 0, 0, 0, {}])
    before, water = e.file(), e.scene(['stream', STREAM, 0, 0, 0, 0, {}])
    # Every fault found so far is corrected. So the painter of streams fails here on purpose, once.
    p.evaluate("""()=>{
        const draw=AtlasStreams.draw
        AtlasStreams.draw=()=>{AtlasStreams.draw=draw;throw TypeError('undefined is not iterable')}
    }""")
    said = e.open(water)
    assert '그릴 수 없어 열지 않았어요' in said and 'undefined' not in said, said
    assert e.file() == before
    assert p.is_disabled('#redo'), 'the refused file does not come back with 다시 실행'
    assert p.evaluate("[...document.querySelectorAll('#draw>[data-id]')].map(n=>n.dataset.id.split('/')[0]).sort()") == ['cherry', 'person']
    p.evaluate("pickAsset('landscape.ginkgo')")
    e.click(-3000, 3000)
    e.escape()
    assert len(e.objects()) == 3
    e.undo()
    assert e.file() == before
    e.sound()

    # A crossing deep under a stream comes only from a file edited by hand. It opens, and goes on.
    sunken = e.scene(['low', 'road.intersection.four_way', 0, 0, 0, 0, {}], ['stream', STREAM, 0, 0, 150, 0, {}])
    said = e.open(sunken)
    assert not said, said
    assert len(e.objects()) == 2
    e.sound()


def middle_junction(e, browser):
    """The middle one of three junctions in a row is deleted. The street runs through, and comes and goes with the step."""
    p = e.page
    e.show(['west', FOUR, 0, 0, 0, 0, {}], ['middle', FOUR, 37200, 0, 0, 0, {}], ['east', FOUR, 74400, 0, 0, 0, {}])
    before = e.objects()
    e.select(37200, 0)
    p.keyboard.press('Delete')
    p.wait_for_timeout(300)
    now = e.objects()
    street, = [o for o in now.values() if o['code'] == ROAD]
    assert 'middle' not in now and street['position'][:2] == [37200, 0] and street['options']['lengthMm'] == 37200, now
    e.undo()
    assert e.objects() == before


def lot_beside_two(e, browser):
    """A lot dragged on to a high one and a low one becomes part of the high one and ends at the other."""
    lot = lambda key, x, y, mm, deep=3000: [key, WALK, x, y, 0, 0, dict(lengthMm=12000, site=True, walkHeightMm=mm, walkWidthMm=deep, pavingGroup=key)]
    e.show(lot('high', 0, 0, 3000), lot('low', 0, 9000, 0), lot('mine', -24000, 4500, 0, 9000))
    e.select(-24000, 4500)
    e.drag((-24000, 4500), (-3000, 4000))
    lots = e.objects().values()
    def box(o):
        along, across = o['options'].get('lengthMm') or 3000 * o['options'].get('repeat', 1), o['options'].get('walkWidthMm', 3000)
        w, d = (across, along) if o['rotation'] % 180 else (along, across)
        x, y = o['position'][:2]
        return x - w / 2, y - d / 2, x + w / 2, y + d / 2
    for a in lots:
        for b in lots:
            if a['options']['walkHeightMm'] < b['options']['walkHeightMm']:
                p, q = box(a), box(b)
                assert min(p[2], q[2]) - max(p[0], q[0]) < 11 or min(p[3], q[3]) - max(p[1], q[1]) < 11, (a, b)
    assert len([o for o in lots if o['options']['walkHeightMm'] == 3000]) > 1, 'it has become part of the high one'


def lot_over_many(e, browser):
    """A lot drawn slowly over a low and a high one leaves none of its cut pieces behind on the way."""
    lot = lambda key, x, y, mm, deep=3000: [key, WALK, x, y, 0, 0, dict(lengthMm=12000, site=True, walkHeightMm=mm, walkWidthMm=deep, pavingGroup=key)]
    scene = [lot('high', 0, 0, 3000), lot('low', 0, 9000, 150), lot('mine', -24000, 4500, 150, 9000)]
    def drag(*places):
        e.select(-24000, 4500)
        mouse = e.page.mouse
        mouse.move(*e.point(-24000, 4500))
        mouse.down()
        for at in places:
            mouse.move(*e.point(*at))
        mouse.up()
        e.page.wait_for_timeout(300)
    e.show(*scene)
    before = e.objects()
    way = [(-24000 + 700 * i, 4500 - 15 * i) for i in range(1, 31)]
    drag(*way, *reversed(way), (-24000, 4500))
    assert e.objects() == before, 'back where it was, nothing is left behind'
    drag(*way, *reversed(way), (-24000, 5500), (-24000, 7500))
    now = e.objects()
    assert len(now) == 3 and now['mine'] != before['mine'] and now['high'] == before['high'] and now['low'] == before['low'], sorted(now)
    e.undo()
    assert e.objects() == before


def slope_under_stream(e, browser):
    """A slope is refused while there is a stream. The dialog stays open, and level ground is taken."""
    p = e.page
    e.show(['road', ROAD, 0, 0, 0, 0, dict(lengthMm=40000)], ['stream', STREAM, 0, 0, 0, 90, dict(widthMm=50000)])
    before = e.objects()
    p.click('#more')
    p.click('#openParks')
    p.click('[data-park-tab=terrain]')
    p.fill('#terrainGrade', '15')
    p.click('#terrainSet')
    p.click('#parksApply')
    p.wait_for_timeout(200)
    assert p.locator('#parksDialog[open]').count(), 'the dialog waits for another choice'
    assert '하천이 있는 장면에는 지형을 적용할 수 없어요' in p.inner_text('#parkStatus')
    p.click('#terrainClear')
    p.click('#parksApply')
    p.wait_for_selector('#parksDialog', state='hidden')
    now = e.file()
    assert 'terrain' not in now and {o['instanceId']: o for o in now['objects']} == before


def cut_is_a_step(e, browser):
    """A sidewalk that is only cut by a drag, not moved, can be brought back."""
    walks = [[k, WALK, x, 0, 0, 0, dict(walkHeightMm=150, repeat=1, pavingGroup='walk')] for k, x in (('a', -25000), ('b', -28000), ('last', -49000))]
    e.show(['ring', RING, 0, 0, 0, 0, dict(ring='small')], *walks, ['across', ROAD, -32500, 11500, 0, 90, dict(roadWidthMm=16200, lengthMm=31200)])
    before = e.objects()
    e.click(-49000, 0)
    e.drag((-49000, 0), (-48000, 0))
    now = e.objects()
    assert now != before and len(now) == len(before), 'the last cell is shorter'
    e.undo()
    after = e.objects()
    assert after == before, after.get('last', 'an older step was undone')


def copy_on_crossing(e, browser):
    """A copied street does not make a junction out of a crossing. The reason is said."""
    p = e.page
    e.show(['main', ROAD, 0, 0, 0, 90, dict(lengthMm=60000)], ['side', ROAD, 13600, -20000, 0, 0, dict(lengthMm=20000, roadWidthMm=6000)],
           ['cross', 'crossing.assembly', 0, 0, 0, 90, dict(roadWidthMm=7200)])
    before = e.objects()
    e.select(16000, -20000)
    p.click('#copy')
    e.click(13600, 0)
    said = p.inner_text('#obstacle')
    e.escape()
    assert '횡단보도가 직선 구간을 벗어나요' in said, said or 'the copy was laid'
    assert e.objects() == before
    # Where nothing is in the way it is laid.
    e.select(16000, -20000)
    p.click('#copy')
    e.click(13600, 20000)
    e.escape()
    assert len(e.objects()) == 4


def words(e, browser):
    """강 finds the stream, and the help window counts the sets as the shelf does."""
    p = e.page
    p.click('#blank')
    p.wait_for_timeout(200)
    p.fill('#query', '강')
    p.wait_for_timeout(250)
    p.press('#query', 'Enter')
    e.click(0, 0)
    e.escape()
    placed = [o['code'] for o in e.objects().values()]
    assert placed == [STREAM], placed
    p.fill('#query', '')
    if p.is_hidden('#help'):
        p.click('#more')
    p.click('#help')
    said = p.inner_text('#assetSummary')
    assert '세트 18종' in said, said
    p.keyboard.press('Escape')


CASES = (larger_drawing, lot_at_roundabout, own_space_on_lot, shadows_come_back, file_not_drawn, middle_junction, lot_beside_two, lot_over_many, slope_under_stream, cut_is_a_step, copy_on_crossing, words)


def check(browser):
    e = Editor(browser)
    for case in CASES:
        case(e, browser)
        e.sound()
        print('ok', case.__doc__.split('\n')[0], flush=True)
    e.page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        check(browser)
        browser.close()
        print('PASS · streams, footbridges, roundabouts, public buildings and raised lots together, turned, lit, cut, copied, saved and opened again')
