"""Draw streets on a tilted map, pull their ends, lay walks and read what the editor says."""
import json
import re

from playwright.sync_api import expect, sync_playwright

from test_map_controls import number, save
from test_map_sites import block, tilt, world
from test_mapimport import ROOT, upload


ROAD = '#tiles [data-code="road.straight"]'
PAVING = '#tiles [data-brush="sidewalk.paving"]'
WALKS = '#draw [data-map-walk]'
JOINTS = '#snapGuide [data-map-joint]'


def shapes(p):
    return p.evaluate('doc=>AtlasScene.decode(doc).mapShapes||[]', save(p))


def load(p, rows):
    doc = p.evaluate('()=>({...ATLAS.scene, sceneId:"SC-LOCAL", objects:[]})')
    doc['mapShapes'] = rows
    upload(p, '#sceneFile', 'streets.json', json.dumps(doc).encode())
    expect(p.locator('#draw .mapUnit')).to_have_count(len(rows))


def road(*points, width=7200, **more):
    return dict(kind='road', points=[tilt(*q) for q in points], widthMm=width, **more)


def house(x, y, w, h, floors=2):
    corners = [(x-w/2, y-h/2), (x+w/2, y-h/2), (x+w/2, y+h/2), (x-w/2, y+h/2)]
    return dict(kind='building', style='house', floors=floors, points=[tilt(*q) for q in corners])


def at(p, x, y):
    return world(p, *tilt(x, y))


def stroke(p, *path, release=True):
    p.mouse.move(*at(p, *path[0]))
    p.mouse.down()
    for spot in path[1:]:
        p.mouse.move(*at(p, *spot), steps=6)
    if release:
        p.mouse.up()


def bearing(p, points):
    return p.evaluate('([a,b])=>(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+180)%180', [points[0], points[-1]])


def covered(p, rows):
    """Buildings that stand on a street or a sidewalk."""
    return p.evaluate('rows=>AtlasMapContacts.prepare(AtlasMapShapes.read(rows)).buildings.length', rows)


def said(p, text):
    expect(p.locator('#hint')).to_contain_text(text)


def streets(p):
    """One trembling stroke is one straight, joined street and one undo step."""
    block(p)
    before = shapes(p)
    p.click(ROAD)
    p.mouse.move(*at(p, -9000, -21000))
    expect(p.locator('#snapGuide [data-map-stroke="start"]')).to_have_count(1)
    stroke(p, (-9000, -21500), (-9700, -8000), (-8200, 6000), (-8900, 21300), release=False)
    expect(p.locator(JOINTS)).to_have_count(2)
    expect(p.locator('#readout')).to_contain_text('차도 44 m')
    p.mouse.up()
    expect(p.locator('#draw .mapUnit')).to_have_count(5)
    said(p, '길과 이었어요')
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'place')
    rows = shapes(p)
    new = rows[4]['points']
    assert len(new) == 2 and new[0] in rows[0]['points'] and new[1] in rows[2]['points'], new
    assert abs(bearing(p, new) - 112) < .05
    assert [r['widthMm'] for r in rows] == [7200] * 5
    assert not p.evaluate('() => document.querySelectorAll("#draw .unit").length'), 'no catalogue street'

    # Across the new street: three junctions. Every stroke is one step back.
    stroke(p, (-26500, 3500), (0, 2500), (26600, 3000))
    expect(p.locator('#draw .mapUnit')).to_have_count(6)
    both = shapes(p)
    cross = both[5]['points']
    assert [q in both[i]['points'] for q, i in zip(cross, (3, 4, 1))] == [True] * 3 and len(cross) == 3, cross
    p.click('#undo')
    expect(p.locator('#draw .mapUnit')).to_have_count(5)
    assert shapes(p) == rows
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'place')
    p.click('#redo')
    expect(p.locator('#draw .mapUnit')).to_have_count(6)
    assert shapes(p) == both
    p.click('#undo')
    p.click('#undo')
    assert shapes(p) == before

    # A stroke along a street makes a second one right beside it, on the side of
    # the hand. Esc drops a stroke.
    stroke(p, (-20000, -21600), (20000, -21300), release=False)
    expect(p.locator('#readout')).to_have_text('차도 40 m · 기존 차도 옆')
    p.mouse.up()
    said(p, '기존 차도 바로 옆에 붙여 그렸어요')
    twin = shapes(p)
    assert len(twin) == 5 and abs(bearing(p, twin[4]['points']) - 22) < .05
    gaps = p.evaluate('([r, q]) => q.points.map(p => AtlasMapFittings.nearest(r, p).distance)', [twin[0], twin[4]])
    assert all(abs(gap - 7200) < 3 for gap in gaps), gaps
    assert twin[4]['points'][0] != before[0]['points'][0] and twin[:4] == before
    p.click('#undo')
    assert shapes(p) == before
    stroke(p, (0, -22000), (0, 10000), release=False)
    p.keyboard.press('Escape')
    p.mouse.up()
    assert shapes(p) == before

    # 완료 hands over the street that was drawn last.
    if p.locator('#canvas').get_attribute('data-tool') != 'place':
        p.click(ROAD)
    stroke(p, (12000, 21800), (11500, 3000))
    p.click('#finishPick')
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'pointer')
    expect(p.locator('#mapMeasure')).to_have_text('폭 7.2 m')
    p.keyboard.press('Delete')
    expect(p.locator('#draw .mapUnit')).to_have_count(4)
    p.click('#undo')
    p.click('#undo')
    assert shapes(p) == before


def presses(p):
    """A tap or a dropped card lays a short street under the hand, just as it was shown."""
    block(p)
    before = shapes(p)
    p.click(ROAD)
    p.mouse.move(*at(p, -9000, -10000))
    expect(p.locator('#snapGuide [data-map-stroke=""]')).to_have_count(1)
    expect(p.locator(JOINTS)).to_have_count(1)
    p.mouse.down()
    expect(p.locator('#readout')).to_have_text('차도 18 m')
    p.mouse.up()
    said(p, '차도를 그려 길과 이었어요')
    rows = shapes(p)
    start, end = rows[4]['points']
    assert start in rows[0]['points'] and abs(bearing(p, [start, end]) - 112) < .05, rows[4]
    assert max(abs(v - w) for v, w in zip(end, tilt(-9000, -4000))) < 150, end
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'place')
    p.click('#undo')
    assert shapes(p) == before
    # A hand that shakes while it presses means the same.
    x, y = at(p, -9000, -10000)
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + 6, y + 3, steps=3)
    p.mouse.up()
    shaken = shapes(p)
    assert len(shaken) == 5 and shaken[4]['points'][0] in shaken[0]['points']
    p.click('#undo')
    # A tap on a street picks that one.
    p.mouse.click(*at(p, -9000, -22000))
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'pointer')
    expect(p.locator('#mapMeasure')).to_have_text('폭 7.2 m')
    assert shapes(p) == before
    p.keyboard.press('Escape')
    # In the middle of the block it runs like the nearest street. It is selected.
    p.locator(ROAD).hover()
    p.mouse.down()
    p.mouse.move(330, 430, steps=4)
    p.mouse.move(*at(p, 9000, 0), steps=6)
    expect(p.locator('#snapGuide [data-map-stroke=""]')).to_have_count(1)
    p.mouse.up()
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'pointer')
    expect(p.locator('#mapMeasure')).to_have_text('폭 7.2 m')
    dropped = shapes(p)
    assert len(dropped) == 5 and abs(bearing(p, dropped[4]['points']) - 112) < .05, dropped[4]
    middle = [sum(q[k] for q in dropped[4]['points']) / 2 for k in (0, 1)]
    assert max(abs(v - w) for v, w in zip(middle, tilt(9000, 0))) < 150, middle
    p.click('#undo')
    assert shapes(p) == before


def along(p):
    """Drawn on past its open end a street gets longer. Between houses there is no second one."""
    rows = [road((-40000, 0), (0, 0)), house(-20000, 9000, 40000, 8000), house(-20000, -9000, 40000, 8000)]
    load(p, rows)
    p.click(ROAD)
    stroke(p, (-10000, 900), (6000, 1600), (22000, 700))
    said(p, '길과 이었어요')
    now = shapes(p)
    assert len(now) == 4 and now[3]['points'][0] == now[0]['points'][-1], now[3]
    assert len(now[3]['points']) == 2 and abs(bearing(p, now[3]['points']) - 22) < .05
    stroke(p, (-36000, 500), (-6000, -400))
    said(p, '이미 차도가 있는 자리예요')
    assert shapes(p) == now
    p.click('#pointer')


def walls(p):
    """A street never covers a house: it goes past one or ends before it."""
    rows = [road((-40000, 0), (40000, 0)), house(3600, 14000, 3000, 8000), house(-20000, 24000, 16000, 8000)]
    load(p, rows)
    p.click(ROAD)
    stroke(p, (0, 0), (300, 14000), (0, 30000))
    now = shapes(p)
    assert len(now) == 4 and covered(p, now) == 0
    assert now[3]['points'][0] in now[0]['points'] and now[3]['widthMm'] <= 7200
    stroke(p, (-20000, 300), (-20300, 38000))
    said(p, '건물 앞에서 멈췄어요')
    now = shapes(p)
    assert len(now) == 5 and covered(p, now) == 0
    # The wall is 20 m from the centre line, less the round end.
    end = p.evaluate('row=>AtlasMapEdits.frame(row).lengthMm', now[4])
    assert 15000 < end <= 16400, end
    stroke(p, (-23000, 24000), (-18000, 24500))
    said(p, '건물에 막혀 차도를 그리지 못했어요')
    assert shapes(p) == now
    p.click('#pointer')


def ends(p):
    """The end of a street is put on another one with its green handle."""
    load(p, [road((-40000, 0), (40000, 0)), road((4000, 38000), (4000, 12000), width=6000)])
    before = shapes(p)
    p.mouse.click(*at(p, 4000, 24000))
    grips = p.locator('#highlight [data-grip="lengthMm"]')
    expect(grips).to_have_count(2)
    box = p.locator('#highlight [data-grip="lengthMm"][data-side="1"]').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    near, far = at(p, 4000, 12000), at(p, 4500, 900)
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + far[0] - near[0], y + far[1] - near[1], steps=8)
    expect(p.locator('#snapGuide [data-map-joint], #highlight [data-map-joint]')).to_have_count(1)
    p.mouse.up()
    rows = shapes(p)
    assert rows[1]['points'][-1] in rows[0]['points'] and len(rows[0]['points']) == 3, rows
    assert abs(bearing(p, rows[1]['points']) - 112) < .05
    assert p.evaluate('rows=>AtlasMapJoins.plan(AtlasMapShapes.read(rows)).nodes.map(n=>n.kind)', rows) == ['tee']
    p.click('#undo')
    assert shapes(p) == before
    p.click('#pointer')
    # Where a street goes on already there is nothing to pull it over, and no room to grow.
    load(p, [road((-20000, 0), (20000, 0)), road((20000, 0), (40000, 0)), road((-40000, 0), (-20000, 0)),
             road((20000, -20000), (20000, 0), (20000, 20000)), road((-20000, -20000), (-20000, 0), (-20000, 20000))])
    before = shapes(p)
    p.mouse.click(*at(p, 2000, 0))
    box = p.locator('#highlight [data-grip="lengthMm"][data-side="1"]').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    near, far = at(p, 20000, 0), at(p, 32000, 600)
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + far[0] - near[0], y + far[1] - near[1], steps=8)
    expect(p.locator('#readout')).to_have_text('길이 40 m · 이미 차도가 있는 자리')
    p.mouse.up()
    said(p, '이미 차도가 있는 자리라 그대로 두었어요')
    if p.is_hidden('#map-lengthMm'):
        p.click('#toggleProperties')
    number(p, '#map-lengthMm', 52)
    said(p, '이미 차도가 있어 길이를 늘리지 못했어요')
    expect(p.locator('#map-lengthMm')).to_have_value('40')
    assert shapes(p) == before
    number(p, '#map-lengthMm', 30)
    said(p, '길이를 30 m로 바꿨어요')
    p.click('#undo')
    assert shapes(p) == before
    p.click('#pointer')


def whole(p):
    """A copied or moved street settles beside another one or is joined to those it crosses."""
    load(p, [road((-40000, 0), (40000, 0)), road((-30000, 26000), (6000, 26000), width=6000), road((30000, 12000), (30000, 32000), width=6000)])
    before = shapes(p)
    nodes = lambda rows: p.evaluate('rows=>AtlasMapJoins.plan(AtlasMapShapes.read(rows)).nodes.map(n=>n.kind).sort()', rows)
    p.mouse.click(*at(p, -12000, 26000))
    if p.is_hidden('#copy'):
        p.click('#toggleProperties')
    p.click('#copy')
    # Held over the first street the copy shows beside it, and that is where it stays.
    p.mouse.move(*at(p, -5000, 3000), steps=4)
    expect(p.locator('#readout')).to_have_text('기존 차도 옆')
    p.mouse.click(*at(p, -5000, 3000))
    said(p, '기존 차도 옆에 놓았어요')
    rows = shapes(p)
    assert len(rows) == 4 and rows[:3] == before and nodes(rows) == []
    far = p.evaluate('([a,rows])=>rows.map(q=>AtlasMapFittings.nearest(a,q).distance)', [rows[0], rows[3]['points']])
    assert all(abs(d - 6600) < 3 for d in far), far
    p.click('#undo')
    assert shapes(p) == before
    # Dragged on its own asphalt across both others, it gets a junction with each.
    p.click('#pointer')
    p.mouse.click(*at(p, 30000, 22000))
    p.mouse.move(*at(p, 30000, 22000))
    p.mouse.down()
    p.mouse.move(*at(p, -12000, 12000), steps=10)
    expect(p.locator('#highlight ' + JOINTS.split()[1])).to_have_count(2)
    expect(p.locator('#readout')).to_have_text('길과 이음')
    p.mouse.up()
    said(p, '다른 길과 이었어요')
    rows = shapes(p)
    assert nodes(rows) == ['tee', 'tee'], (nodes(rows), rows)
    assert abs(bearing(p, rows[2]['points']) - 112) < .05
    p.click('#undo')
    assert shapes(p) == before
    # Alt puts it down without a junction.
    p.keyboard.down('Alt')
    p.mouse.move(*at(p, 30000, 22000))
    p.mouse.down()
    p.mouse.move(*at(p, -12000, 12000), steps=10)
    p.mouse.up()
    p.keyboard.up('Alt')
    said(p, '차도를 옮겼어요')
    assert nodes(shapes(p)) == []
    p.click('#pointer')


def keeps(p):
    """Moved, turned or made longer, a street bends none of those it crosses. A side street comes along."""
    load(p, [road((-40000, -14000), (0, -14000), (40000, -14000)), road((-40000, 16000), (0, 16000), (40000, 16000), width=6000),
             road((0, -30000), (0, -14000), (0, 2000), (0, 16000), (0, 30000), width=6000), road((0, 2000), (24000, 2000), width=5000)])
    before = shapes(p)
    # Whatever happens to the third one, the others stay straight and end where they did.
    straight = lambda rows: p.evaluate("""([rows, was]) => rows.every((r, i) => {
     const [a, b] = [r.points[0], r.points.at(-1)], [c, d] = [was[i].points[0], was[i].points.at(-1)], at = [r.points[0], r.points.at(-1)]
     const u = Math.atan2(b[1] - a[1], b[0] - a[0]), off = q => Math.abs((q[1] - a[1]) * Math.cos(u) - (q[0] - a[0]) * Math.sin(u))
     return i === 2 || r.points.every(q => off(q) <= 2) && off(c) <= 2 && off(d) <= 2 && String(at[1]) === String(d) && (i > 2 || String(at[0]) === String(c))
    })""", [rows, before])
    nodes = lambda rows: p.evaluate('rows=>AtlasMapJoins.plan(AtlasMapShapes.read(rows)).nodes.map(n=>n.kind).sort()', rows)
    assert straight(before) and nodes(before) == ['cross', 'cross', 'tee'], nodes(before)

    def clean():
        rows = shapes(p)
        assert straight(rows) and nodes(rows) == ['cross', 'cross', 'tee'], (nodes(rows), rows)
        # No mark is left where it crossed them before.
        assert [len(r['points']) for r in rows] == [3, 3, 5, 2], rows
        return rows
    def drag(x, to):
        p.mouse.move(*at(p, x, -5000))
        p.mouse.down()
        p.mouse.move(*at(p, to, -5000), steps=8)
        expect(p.locator('#highlight [data-map-joint]')).to_have_count(3)
        p.mouse.up()
        said(p, '차도를 옮겼어요. 이어진 차도 1개도 함께 움직였어요')
    p.mouse.click(*at(p, 0, -5000))
    drag(0, -9000)
    rows = clean()
    assert abs(bearing(p, rows[2]['points']) - 112) < .05
    length = lambda row: p.evaluate('row=>AtlasMapEdits.frame(row).lengthMm', row)
    assert abs(length(rows[3]) - 33000) < 200, length(rows[3])
    p.click('#undo')
    assert shapes(p) == before
    for x in (0, 2500, 5000, 2500):
        drag(x, 5000 if x == 2500 else 2500)
        clean()
    for _ in range(4):
        p.click('#undo')
    assert shapes(p) == before
    if p.is_hidden('#mapAngleInput'):
        p.click('#toggleProperties')
    turn = float(p.input_value('#mapAngleInput'))
    number(p, '#mapAngleInput', round(turn + 11, 1))
    rows = clean()
    assert abs((bearing(p, rows[2]['points']) - 112 + 90) % 180 - 90) - 11 < .1 and float(p.input_value('#mapAngleInput')) == round(turn + 11, 1)
    p.click('#undo')
    assert shapes(p) == before
    number(p, '#map-lengthMm', 72.4)
    rows = clean()
    assert abs(length(rows[2]) - 72400) <= 2 and rows[:2] == before[:2] and rows[3] == before[3]
    expect(p.locator('#map-lengthMm')).to_have_value('72.4')
    p.click('#undo')
    assert shapes(p) == before
    p.click('#pointer')


def filled(p):
    """A street cuts a filled block in two lots. They go with it and are one again when it leaves."""
    block(p)
    lots = lambda: [s for s in shapes(p) if s['kind'] == 'site']
    areas = lambda: sorted(p.evaluate('s=>AtlasMapSites.area(s)', s) / 1e6 for s in lots())
    fills = lambda *want: len(lots()) == len(want) and all(abs(a - b) < 3 for a, b in zip(areas(), want)) and most() == 1
    # How many lots lie on each other anywhere in the block.
    most = lambda: p.evaluate("""rows => { let most = 0
     for (let x = -26500; x < 27000; x += 1000) for (let y = -21500; y < 22000; y += 1000) {
      const c = Math.cos(22 * Math.PI / 180), s = Math.sin(22 * Math.PI / 180), q = [x * c - y * s, x * s + y * c]
      most = Math.max(most, rows.filter(r => AtlasMapShapes.contains(r.points, q)).length)
     } return most }""", lots())
    p.click('#tiles [data-brush="site"]')
    p.mouse.click(*at(p, 4000, 5000))
    assert fills(2376), areas()
    whole = shapes(p)
    p.click(ROAD)
    stroke(p, (-9000, -21500), (-9000, 21500))
    p.click('#finishPick')
    assert fills(792, 1584), areas()
    cut = shapes(p)

    def drag(x, y):
        p.mouse.move(*at(p, -9000, 0))
        p.mouse.down()
        p.mouse.move(*at(p, -9000 + x, y), steps=8)
        p.mouse.up()
    drag(12000, 0)
    assert fills(1056, 1320), areas()
    p.click('#undo')
    assert shapes(p) == cut
    drag(-40000, 0)
    # The two streets it lay between keep their line.
    said(p, '차도를 옮겼어요. 양쪽 대지는 하나로 합쳤어요.')
    assert most() == 1 and len(lots()) == 1, lots()
    expect(p.locator('#mapMeasure')).to_have_text('폭 7.2 m')
    p.click('#undo')
    assert shapes(p) == cut
    p.mouse.click(*at(p, -9000, 3000))
    p.keyboard.press('Delete')
    said(p, '차도를 지웠어요. 양쪽 대지는 하나로 합쳤어요.')
    assert fills(2376), areas()
    p.click('#undo')
    p.click('#undo')
    assert shapes(p) == whole


def walks(p):
    """The brush follows the kerb it is used at, and says why when it cannot."""
    load(p, [road((-40000, 0), (40000, 0)), house(-12000, 7600, 14000, 7000)])
    p.click(PAVING)
    ring = p.locator('#paveBlock')
    expect(ring).to_be_visible()
    expect(ring).to_have_attribute('aria-disabled', 'true')
    ring.click(force=True)
    said(p, '둘러싸인 블록이 없어요')
    # Four metres beside the kerb is close enough. The other side stays empty.
    p.mouse.move(*at(p, 10000, -7800))
    expect(p.locator('#snapGuide [data-walk-guide]').first).to_be_visible()
    p.mouse.click(*at(p, 10000, -7800))
    expect(p.locator(WALKS)).to_have_count(1)
    first, = [r for r in shapes(p) if r['kind'] == 'road']
    assert list(first['walks']) == ['left'] and 'gaps' not in first['walks']['left'], first
    # Far from every street nothing is laid.
    p.mouse.click(*at(p, 0, 34000))
    said(p, '길에서 멀어요')
    assert len(save(p)['objects']) == 2
    # A drag along the other side goes past the house and leaves its front free.
    stroke(p, (-30000, 5200), (0, 4700), (30000, 5600), release=False)
    expect(p.locator('#snapGuide [data-walk-free]')).to_have_count(1)
    p.mouse.up()
    said(p, '비웠어요')
    rows = shapes(p)
    assert sorted(rows[0]['walks']) == ['left', 'right']
    assert len(rows[0]['walks']['right']['gaps']) == 1 and covered(p, rows) == 0
    # A press on a walk that is there picks it, and the brush is put down.
    p.mouse.click(*at(p, 20000, -5000))
    expect(p.locator('#mapWalkWidth')).to_be_visible()
    expect(p.locator('#canvas')).to_have_attribute('data-tool', 'pointer')

    # A size out of range names the limit it went to, and a good one clears the message.
    number(p, '#mapWalkWidth', 0)
    expect(p.locator('#hint')).to_have_text('보도 폭은 1.8 m부터예요.')
    assert shapes(p)[0]['walks']['left']['walkWidthMm'] == 1800
    number(p, '#mapWalkWidth', 99)
    expect(p.locator('#hint')).to_have_text('보도 폭은 12 m까지예요.')
    assert shapes(p)[0]['walks']['left']['walkWidthMm'] == 12000
    number(p, '#mapWalkWidth', 4.2)
    expect(p.locator('#hint')).not_to_contain_text('까지예요')
    assert shapes(p)[0]['walks']['left']['walkWidthMm'] == 4200

    # What cannot stand on a map walk says so, instead of asking for one.
    for code in ('curb.ramp', 'sidewalk.tactile.dot'):
        p.evaluate('code=>pickAsset(code)', code)
        p.mouse.click(*at(p, 20000, -5000))
        expect(p.locator('#hint, #obstacle').filter(has_text='지도 보도에는').first).to_be_visible()
    p.evaluate("()=>pickAsset('road.intersection.four_way')")
    said(p, '교차로가 저절로 생겨요')
    p.keyboard.press('Escape')


def words(p):
    """A finished move or copy is not reported as cancelled."""
    load(p, [road((-40000, 0), (40000, 0)), house(0, 16000, 9000, 8000)])
    for button, spot, count in (('#moveHere', (20000, 16000), 2), ('#copy', (-20000, 16000), 3)):
        p.click('.mapUnit[data-kind="building"]')
        if p.is_hidden(button):
            p.click('#toggleProperties')
        p.click(button)
        p.mouse.click(*at(p, *spot))
        expect(p.locator('#draw .mapUnit')).to_have_count(count)
        hint = p.inner_text('#hint')
        assert '취소' not in re.sub('실행 ?취소', '', hint), hint
        p.click('#pointer')


def finger(p, *path):
    cdp = p.context.new_cdp_session(p)
    spots = []
    for a, b in zip(path, path[1:]):
        spots += [[a[k] + (b[k] - a[k]) * i / 8 for k in (0, 1)] for i in range(8)]
    for i, (x, y) in enumerate(spots + [path[-1]]):
        cdp.send('Input.dispatchTouchEvent', dict(type='touchMove' if i else 'touchStart', touchPoints=[dict(x=x, y=y, id=1)]))
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))


def phone(p):
    block(p)
    before = shapes(p)
    p.tap(ROAD)
    finger(p, at(p, 1000, -21000), at(p, 400, 0), at(p, 1500, 21500))
    expect(p.locator('#draw .mapUnit')).to_have_count(5)
    rows = shapes(p)
    assert rows[4]['points'][0] in rows[0]['points'] and rows[4]['points'][-1] in rows[2]['points']
    p.tap('#finishPick')
    expect(p.locator('#objectTools')).to_be_visible()
    p.tap('#undo')
    assert shapes(p) == before
    # A tap lays a short street, two fingers only move the view.
    p.tap(ROAD)
    cdp = p.context.new_cdp_session(p)
    (x, y), (u, v) = at(p, -9000, -10000), at(p, 9000, 6000)
    for kind, spots in (('touchStart', [(x, y)]), ('touchStart', [(x, y), (u, v)]), ('touchMove', [(x - 20, y), (u + 20, v)]), ('touchEnd', [])):
        cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(x=a, y=b, id=i) for i, (a, b) in enumerate(spots)]))
    assert shapes(p) == before
    p.touchscreen.tap(*at(p, -9000, -10000))
    said(p, '이었어요')
    assert len(shapes(p)) == 5


def check(browser):
    for size, touch, parts in ((dict(width=1366, height=850), False, (streets, presses, along, walls, ends, whole, keeps, filled, walks, words)),
                               (dict(width=390, height=844), True, (phone,))):
        p = browser.new_page(viewport=size, has_touch=touch, is_mobile=touch, offline=True)
        p.set_default_timeout(9000)
        errors = []
        p.on('pageerror', lambda error: errors.append(str(error)))
        try:
            p.goto((ROOT / 'index.html').as_uri())
            for part in parts:
                part(p)
                assert not errors, errors
        finally:
            p.close()
    print('PASS · streets drawn, tapped, dropped, joined, laid side by side and in line, stopped at houses, pulled ends, moved, turned and copied, lots on both sides, walks along the kerb, messages, phone')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            check(chrome)
        finally:
            chrome.close()
