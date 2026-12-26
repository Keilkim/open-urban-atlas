"""Putting things down: junctions on streets, drawn buildings, double taps, copies and the reasons for a refusal."""
import json
import math
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FOUR, ROAD, WALK = 'road.intersection.four_way', 'road.straight', 'sidewalk.paving'
# Ground that two things share, in square metres. Streets may cross, and lots
# lie underneath everything else.
PILED = """objects=>{
  const C=AtlasConstraints,S=AtlasSetFit
  const ground=o=>S.is(o.code)?S.boxes(o):C.isBuilding(o)||o.code==='road.straight'||o.code==='road.alley'||o.code==='sidewalk.paving'&&!o.options.site?[C.bounds(o)]:[]
  const span=(a,b,i)=>Math.max(0,Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i]))
  let sum=0
  objects.forEach((a,i)=>objects.slice(0,i).forEach(b=>{
    if(a.code==='road.straight'&&b.code===a.code&&(a.rotation-b.rotation)%180)return
    if([a,b].some(o=>S.is(o.code)&&o.code.endsWith('four_way'))&&[a,b].some(C.isBuilding))return
    for(const p of ground(a))for(const q of ground(b))sum+=span(p,q,0)*span(p,q,1)
  }))
  return Math.round(sum/1e4)/100
}"""
# Pairs of benches, trees, kits or cars that stand in each other or on asphalt.
CROWDED = """objects=>objects.flatMap((a,i)=>!AtlasConstraints.loose(a)?[]:
  AtlasConstraints.check(objects.filter(o=>o!==a),null,a)?[a.code]:[])"""
REASON = """()=>{
  const node=document.getElementById('obstacle'),r=node.getBoundingClientRect()
  return node.hidden||!r.width?null:{text:node.textContent,left:r.left,top:r.top,right:r.right,bottom:r.bottom}
}"""


def panels(rows, code='street_furniture.fence', step=3600):
    """Where each panel of the fences stands. A row is one object with its middle as its position."""
    spots = []
    for o in rows:
        if o['code'] == code:
            n, turn = o['options'].get('repeat', 1), math.radians(o['rotation']+o['options'].get('mapAngleDeg', 0))
            x, y, z = o['position']
            spots += [[round(x+(i-(n-1)/2)*step*math.cos(turn)), round(y+(i-(n-1)/2)*step*math.sin(turn)), z] for i in range(n)]
    return spots


def check(browser, source, phone=False):
    size = dict(width=390, height=844) if phone else dict(width=1366, height=850)
    context = browser.new_context(viewport=size, accept_downloads=True, has_touch=phone, is_mobile=phone)
    page = context.new_page()
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    cdp = context.new_cdp_session(page)
    middle = (195, 400) if phone else (832, 458)

    def at(x, y):
        return page.locator('#world').evaluate("""(world,[x,y])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y])

    def tap(x, y):
        page.touchscreen.tap(x, y) if phone else page.mouse.click(x, y)

    def drag(*points, release=True):
        if not phone:
            page.mouse.move(*points[0])
            page.mouse.down()
            for p in points[1:]:
                page.mouse.move(*p, steps=8)
            if release:
                page.mouse.up()
            return
        touch = lambda kind, *p: cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[dict(x=a, y=b, id=1) for a, b in p]))
        touch('touchStart', points[0])
        for (a, b), (c, d) in zip(points, points[1:]):
            for i in range(1, 9):
                touch('touchMove', (a+(c-a)*i/8, b+(d-b)*i/8))
        page.wait_for_timeout(80)
        if release:
            touch('touchEnd')
            page.wait_for_timeout(80)

    def pick(code):
        page.evaluate('code=>pickAsset(code)', code)

    def save():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())

    def objects():
        return save()['objects']

    def reopen(*entries):
        page.click('#blank')
        rows = page.evaluate("""list=>list.map(([code,x,y,rotation,options],i)=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create('t'+i,code,x,y,rotation,0,options),version,sha256}
        })""", [list(e) for e in entries])
        scene = dict(save(), objects=rows)
        page.set_input_files('#sceneFile', dict(name='placing.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_selector('#draw .unit', state='attached')
        assert len(objects()) == len(rows), page.inner_text('#hint')
        page.click('#fit')

    def undo():
        page.click('#undo')

    def piled(rows):
        return page.evaluate(PILED, rows)

    def codes(rows):
        return sorted(o['code'] for o in rows)

    try:
        page.goto((ROOT/source).as_uri(), timeout=40000)
        page.click('#blank')

        # A junction pressed on a street lines up with it and takes the place of
        # what lies underneath. Undo puts the street back as it was.
        street = [(ROAD, 0, 0, 0, dict(repeat=10)), *[(WALK, x, 5100, 0, {}) for x in range(-18000, 18001, 3000)]]
        reopen(*street)
        before = objects()
        pick(FOUR)
        tap(*at(1500, 1300))
        after = objects()
        [junction] = [o for o in after if o['code'] == FOUR]
        assert junction['position'][1] == 0 and abs(junction['position'][0]-1500) < 2500, junction
        assert piled(after) == 0 and codes(after).count(ROAD) == 2, codes(after)
        undo()
        assert objects() == before
        page.click('#finishPick')

        # A second tap opens what stands there, also after the view has moved.
        for code in (FOUR, 'building.villa', 'building.office', 'road.alley', 'landscape.tree', 'traffic_control.sign', 'kit.bus'):
            page.click('#blank')
            pick(code)
            tap(*middle)
            page.wait_for_timeout(40)
            tap(*middle)
            page.wait_for_timeout(120)
            assert codes(objects()) == [code], (code, codes(objects()))
            assert page.is_hidden('#finishPick') and page.locator('#highlight').inner_html(), code

        # A building follows a slanted, a thin, an oversized and a tiny drag, and
        # begins at the corner that was pressed.
        x, y = middle
        far = 70 if phone else 210
        for to in ((x+far, y+8), (x-far, y-far*.5), (x+6, y+far), (x+far, y-far), (x-14, y+9)):
            page.click('#blank')
            pick('building.villa')
            drag(middle, to, release=False)
            assert page.locator('#snapGuide polygon,#snapGuide path').count() and page.is_hidden('#obstacle'), to
            if phone:
                cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
                page.wait_for_timeout(80)
            else:
                page.mouse.up()
            [house] = objects()
            box = page.evaluate('o=>AtlasConstraints.bounds(o)', house)
            size_ok = 6000 <= house['options']['widthMm'] <= 24000 and 5000 <= house['options']['depthMm'] <= 20000
            assert size_ok and page.is_visible('#finishPick'), (to, house)
            assert min(abs(n % 100) for n in box) < 1, box

        # Towards a street it stops at the edge, and says so.
        reopen((ROAD, 0, 0, 0, dict(repeat=4)))
        pick('building.villa')
        drag(at(-2000, 16000), at(9000, 0))
        rows = objects()
        assert codes(rows) == ['building.villa', ROAD] and piled(rows) == 0, codes(rows)
        assert '맞춰 줄여' in page.inner_text('#hint') or '빈자리' in page.inner_text('#hint'), page.inner_text('#hint')
        page.click('#finishPick')

        # A house of a fixed size does the same, small things give way to it, and a
        # second press opens it.
        house, tree = 'building.house', 'landscape.tree'
        reopen((ROAD, 0, 0, 0, dict(repeat=5)), *[(WALK, x, 5100, 0, {}) for x in range(-15000, 15001, 3000)], (tree, -12000, 18000, 0, {}))
        pick(house)
        spot = at(4000, 4000)
        tap(*spot)
        rows = objects()
        [first] = [o for o in rows if o['code'] == house]
        assert piled(rows) == 0 and first['position'][1] == 10010 and abs(first['position'][0]-4000) < 700, first
        assert '빈자리' in page.inner_text('#hint')
        tap(*at(-12200, 18300))
        assert codes(objects()).count(house) == 2 and tree not in codes(objects())
        assert '가로수 1개를 지웠어요' in page.inner_text('#hint')
        tap(*at(-11000, 17000))
        assert codes(objects()).count(house) == 2 and page.is_hidden('#finishPick'), 'a press on a house opens it'

        # A building that is dragged too far stays at the pavement instead of
        # jumping back, and across the street it turns around.
        villa = ('building.villa', 0, 26000, 180, page.evaluate("()=>AtlasLots.preset('piloti')"))
        for to, side in ((8000, 1), (-2000, -1)):
            reopen((ROAD, 0, 0, 0, dict(repeat=5)), *[(WALK, x, 5100, 0, {}) for x in range(-15000, 15001, 3000)], villa)
            before = objects()
            x, y = at(0, 26000)
            tap(x, y-8)
            u, v = at(1000, to)
            drag((x, y-8), ((x+u)/2, (y+v)/2), (u, v-8))
            rows = objects()
            [moved] = [o for o in rows if o['code'] == 'building.villa']
            box = page.evaluate('o=>AtlasConstraints.bounds(o)', moved)
            assert piled(rows) == 0 and moved['rotation'] == (180 if side > 0 else 0), moved
            assert abs((box[1] if side > 0 else -box[3])-(6600 if side > 0 else 3600)) < 2, box
            undo()
            assert objects() == before

        # Copies stand beside what is in the way.
        for code, options in ((WALK, {}), (ROAD, dict(repeat=2))):
            reopen((code, 0, 0, 0, options), (WALK, 0, 12000, 0, {}))
            tap(*at(300, 200))
            if not page.is_visible('#copy'):
                page.click('#toggleProperties')
            page.click('#copy')
            tap(*at(700, 900))
            rows = objects()
            assert len(rows) == 3 and piled(rows) == 0, (code, rows)
            undo()
            assert len(objects()) == 2

        # A bench, a kit or a tree that is pressed on something else goes right
        # beside it, and from the asphalt to the kerb. So does one that is dragged.
        bench, shade = 'street_furniture.bench', 'kit.shade'
        reopen((ROAD, 0, 0, 0, dict(repeat=4)), *[(WALK, x, 5100, 0, {}) for x in range(-12000, 12001, 3000)],
               (bench, 0, 5100, 0, {}), (shade, -8000, 14000, 0, {}))
        for code, spot in ((bench, (200, 5000)), (shade, (-7000, 15200)), ('landscape.tree', (6000, 2900)), ('vehicle.car', (-6000, 1800)), ('vehicle.car', (-3700, 1700))):
            count = len(objects())
            pick(code)
            if not phone:
                page.mouse.move(*at(*spot))
                page.wait_for_timeout(60)
                assert page.locator('#ghost *').count() and page.is_hidden('#obstacle'), code
            tap(*at(*spot))
            page.wait_for_timeout(60)
            rows = objects()
            assert len(rows) == count+1 and not page.evaluate(CROWDED, rows), (code, page.inner_text('#hint'))
            assert max(abs(a-b) for a, b in zip(rows[-1]['position'], spot)) < 6000, rows[-1]
            page.click('#finishPick')
        cars = [o['position'] for o in rows if o['code'] == 'vehicle.car']
        assert abs(cars[0][1]-cars[1][1]) < 200 and abs(cars[0][0]-cars[1][0]) == 5000, cars
        reopen((bench, 0, 0, 0, {}), (bench, 9000, 0, 0, {}), (WALK, 0, 9000, 0, {}))
        x, y = at(0, 0)
        to = at(9200, 100)
        tap(x, y-3)
        drag((x, y-3), (to[0]-40, to[1]-20), (to[0], to[1]-3))
        rows = objects()
        moved = [o for o in rows if o['code'] == bench and o['position'][0] > 3000]
        assert len(moved) == 2 and not page.evaluate(CROWDED, rows), rows
        undo()
        assert sorted(o['position'][0] for o in objects()) == [0, 0, 9000]

        # A fence that begins on the asphalt stands at the kerb. It leaves out what
        # is in its way, says so and goes on behind it, in one step of the history.
        fence = 'street_furniture.fence'
        reopen((ROAD, 0, 0, 0, dict(repeat=4)), *[(WALK, x, 5100, 0, {}) for x in range(-12000, 12001, 3000)], ('landscape.tree', 0, 4150, 0, {}))
        count = len(objects())
        pick(fence)
        drag(at(-9000, 3200), at(0, 3300), at(9000, 3000), release=phone)
        if not phone:
            assert '2칸 비움' in page.inner_text('#readout'), page.inner_text('#readout')
            page.mouse.up()
        assert '가로수와 겹치는 2칸은 비워' in page.inner_text('#hint'), page.inner_text('#hint')
        rows = objects()
        # Two panels on each side of the tree, each side in one object.
        assert [o['options']['repeat'] for o in rows if o['code'] == fence] == [2, 2], rows
        row = panels(rows)
        assert len(row) == 4 and {y for _, y, _ in row} == {3690} and not page.evaluate(CROWDED, rows), row
        assert sorted(round((x-row[0][0])/3600) for x, _, _ in row) == [0, 1, 4, 5], row
        undo()
        assert len(objects()) == count
        # The next side begins where the last one was released and closes the corner.
        page.click('#blank')
        pick(fence)
        drag(at(-5000, -4000), at(5000, -4000))
        side = len(objects())
        drag(at(5000, -4000), at(5000, 5000))
        rows = objects()
        boxes = [page.evaluate('o=>AtlasConstraints.bounds(o)', o) for o in rows]
        right = max(b[2] for b in boxes[:side])
        assert (side, len(rows)) == (1, 2) and rows[1]['options']['repeat'] >= 2 and all(b[0] == right-180 and b[2] == right for b in boxes[side:]), boxes
        assert min(b[1] for b in boxes[side:]) == max(b[3] for b in boxes[:side]) and not page.evaluate(CROWDED, rows), boxes
        page.click('#finishPick')

        # An alley takes the place of a tree like any street does.
        reopen(('landscape.tree', 0, 0, 0, {}), ('building.house', 14000, 0, 0, {}))
        pick('road.alley')
        tap(*at(300, 200))
        page.wait_for_timeout(60)
        assert codes(objects()) == ['building.house', 'road.alley'] and '가로수 1개를 지웠' in page.inner_text('#hint'), page.inner_text('#hint')
        undo()
        assert codes(objects()) == ['building.house', 'landscape.tree']
        page.click('#finishPick')

        # Pressed onto a building it goes to the nearest side that can be seen.
        preset = page.evaluate("()=>AtlasLots.preset('office')")
        reopen(('building.office', 0, 0, 0, preset))
        pick('street_furniture.bench')
        tap(*at(0, 0))
        assert objects()[-1]['position'][:2] == [0, 5920], objects()[-1]
        page.click('#finishPick')

        # In the middle of a whole block there is no room near the hand. A refusal
        # says what is in the way at the foot of the drawing, without any number of the file,
        # and stays long enough to be read.
        block = [('building.office', x*14100, y*11200, 0, preset) for x in (-1, 0, 1) for y in (-1, 0, 1)]
        reopen(*block, ('street_furniture.bench', 9000, 19000, 0, {}))
        pick('street_furniture.bench')
        spot = at(0, 0)
        tap(*spot)
        page.wait_for_timeout(60)
        reason = page.evaluate(REASON)
        assert reason and '건물' in reason['text'] and '겹쳐' in reason['text'], reason
        assert not re.search(r'i-\d|t\d|늘어납|니다', reason['text']), reason
        room = page.locator('#workspace').bounding_box()
        assert abs((reason['left']+reason['right'])/2-room['x']-room['width']/2) < 3, (reason, room)
        assert room['y']+room['height']*.6 < reason['top'] and reason['bottom'] < room['y']+room['height'], (reason, room)
        look = "()=>{const s=getComputedStyle(document.querySelector('#obstacle'));return [s.color,s.backgroundColor,s.opacity]}"
        assert page.evaluate(look)[:2] == ['rgb(180, 35, 24)', 'rgba(0, 0, 0, 0)'], page.evaluate(look)
        if not phone:
            # As long as the hand stays where nothing fits the words stay as well.
            for pause in (100, 1200):
                page.mouse.move(spot[0]+3, spot[1]+2)
                page.wait_for_timeout(pause)
                page.mouse.move(spot[0], spot[1])
                page.wait_for_timeout(60)
                assert page.evaluate(REASON) == reason
            # Where it fits it is green, and nothing red is left.
            page.mouse.move(middle[0]+260, middle[1]+200, steps=2)
            page.wait_for_timeout(80)
            assert page.is_hidden('#obstacle') and page.locator('#ghost .verdict').count() and not page.locator('#ghost.blocked').count()
            tap(*spot)
            page.wait_for_timeout(60)
            assert page.evaluate(REASON)['text'] == reason['text']
        # After five seconds the words go by themselves.
        page.wait_for_function("()=>{const n=document.querySelector('#obstacle');return n.hidden||getComputedStyle(n).opacity==='0'}")
        tap(*at(0, 20000))
        assert page.is_hidden('#obstacle') and len(objects()) == 11
        # At the edge of the block it comes forward, never behind it.
        tap(*at(0, 15700))
        assert objects()[-1]['position'][:2] == [0, 17120], objects()[-1]
        tap(*at(0, -15700))
        assert page.evaluate(REASON) and len(objects()) == 12
        page.click('#finishPick')

        # The streets, walks and houses of an imported map count just as much.
        turned = lambda x, y: [round(x*.9271839-y*.3746066), round(x*.3746066+y*.9271839)]
        corners = [turned(x, y) for x, y in ((-24000, -24000), (24000, -24000), (24000, 24000), (-24000, 24000))]
        walk = dict(walkWidthMm=3000, walkHeightMm=150)
        block = [dict(kind='road', points=[a, b], widthMm=7200, walks=dict(right=walk)) for a, b in zip(corners, corners[1:]+corners[:1])]
        block += [dict(kind='site', points=corners, axisDeg=22, walkHeightMm=200),
                  dict(kind='building', style='house', floors=1, points=[turned(x, y) for x, y in ((-13000, -12000), (-3000, -12000), (-3000, -4000), (-13000, -4000))])]
        page.click('#blank')
        scene = dict(save(), objects=[], mapShapes=block, mapSource='OpenStreetMap')
        page.set_input_files('#sceneFile', dict(name='block.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_selector('#draw .mapUnit', state='attached')
        page.click('#fit')
        page.wait_for_timeout(150)

        def own():
            # The file keeps the shapes of the map among the objects.
            return [o for o in objects() if 'mapPreset' not in o['options']]

        def on_map(count):
            rows = own()
            assert len(rows) == count, (codes(rows), page.inner_text('#hint'), page.evaluate(REASON))
            hits = page.evaluate('([shapes,objects])=>AtlasMapContacts.prepare(shapes).assets(objects)', [block, rows])
            assert not hits, (hits, rows)
            return rows

        pick('building.villa')
        tap(*at(*turned(3000, -23000)))
        [villa] = on_map(1)
        assert villa['options']['mapAngleDeg'] == 22 and '빈자리' in page.inner_text('#hint'), villa
        undo()
        # A drawn one ends at the walk and keeps its first corner.
        drag(at(*turned(1000, 2000)), at(*turned(13000, 22000)))
        [villa] = on_map(1)
        ring = page.evaluate('o=>AtlasConstraints.footprint(o)', villa)
        first = turned(1000, 2000)
        assert min(((x-first[0])**2+(y-first[1])**2)**.5 for x, y in ring) < 300, ring
        assert '줄여' in page.inner_text('#hint'), page.inner_text('#hint')
        undo()
        page.click('#finishPick')
        # A bench goes to the kerb, a fence follows it, and trees do as well.
        pick('street_furniture.bench')
        tap(*at(*turned(3000, -21600)))
        [bench] = on_map(1)
        spot = turned(3000, -21600)
        assert 700 < ((bench['position'][0]-spot[0])**2+(bench['position'][1]-spot[1])**2)**.5 < 1900, bench
        undo()
        pick('street_furniture.fence')
        drag(at(*turned(-10000, -21500)), at(*turned(12000, -21200)))
        fence = on_map(len(own()))
        assert len(panels(fence)) >= 5 and len({o['rotation'] % 180 for o in fence}) == 1, fence
        undo()
        # Across the street only the pieces on the asphalt are left out.
        drag(at(*turned(8000, -6000)), at(*turned(8300, -32000)))
        fence = on_map(len(own()))
        assert len(fence) >= 2 and 4 <= len(panels(fence)) <= 6 and '차도와 겹치는' in page.inner_text('#hint'), (fence, page.inner_text('#hint'))
        undo()
        pick('landscape.tree')
        drag(at(*turned(-10000, -21600)), at(*turned(14000, -21900)))
        assert len(on_map(len(own()))) >= 4, page.inner_text('#hint')
        undo()
        on_map(0)
        # A square junction cannot join a slanted street and says what can.
        pick(FOUR)
        tap(*at(*turned(0, -24000)))
        page.wait_for_timeout(60)
        reason = page.evaluate(REASON)
        assert reason and '차도와 겹쳐요' in reason['text'] and '교차로가 저절로' in reason['text'], reason
        on_map(0)
        page.click('#finishPick')

        # A card can be dragged out of the palette, whatever it shows.
        if not phone:
            page.click('#blank')
            for code, x in (('building.villa', -9000), ('building.apartment', 14000)):
                page.fill('#query', page.evaluate('code=>ATLAS.items[code].nameKo', code))
                card = page.locator(f'#tiles [data-code="{code}"]').bounding_box()
                drag((card['x']+40, card['y']+50), at(x, 0))
            rows = objects()
            assert codes(rows) == ['building.apartment', 'building.villa'] and piled(rows) == 0
            assert abs(rows[0]['position'][0]+9000) < 200 and page.is_hidden('#finishPick')
            # Ground does not begin at the edge of the paper on the way there. On a
            # street another one goes right beside it.
            page.fill('#query', '')
            page.click('#blank')
            page.click('[data-shelf=all]')
            for i, (card, x, y) in enumerate((('[data-code="%s"]' % ROAD, 0, 0), ('[data-brush=site]', -9000, 12000), ('[data-code="%s"]' % ROAD, 0, 1000))):
                box = page.locator(f'#tiles {card}').first.bounding_box()
                drag((box['x']+40, box['y']+30), at(x, y))
                rows = objects()
                assert len(rows) == i+1 and page.is_hidden('#finishPick') and page.is_visible('#objectTools'), (card, rows)
            streets = [o['position'][:2] for o in rows if o['code'] == ROAD]
            assert abs(streets[1][1]-streets[0][1]) == 7200 and piled(rows) == 0, streets

        # What already overlaps in an older drawing can be moved apart.
        reopen((FOUR, 0, 0, 0, dict(widthMm=3000, signals=True)), (FOUR, 9000, 3000, 0, dict(widthMm=3000, signals=True)))
        old = piled(objects())
        assert old > 100
        tap(*at(12000, 6000))
        if phone:
            if page.is_visible('#exitInspect'):
                page.click('#exitInspect')
            page.click('#moveHere')
            tap(*at(16000, 9000))
        else:
            for _ in range(4):
                page.keyboard.press('Shift+ArrowDown')
        assert len(objects()) == 2 and piled(objects()) < old, page.inner_text('#hint')
        # The first junction on an empty page leaves the view as it is, at any zoom,
        # so that the next press lands where the hand aims.
        for code in ('four_way', 'three_way', 'roundabout'):
            for out in (0, 2):
                page.click('#blank')
                for _ in range(out + 2 * phone):
                    page.click('#decrease')
                # The card itself makes room for a large one, before it is aimed.
                page.evaluate('code=>pickAsset(code)', 'road.intersection.' + code)
                page.wait_for_timeout(80)
                spot, zoom = at(1000, -1000), page.inner_text('#zoomPct')
                tap(*spot)
                page.wait_for_timeout(80)
                now = at(1000, -1000)
                # Three arms are two streets that meet, so that each can be drawn on.
                assert codes(objects()) == ([ROAD]*2 if code == 'three_way' else ['road.intersection.'+code]), objects()
                assert page.inner_text('#zoomPct') == zoom, (code, zoom, page.inner_text('#zoomPct'))
                assert max(abs(a-b) for a, b in zip(spot, now)) < 1, (code, zoom, spot, now)
        assert not errors, errors
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for source, phone in (('index.html', False), ('index.html', True), ('Open-Urban-Atlas.html', False)):
            check(browser, source, phone)
            print('PASS ·', source, 'phone' if phone else 'desktop',
                  '· junctions on streets, second taps, drawn buildings, copies, things side by side, fences at the kerb and around corners, reasons beside the hand, streets and houses of a map, old overlaps, the view after the first junction' + ('' if phone else ', dragged cards'))
        browser.close()
