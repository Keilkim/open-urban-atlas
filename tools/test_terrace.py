"""A lot pulled up as a flat block: its grip and its number, walls down to whatever lies at their foot, the order of
what stands before, on and behind it, shadows that end at its edge, joining, streets through it, files, exports, phone."""
import base64
import json
import re
import sys

from playwright.sync_api import expect, sync_playwright
from test_free_orbit import ISO, View
from test_map_controls import save
from test_massing import DAY, NIGHT, pixels
from test_mapimport import ROOT, download, upload

LOT, ROAD = 'sidewalk.paving', 'road.straight'
TOP = 4000
SITE = dict(site=True, pavingGroup='hill')
# Objects as [id, code, x, y, z, options]. One lot of two strips. A walk and the bare
# page at the foot of one side, a lower lot, a street and nothing at the others.
GROUND = [
    ['west', LOT, -6000, 0, 0, dict(SITE, lengthMm=12000, walkWidthMm=12000, walkHeightMm=150)],
    ['east', LOT, 6000, 0, 0, dict(SITE, lengthMm=12000, walkWidthMm=12000, walkHeightMm=150)],
    ['low', LOT, 18000, 0, 0, dict(site=True, pavingGroup='low', lengthMm=12000, walkWidthMm=12000, walkHeightMm=1000)],
    ['walk', LOT, -6000, 7500, 0, dict(lengthMm=12000, walkWidthMm=3000, walkHeightMm=150)],
    ['street', ROAD, 0, -9600, 0, dict(lengthMm=52000)],
]
ON_TOP = [
    ['villa', 'building.villa', -6500, -1500, 150, dict(buildingType='piloti', widthMm=9000, depthMm=7000, floors=3)],
    ['tree', 'landscape.tree', 9000, -4000, 150, {}],
    ['car', 'vehicle.car', 4000, 3000, 150, {}],
    ['sign', 'traffic_control.sign', 10000, 4500, 0, {}],
]
# One person 80 cm in front of every wall: side, place, height of the ground there and what it is.
PEOPLE = {'right': (12800, 4500, 1000, 'low'), 'left': (-12800, -3000, 0, None), 'front': (-9000, 6800, 150, 'walk'), 'back': (4000, -6800, 0, 'street')}
# Where a wall is looked at: a place on its edge, half way between two of its joints.
WALLS = {'right': (12000, 500, 1000, 'low'), 'left': (-12000, 3500, 0, None), 'front': (-4500, 6000, 150, 'walk'), 'back': (500, -6000, 0, 'street')}
# The topmost object under each point of the window. Its grips and frames do not count.
SEEN = """points=>points.map(([x,y])=>{
  const n=document.elementsFromPoint(x,y).find(n=>n.closest('#draw>[data-id]'))
  return n?n.closest('#draw>[data-id]').dataset.id.split('/')[0]:null
})"""
GRIP = "()=>{const b=document.querySelector('#highlight [data-grip=walkHeightMm] circle').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]}"
SCALE = "()=>world.getScreenCTM().a*AtlasBearing.h"


class Lot(View):
    def open(self, *more, things=ON_TOP, **values):
        """The lot at the height of a kerb, with everything around it and on it."""
        rows, p = GROUND + things + list(more), self.page
        data = p.evaluate("""([rows,values])=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,objects:rows.map(([id,code,x,y,z,options])=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create(id,code,x,y,0,z,options),version,sha256}
        }),...values})""", [rows, values])
        upload(p, '#sceneFile', 'lot.json', json.dumps(data).encode())
        p.wait_for_function("ids=>ids.every(id=>draw.querySelector('[data-id=\"'+id+'\"]'))", arg=[row[0] for row in rows])
        self.rests((values.get('view', 45) + values.get('viewOffsetDeg', 0)) % 360, values.get('pitchDeg', ISO))

    def rows(self):
        return {o['instanceId']: o for o in save(self.page)['objects']}

    def heights(self):
        """Of its strips and of what stands on it. A sign lies at the level of the street, only a raised lot lifts it."""
        rows = self.rows()
        high = {rows[k]['options']['walkHeightMm'] for k in ('west', 'east')}
        on = {k: round(rows[k]['position'][2]) for k, *_ in ON_TOP}
        assert on.pop('sign') == (max(high) if max(high) > 200 else 0), (high, on)
        return high, set(on.values())

    def press(self, at):
        self.page.touchscreen.tap(*at) if self.touch else self.page.mouse.click(*at)

    def select(self, z=150):
        """Press the lot where nothing else stands, in this view."""
        p = self.page
        for x, y in ((0, 4500), (0, -5500), (10500, 1000), (-11500, 5000)):
            at = self.pixel(x, y, z)
            if p.evaluate(SEEN, [at])[0] in ('west', 'east'):
                break
        self.press(at)
        expect(p.locator('#highlight [data-grip=walkHeightMm]')).to_have_count(1)

    def panel(self):
        p = self.page
        if p.is_hidden('#plotHeight'):
            p.locator('#objectTools button:visible', has_text='속성').click()
        expect(p.locator('#plotHeight')).to_be_visible()

    def height(self, metres):
        p = self.page
        self.panel()
        p.fill('#plotHeight', str(metres))
        p.press('#plotHeight', 'Enter')

    def drag(self, a, b, up=True):
        mouse = self.page.mouse
        mouse.move(*a)
        mouse.down()
        mouse.move(*b, steps=6)
        if up:
            mouse.up()

    def facing(self):
        """The walls that this camera sees."""
        dx, dy, *_ = self.page.evaluate("()=>AtlasBearing.camera(Number(document.getElementById('viewHeading').value))")
        return [('right' if dx > 0 else 'left'), ('front' if dy > 0 else 'back')]


def grip(v):
    """One grip up and down. It stays under the hand from every side, and one pull is one step back."""
    p = v.page
    for camera, snap in (({}, True), (dict(view=135), True), (dict(view=225), False), (dict(view=315), True), (dict(view=45, viewOffsetDeg=25, pitchDeg=50), True), (dict(view=225, viewOffsetDeg=-20, pitchDeg=22), False)):
        v.open(**camera)
        if p.get_attribute('#snap', 'aria-pressed') != str(snap).lower():
            p.click('#snap')
        v.select()
        assert p.locator('#highlight [data-axis="2"]').count() == 1
        before, at, scale = v.rows(), p.evaluate(GRIP), p.evaluate(SCALE)
        # Somewhere between two steps of the grid.
        up, step = 2580 * scale, 500 if snap else 100
        v.drag(at, (at[0] + 9, at[1] - up), up=False)
        high = round(float(re.fullmatch(r'높이 ([\d.]+) m', p.inner_text('#readout'))[1]) * 1000)
        assert high % step == 0 and abs(high - 2730) <= step / 2 + 1 / scale, (camera, high)
        now = p.evaluate(GRIP)
        assert abs(now[1] - at[1] + (high - 150) * scale) < 2 and abs(now[0] - at[0]) < 2, (camera, at, now, up)
        p.mouse.up()
        assert v.heights() == ({high}, {high}), (camera, v.heights())
        p.click('#undo')
        assert v.rows() == before
        p.click('#redo')
        assert v.heights() == ({high}, {high})
        # Down again it finds the heights of a kerb, and the street at the bottom.
        v.select(high)
        at = p.evaluate(GRIP)
        v.drag(at, (at[0], at[1] + high * scale + 30))
        assert v.heights() == ({0}, {0})
    if p.get_attribute('#snap', 'aria-pressed') != 'true':
        p.click('#snap')


def number(v):
    """The same height as one number in 속성, with steps, limits and one short sentence."""
    p = v.page
    v.open()
    v.select()
    v.panel()
    assert p.input_value('#plotHeight') == '0.15'
    for typed, shown, hint in (('3', '3', '3 m로 바꿨어요'), ('7.33', '7.3', '7.3 m로'), ('20', '12', '0 m부터 12 m까지예요'), ('-1', '0', '0 m부터 12 m까지예요'), ('0.2', '0.2', '20 cm로')):
        v.height(typed)
        assert p.input_value('#plotHeight') == shown and hint in p.inner_text('#hint'), (typed, p.input_value('#plotHeight'), p.inner_text('#hint'))
        assert v.heights() == ({round(float(shown) * 1000)},) * 2
    seen = []
    for button, count in (('#plotHeightMore', 3), ('#plotHeightLess', 6)):
        for _ in range(count):
            p.click(button)
            seen.append(p.input_value('#plotHeight'))
    assert seen == ['0.5', '1', '1.5', '1', '0.5', '0.2', '0.15', '0.1', '0'], seen
    assert p.is_disabled('#plotHeightLess')
    # The words of a hillside lead to the card 대지.
    for word in ('언덕', '단', '계단식', '옹벽', '축대'):
        p.fill('#query', word)
        assert p.locator('#tiles button:visible').first.inner_text().strip().startswith('대지'), word
    p.fill('#query', '')


def sides(v):
    """Every wall ends on what lies at its foot, and the nearer thing covers the other one."""
    p = v.page
    people = [[side, 'people.walking', x, y, z, {}] for side, (x, y, z, _) in PEOPLE.items()]
    for camera in (dict(view=45), dict(view=135), dict(view=225), dict(view=315), dict(view=45, viewOffsetDeg=27, pitchDeg=48)):
        v.open(*people, **camera)
        v.select()
        v.height(TOP / 1000)
        assert v.heights() == ({TOP}, {TOP})
        assert {k: round(o['position'][2]) for k, o in v.rows().items() if k in PEOPLE} == {k: q[2] for k, q in PEOPLE.items()}, 'the street below stays as it is'
        p.keyboard.press('Escape')
        facing = v.facing()
        for side, (x, y, foot, below) in WALLS.items():
            if side not in facing:
                continue
            (_, edge), (u, w) = v.pixel(x, y, TOP), v.pixel(x, y, foot)
            points = [v.pixel(x * .9, y * .9, TOP), (u, edge + 4), (u, (edge + w) / 2), (u, w - 3), (u, w + 4)]
            seen = p.evaluate(SEEN, points)
            assert set(seen[:4]) <= {'west', 'east'} and seen[4] == below, (camera, side, seen)
            colours = pixels(p, points)
            assert colours[2] == colours[1] and max(abs(a - b) for a, b in zip(colours[2], colours[0])) > 8, (camera, side, 'a wall below the edge', colours)
        for side, (x, y, z, _) in PEOPLE.items():
            chest = v.pixel(x, y, z + 900)
            assert (p.evaluate(SEEN, [chest])[0] == side) == (side in facing), (camera, side, p.evaluate(SEEN, [chest]))
        house = v.pixel(-6500, -1500, TOP + 9000)
        assert p.evaluate(SEEN, [house]) == ['villa'], camera
        # A press on the wall takes the lot, a press on the person in front of it the person.
        side = facing[0]
        x, y, foot, _ = WALLS[side]
        v.press(v.pixel(x, y, (foot + TOP) / 2))
        expect(p.locator('#highlight [data-grip=walkHeightMm]')).to_have_count(1)
        p.keyboard.press('Escape')


def shades(v):
    """A shadow lies on the ground it falls on and ends at the edge. No wall carries one."""
    p = v.page
    lamp = ['lamp', 'street_furniture.streetlight', 11000, 1500, 150, {}]
    house = ['flat', 'building.villa', 6500, 2000, 150, dict(buildingType='piloti', widthMm=9000, depthMm=7000, floors=4)]
    for environment in (DAY, NIGHT):
        v.open(things=[house, lamp], environment=environment)
        if p.is_visible('#closeLight'):
            p.click('#closeLight')
        v.select()
        v.height(TOP / 1000)
        p.keyboard.press('Escape')
        p.mouse.move(5, 5)
        wall = [v.pixel(12000, -5500 + 1000 * i, 2500) for i in range(12)] + [v.pixel(-11500 + 1000 * i, 6000, 2000) for i in range(24)]
        free = [q for q, seen in zip(wall, p.evaluate(SEEN, wall)) if seen in ('west', 'east')]
        assert len(free) > 30
        for part in (free[:10], free[-20:]):
            colours = pixels(p, part)
            assert max(max(abs(a - b) for a, b in zip(c, colours[0])) for c in colours) < 4, (environment['time'], colours)
        # The house beside it makes the top darker by day.
        top = [v.pixel(x, y, TOP) for x in (11300, 11600) for y in (1000, 3000)] + [v.pixel(-9000, -4000, TOP)]
        colours = pixels(p, top)
        if environment is DAY:
            assert all(sum(colours[-1]) - sum(c) > 40 for c in colours[:4]), colours
            # Below the edge the shadow of the lot lies on the lower one, not on the page behind it.
            below = pixels(p, [v.pixel(12600, 0, 1000), v.pixel(22500, 0, 1000)])
            assert sum(below[1]) - sum(below[0]) > 40, below


def together(v):
    """What stands on it goes where it goes. Lots join at the height of the other, and a street cuts it."""
    p = v.page
    v.open(['far', LOT, -36000, 0, 0, dict(site=True, pavingGroup='far', lengthMm=12000, walkWidthMm=12000, walkHeightMm=150)])
    v.select()
    v.height(3)
    before = v.rows()
    v.drag(v.pixel(0, 4500, 3000), v.pixel(-6000, 4500, 3000))
    moved = v.rows()
    by = {k: [round(b - a) for a, b in zip(before[k]['position'], moved[k]['position'])] for k in ('west', 'east', 'villa', 'tree', 'car', 'sign')}
    assert len({tuple(q) for q in by.values()}) == 1 and by['west'][2] == 0 and any(by['west'][:2]), by
    p.click('#undo')
    assert v.rows() == before
    # Another lot that is pulled onto it takes its height.
    v.press(v.pixel(-38000, 4000, 150))
    v.drag(v.pixel(-38000, 4000, 150), v.pixel(-17500, 4000, 150))
    lots = [o for o in v.rows().values() if o['options'].get('site') and o['instanceId'] != 'low']
    assert {o['options']['walkHeightMm'] for o in lots} == {3000} and len({o['options']['pavingGroup'] for o in lots}) == 1, lots
    p.click('#undo')
    assert v.rows() == before
    # A street through it leaves a wall on either side and closes again without it.
    p.keyboard.press('Escape')
    p.click('#tiles [data-code="road.straight"]')
    v.drag(v.pixel(6000, 12000), v.pixel(6000, -6200))
    p.keyboard.press('Escape')
    p.keyboard.press('Escape')
    rows = v.rows()
    street = next(o for k, o in rows.items() if o['code'] == ROAD and k != 'street')
    assert {rows[k]['options']['walkHeightMm'] for k in ('west', 'east')} == {3000} and street['position'][2] == 0
    x = street['position'][0]
    seen = p.evaluate(SEEN, [v.pixel(x, 5000), v.pixel(x - 3600, 5000, 1500), v.pixel(x + 4500, 5000, 3000)])
    assert seen[0] == street['instanceId'] and set(seen[1:]) <= {'west', 'east'}, seen
    p.click('#undo')
    # What is put down stands where it is seen: on the top, at the edge above the upper
    # half of a wall, or at its foot.
    p.keyboard.press('Escape')
    for at, wanted in (((2000, -2000, 3000), (2000, -2000, 3000)), ((-2500, 6000, 2400), (-2500, 5400, 3000)), ((-2500, 6000, 500), (-2500, 6500, 150)), ((-2500, 7500, 150), (-2500, 7500, 150))):
        p.evaluate("pickAsset('people.walking')")
        v.press(v.pixel(*at))
        p.keyboard.press('Escape')
        p.keyboard.press('Escape')
        new = next(o['position'] for k, o in v.rows().items() if k not in before and o['code'] == 'people.walking')
        assert new[2] == wanted[2] and max(abs(a - b) for a, b in zip(new, wanted)) < 700, (at, new)
        p.click('#undo')
    # A house that is dragged off comes down to the next lot.
    v.press(v.pixel(-6500, -1500, 7000))
    v.drag(v.pixel(-6500, -1500, 7000), v.pixel(18500, -1500, 5000))
    villa = v.rows()['villa']['position']
    assert villa[2] == 1000 and villa[0] > 15000, villa
    p.click('#undo')
    # Deleted, it leaves the ground at the level of the street.
    v.select(3000)
    p.keyboard.press('Delete')
    rows = v.rows()
    assert 'west' not in rows and 'east' not in rows and {round(rows[k[0]]['position'][2]) for k in ON_TOP} == {0}, rows.keys()
    p.click('#undo')
    assert v.rows() == before


def files(v):
    """It opens as it was saved, a wrong height is refused, and an export shows what the window shows."""
    p = v.page
    v.open()
    v.select()
    v.height(TOP / 1000)
    p.keyboard.press('Escape')
    scene, drawn = save(p), p.evaluate('()=>draw.innerHTML')
    p.click('#blank')
    upload(p, '#sceneFile', 'again.json', json.dumps(scene).encode())
    p.wait_for_selector('#draw>[data-id="villa"]')
    assert p.evaluate('()=>draw.innerHTML') == drawn and save(p)['objects'] == scene['objects']
    for wrong in (250, 12100, -100, 3333.3, '3000'):
        bad = json.loads(json.dumps(scene))
        bad['objects'][0]['options']['walkHeightMm'] = wrong
        upload(p, '#sceneFile', 'bad.json', json.dumps(bad).encode())
        p.wait_for_timeout(120)
        notice = p.evaluate("()=>[...document.querySelectorAll('#warning,#fileNotice,#hint,#obstacle')].filter(n=>!n.hidden).map(n=>n.textContent).join(' ')")
        assert '대지 높이' in notice, (wrong, notice)
        assert save(p)['objects'] == scene['objects']
    p.keyboard.press('Escape')
    if p.is_visible('#closeLight'):
        p.click('#closeLight')
    p.click('#save')
    svg = download(p, '#svgOut')
    p.click('#save')
    png = download(p, '#pngOut')
    assert b'NaN' not in svg and png[:4] == b'\x89PNG'
    # The same places in both files and on the screen.
    places = [(x, y, TOP) for x, y in ((700, 4300), (10700, 500), (-10700, 4300))] + [(12000, 500, 2500), (-4500, 6000, 2000), (6500, 6000, 1500), (18000, 5000, 1000)]
    screen = pixels(p, [v.pixel(*q) for q in places])
    left, top, wide, high = map(float, re.search(rb'viewBox="([^"]+)"', svg)[1].split())
    frame = p.evaluate("()=>{const m=world.getScreenCTM();return [m.a,m.e,m.f]}")
    shares = [[((x - frame[1]) / frame[0] - left) / wide, ((y - frame[2]) / frame[0] - top) / high] for x, y in (v.pixel(*q) for q in places)]
    for kind, data in (('svg+xml', svg), ('png', png)):
        shown = p.evaluate("""async ([url,places])=>{
          const img=new Image();img.src=url;await img.decode()
          const c=document.createElement('canvas');c.width=3600;c.height=Math.round(3600*img.naturalHeight/img.naturalWidth)
          const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,c.width,c.height)
          return [c.width,c.height,places.map(([x,y])=>[...ctx.getImageData(Math.round(x*c.width),Math.round(y*c.height),1,1).data].slice(0,3))]
        }""", ['data:image/' + kind + ';base64,' + base64.b64encode(data).decode(), shares])
        assert all(max(abs(a - b) for a, b in zip(c, d)) < 6 for c, d in zip(shown[2], screen)), (kind, shown, screen)


def brink(v):
    """What belongs on a street is not put below the top that the hand is on, and a row has no piece on the edge."""
    p = v.page
    high = [[k, code, x, y, z, dict(o, walkHeightMm=3000) if k in ('west', 'east') else o] for k, code, x, y, z, o in GROUND]

    def scene():
        v.open(things=[])
        v.select()
        v.height(3)
        assert v.rows()['west']['options']['walkHeightMm'] == high[0][5]['walkHeightMm']
        p.click('#finishPick') if p.is_visible('#finishPick') else p.keyboard.press('Escape')

    def pick(code):
        p.evaluate('code=>pickAsset(code)', code)

    scene()
    before = v.rows()
    for code, reason in (('road.island', '높은 대지 위에는'), ('crossing.refuge', '높은 대지 위에는'), ('traffic_control.marking.stop_line', '차도에만'), ('micro_detail.patch', '차도 또는 보도에만')):
        # In the middle of the top, and near the street, which is hidden behind it.
        for place in ((1000, 0, 3000), (1000, -5500, 3000)):
            pick(code)
            at = v.pixel(*place)
            p.mouse.move(at[0] - 4, at[1])
            p.mouse.move(*at)
            p.wait_for_timeout(60)
            assert reason in p.inner_text('#obstacle') and p.locator('#ghost.blocked .verdict').count() == 1, (code, place, p.inner_text('#obstacle'))
            v.press(at)
            assert v.rows() == before, (code, place)
    # Street in sight and the wall beside it still take one.
    pick('road.island')
    v.press(v.pixel(20000, -9600, 0))
    assert len(v.rows()) == len(before) + 1, p.inner_text('#hint')
    p.click('#undo')
    # A crossing pressed at that edge lies on the street beside it, straight from the hand.
    pick('crossing.assembly')
    v.press(v.pixel(3000, -5700, 3000))
    crossing, = [o for k, o in v.rows().items() if k not in before]
    assert abs(crossing['position'][0] - 3000) < 400 and crossing['position'][1] == -9600, crossing['position']
    p.click('#undo')
    for code, half in (('vehicle.car', 2250), ('street_furniture.fence', 1800), ('landscape.hedge', 1100)):
        pick(code)
        v.drag(v.pixel(2500, 1000, 3000), v.pixel(22500, 1000, 3000))
        row = [o for k, o in v.rows().items() if k not in before]
        # A fence and a hedge are one object on each side of the edge, however many pieces long.
        many = [o['options'].get('repeat', 1) for o in row]
        assert sum(many) > 2 and {round(o['position'][2]) for o in row} == {3000, 1000}, (code, [o['position'] for o in row])
        assert code == 'vehicle.car' or len(row) == 2, (code, row)
        for o, n in zip(row, many):
            x, _, z = o['position']
            assert x + half * n <= 12001 if z == 3000 else x - half * n >= 11999, (code, o['position'], n)
        assert '높은 대지 가장자리' in p.inner_text('#hint'), p.inner_text('#hint')
        p.click('#undo')
        assert v.rows() == before, code
    p.keyboard.press('Escape')


def phone(browser, url):
    """The same grip and the same number under a finger."""
    v = Lot(browser, url, touch=True)
    p = v.page
    v.open()
    v.select()
    (x, y), scale = p.evaluate(GRIP), p.evaluate(SCALE)
    up = 3000 * scale
    v.cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(x=x, y=y, id=1)]))
    for k in (.3, .6, 1):
        v.cdp.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[dict(x=x, y=y - up * k, id=1)]))
    now = p.evaluate(GRIP)
    v.cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    assert abs(now[1] - y + up) < 500 * scale + 2, (now, y, up)
    high, on = v.heights()
    assert high == on and 2500 <= min(high) <= 3500, (high, on)
    v.panel()
    p.locator('#plotHeightMore').tap()
    assert v.heights() == ({min(high) + 500},) * 2
    v.sound()
    v.close()


def check(browser, url):
    v = Lot(browser, url)
    for step in (grip, number, sides, shades, together, brink, files):
        step(v)
        v.sound()
        print('  ', step.__name__, flush=True)
    v.close()
    phone(browser, url)
    print('PASS', url.split('/')[-1], 'raised lots: grip and number, walls on every side, order, shadows, joining, streets, things aimed at the top, rows over the edge, files, exports, phone')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for path in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, path if path.startswith('http') else (ROOT / path).as_uri())
        chrome.close()
