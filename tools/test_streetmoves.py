"""Move, lengthen, copy and delete streets that belong together, with mouse and touch."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from portable import build


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source, touch=False):
    size = {'width': 390, 'height': 844} if touch else {'width': 1366, 'height': 850}
    page = browser.new_page(viewport=size, is_mobile=touch, has_touch=touch, offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    cdp = page.context.new_cdp_session(page)

    def point(x, y):
        return page.locator('#world').evaluate("""(world, [x,y])=>{
            const q = new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(world.getScreenCTM())
            return [q.x,q.y]
        }""", [x, y])

    def drag(*spots, seen=None):
        path = [point(*spot) for spot in spots]
        steps = [[a[i]+(b[i]-a[i])*k/8 for i in (0, 1)] for a, b in zip(path, path[1:]) for k in range(1, 9)]
        if touch:
            send = lambda kind, at: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': at[0], 'y': at[1]}] if at else []})
            send('touchStart', path[0])
            for at in steps:
                send('touchMove', at)
                page.wait_for_timeout(20)
        else:
            page.mouse.move(*path[0])
            page.mouse.down()
            for at in steps:
                page.mouse.move(*at)
        page.wait_for_timeout(60)
        if seen:
            seen()
        if touch:
            send('touchEnd', None)
        else:
            page.mouse.up()
        page.wait_for_timeout(60)

    def press(x, y):
        (page.touchscreen.tap if touch else page.mouse.click)(*point(x, y))
        page.wait_for_timeout(60)

    def save():
        page.click('#save')
        with page.expect_download() as result:
            page.click('#jsonOut')
        return json.loads(result.value.path().read_bytes())['objects']

    def undo(times=1):
        for _ in range(times):
            page.click('#undo')

    def load(*items, under=()):
        """A scene from [id, code, x, y, rotation, options]. What lies `under` a street is not drawn."""
        data = page.evaluate("""items=>({...ATLAS.scene,view:45,objects:items.map(([id,code,x,y,r,o])=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create(id,code,x,y,r,0,o),version,sha256}})})""", items)
        page.set_input_files('#sceneFile', {'name': 'streets.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})
        page.wait_for_function("ids=>ids.every(id=>document.querySelector('#draw [data-id=\"'+id+'\"]'))", arg=[item[0] for item in items if item[0] not in under])
        page.click('#fit')

    def street(name, left, top, right, bottom, **options):
        long = right-left >= bottom-top
        length, width = (right-left, bottom-top) if long else (bottom-top, right-left)
        return [name, 'road.straight', (left+right)/2, (top+bottom)/2, 0 if long else 90, {'lengthMm': length, 'roadWidthMm': width, **options}]

    def cells(group, left, top, right, bottom):
        return [[f'{group}-{x-left}-{y-top}-{abs(left)}', 'sidewalk.paving', x+1500, y+1500, 0, {'pavingGroup': group}]
                for x in range(left, right, 3000) for y in range(top, bottom, 3000)]

    def box(o):
        options = o['options']
        road = o['code'] == 'road.straight'
        step = 7200 if road else 3000
        length = options.get('lengthMm') or step*(options.get('repeat') or 1)
        width = (options.get('roadWidthMm') or 7200) if road else (options.get('walkWidthMm') or 3000)
        half = (length/2, width/2) if o['rotation'] % 180 == 0 else (width/2, length/2)
        x, y = o['position'][:2]
        return [round(n) for n in (x-half[0], y-half[1], x+half[0], y+half[1])]

    def streets(objects):
        return {o['instanceId']: box(o) for o in objects if o['code'] == 'road.straight'}

    def clean(objects):
        """No sidewalk lies on another one or under a street."""
        ground = [(o['code'], box(o)) for o in objects if o['code'] in ('road.straight', 'sidewalk.paving')]
        for i, (code, a) in enumerate(ground):
            for other, b in ground[:i]:
                if code == other == 'road.straight':
                    continue
                assert min(a[2], b[2])-max(a[0], b[0]) < 2 or min(a[3], b[3])-max(a[1], b[1]) < 2, (code, a, other, b)

    def field(selector, text):
        if not page.is_visible(selector):
            page.click('#toggleProperties')
        page.fill(selector, text)
        page.press(selector, 'Enter')

    # How many halves of round corners are drawn at this moment, those of a side street and those of a bend.
    corners = lambda: [page.locator(f'#draw [data-ground="{kind}"]').count() for kind in ('road-return', 'road-bend')]
    hint = lambda: page.inner_text('#hint')
    read = lambda: page.inner_text('#readout')
    try:
        page.goto(source.as_uri(), timeout=40000)
        # A bend: its other half gets shorter and longer with it, already in the hand.
        bend = [street('s', -15600, -3600, 3600, 3600), street('t', -3600, -3600, 3600, 15600),
                *cells('in', -15600, 3600, -3600, 6600), *cells('in', -6600, 6600, -3600, 15600)]
        load(*bend)
        before = save()
        press(-9600, 0)
        # Two metres used to snap back to where the street was.
        for by in (1000, 2000, 3000, 6000, -2000, -5000):
            said = []
            drag((-9600, 0), (-9600, by), seen=lambda: said.append(read()))
            after = save()
            assert streets(after) == {'s': [-15600, by-3600, 3600, by+3600], 't': [-3600, by-3600, 3600, 15600]}, (by, streets(after))
            assert said == ['이어진 차도도 맞춤'], said
            assert '이어진 차도의 길이도 함께 맞췄어요' in hint(), hint()
            clean(after)
            # One step back brings everything back, one forward the same street.
            undo()
            assert save() == before
            page.click('#redo')
            assert save() == after
            undo()
        # Between two corners a slip along the street counts for nothing, a clear pull says why.
        load(street('s', -14000, -3600, 14000, 3600), street('l', -14000, -3600, -6800, 14400), street('r', 6800, -3600, 14000, 14400))
        press(-3000, 0)
        drag((-3000, 0), (-1700, 4000))
        assert streets(save()) == {'s': [-14000, 400, 14000, 7600], 'l': [-14000, 400, -6800, 14400], 'r': [6800, 400, 14000, 14400]}
        undo()
        drag((-3000, 0), (4000, 1000))
        assert streets(save())['s'] == [-14000, -2600, 14000, 4600] and '옆으로만 옮길 수 있어요' in hint(), hint()
        undo()
        # The other two never go away.
        drag((-3000, 0), (-3000, 16000))
        after = streets(save())
        assert after['l'][3] == 14400 and 2500 <= after['l'][3]-after['s'][3] < 2700 and after['l'][1] == after['s'][1], after
        assert '없어지지 않는 데까지만 옮겼어요' in hint(), hint()
        undo()
        # A street of two pieces is one: chosen, measured, moved, copied and deleted.
        long = [street('a', -58000, -3600, 28400, 3600), street('b', 28400, -3600, 50000, 3600), *cells('w', -57000, 3600, 48000, 6600)]
        load(*long)
        before = save()
        for x in (-30000, 40000):
            press(x, 0)
            drag((x, 0), (x, -9000))
            after = save()
            assert streets(after) == {'a': [-58000, -12600, 28400, -5400], 'b': [28400, -12600, 50000, -5400]}, after
            assert {box(o)[1] for o in after if o['code'] == 'sidewalk.paving'} == {-5400}
            undo()
            page.keyboard.press('Escape')
            press(x, 0)
            field('#roadLength', '60')
            lengths = [b[2]-b[0] for b in streets(save()).values()]
            assert lengths == [60000], lengths
            undo()
            field('#roadLength', '120')
            assert sum(b[2]-b[0] for b in streets(save()).values()) == 120000
            undo()
            assert save() == before
            page.click('#remove')
            assert not streets(save()) and hint().startswith('삭제했어요'), hint()
            undo()
            assert save() == before
        # The joint of its pieces is not to be seen. A side street stands there as
        # anywhere else, and the long one still moves in one piece.
        load(*long[:2], street('t', -3600, -3600, 3600, 30000))
        press(0, 22000)
        for x in (18000, 24000, 28400, 30000, 37000):
            said = []
            drag((0, 22000), (x, 22000), seen=lambda: said.append(corners()))
            assert streets(save())['t'] == [x-3600, -3600, x+3600, 30000], (x, streets(save()))
            assert said == [corners()] == [[4, 0]], (x, said, corners())
            assert '모퉁이' not in hint(), hint()
            undo()
        drag((0, 22000), (29000, 22000))
        page.keyboard.press('Escape')
        press(-30000, 0)
        drag((-30000, 0), (-30000, 4000))
        assert streets(save()) == {'a': [-58000, 400, 28400, 7600], 'b': [28400, 400, 50000, 7600], 't': [25400, 400, 32600, 30000]}, streets(save())
        undo(2)
        # A part with another width still belongs to the street. Only its width is its own.
        wide = [street('a', -30000, -3600, -6000, 3600), street('m', -6000, -6000, 6000, 6000), street('b', 6000, -3600, 30000, 3600),
                street('t', 14400, -3600, 21600, 24000)]
        load(*wide)
        before = save()
        for x in (-20000, 0, 9000):
            press(x, 0)
            drag((x, 0), (x, 5000))
            after = save()
            assert streets(after) == {'a': [-30000, 1400, -6000, 8600], 'm': [-6000, -1000, 6000, 11000], 'b': [6000, 1400, 30000, 8600],
                                      't': [14400, 1400, 21600, 24000]}, (x, streets(after))
            undo()
            assert save() == before
            page.click('#redo')
            assert save() == after
            undo()
            page.keyboard.press('Escape')
        press(-20000, 0)
        field('#roadLength', '70')
        assert sum(b[2]-b[0] for name, b in streets(save()).items() if name != 't') == 70000, streets(save())
        undo()
        field('#roadLength', '40')
        after = streets(save())
        assert sorted(b[2]-b[0] for name, b in after.items() if name != 't') == [4000, 12000, 24000], after
        undo()
        field('#streetWidth', '9')
        assert streets(save()) == {**streets(before), 'a': [-30000, -4500, -6000, 4500]}, streets(save())
        undo()
        page.click('#remove')
        assert list(streets(save())) == ['t']
        undo()
        assert save() == before
        # A sidewalk that a side street was drawn across comes to light below it, in one layer.
        load(street('s', -30000, -3600, 30000, 3600), *cells('w', -27000, 3600, 27000, 6600), street('t', -3600, -3600, 3600, 24000),
             under=('w-24000-0-27000', 'w-27000-0-27000'))
        press(0, 18000)
        for by in (700, 2500, 8000, -4000):
            drag((0, 18000), (by, 18000))
            after = save()
            assert streets(after)['t'] == [by-3600, -3600, by+3600, 24000], streets(after)
            rows = sorted(box(o) for o in after if o['code'] == 'sidewalk.paving')
            assert all(b[0]-a[2] >= -1 for a, b in zip(rows, rows[1:])), rows
            assert rows[0][0] == -27000 and rows[-1][2] == 27000, rows
            assert all(b[0]-a[2] <= 1 or a[2] >= by-3601 and b[0] <= by+3601 for a, b in zip(rows, rows[1:])), rows
            undo()
        # Two side streets come together to a crossroads, and only the hidden end gives way.
        cross = [street('m', -30000, -3600, 30000, 3600), street('up', 4400, -24000, 11600, 3600), street('low', -2800, -3600, 4400, 24000)]
        load(*cross)
        before = save()
        press(800, 14000)
        for by, at in ((2000, None), (4500, [4400, 3600, 11600, 24000]), (9000, [4400, 3600, 11600, 24000]), (13500, [11600, -3600, 18800, 24000])):
            said = []
            drag((800, 14000), (800+by, 14000), seen=lambda: said.append(hint()))
            assert streets(save()) == {**streets(before), **({'low': at} if at else {})}, (by, streets(save()))
            assert '맞은편 차도' in said[0] and ('한 줄로' in said[0]) == (at is not None and at[1] == 3600), said
            if at:
                undo()
            assert save() == before
        # Between two streets it comes in line with the side streets of both, from either side.
        for start in (-8000, 24000):
            load(street('m1', -30000, -15600, 36000, -8400), street('m2', -30000, 10400, 36000, 17600), street('up', 4400, -30000, 11600, -8400),
                 street('down', 4400, 10400, 11600, 32000), street('mid', start-3600, -15600, start+3600, 17600))
            before = save()
            press(start, 3000)
            for hand, at in ((8000, 8000), (9500, 8000), (6500, 8000), (14500, 15200)):
                drag((start, 3000), (hand, 3000))
                now = streets(save())
                want = [4400, -8400, 11600, 10400] if at == 8000 else [11600, -15600, 18800, 17600]
                assert now == {**streets(before), 'mid': want}, (start, hand, now)
                undo()
                assert save() == before
        # Up against a house: as far as a nearer hand gets, the reason if that is nowhere.
        for walk in (False, True):
            load(street('s', -30000, -3600, 24000, 3600), street('t', 6400, -3600, 13600, 24000), *(cells('w', -27000, -6600, 21000, -3600) if walk else []),
                 ['h', 'building.villa', -8000, -7000-5000*walk, 0, {}])
            before = save()
            top = page.evaluate("o=>AtlasConstraints.bounds(o)[3]", next(o for o in before if o['instanceId'] == 'h'))
            press(18000, 0)
            for by in ((-6500, -8500) if walk else (-3000, -5000)):
                said = []
                drag((18000, 0), (18000, by), seen=lambda: said.append(read()))
                after = save()
                assert streets(after)['s'][1] == round(top) and streets(after)['t'][1] == round(top), (top, streets(after))
                assert said[0].startswith('빈자리로 비켜 놓아요 · ') and '이어진 차도도 맞춤' in said[0], said
                assert hint().startswith('빈자리로 옮기면서 겹친 보도는' if walk else '겹치지 않게 빈자리로 옮기면서 이어진 차도의 길이도'), hint()
                clean(after)
                undo()
                assert save() == before
            drag((18000, 0), (18000, by))
            before = save()
            drag((18000, round(top)+3600), (18000, round(top)+1000), seen=lambda: said.append(read()))
            assert save() == before and said[-1] == '건물과 겹치지 않는 데까지' and hint() == '더 옮기면 건물과 겹쳐요.', (said, hint())
        # An arm that springs back to its exit leaves nothing to undo, and a set says what holds it.
        for code in ('road.intersection.four_way', 'road.intersection.roundabout'):
            load(street('w', -40000, -3600, 40000, 3600), street('n', -3600, -40000, 3600, 40000))
            page.evaluate('code=>pickAsset(code)', code)
            press(0, 0)
            page.keyboard.press('Escape')
            before = save()
            press(-36000, 0)
            drag((-36000, 0), (-36000, 800))
            assert save() == before, code
            if code.endswith('roundabout'):
                page.keyboard.press('Escape')
                press(8000, 8000)
                drag((8000, 8000), (15000, 8000), seen=lambda: said.append(read()))
                assert save() == before and said[-1] == '교차로에 맞춤 · 더 끌면 옮겨져요', said
                assert hint() == '교차로에 맞는 자리라 그대로 두었어요. 더 멀리 끌면 옮겨져요.', hint()
            undo()
            assert len(streets(save())) == 2, 'the last step is still the set itself'
        assert not errors, errors
        print('PASS', source.name, 'touch' if touch else 'mouse', 'corners that stay closed, stops, streets in two pieces and with a wider part, crossroads, houses and sets in the way, undo and redo')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        portable = Path(folder) / 'portable.html'
        portable.write_text(build(), encoding='utf-8')
        with pw.chromium.launch(channel='chrome') as browser:
            check(browser, ROOT / 'index.html')
            check(browser, portable, touch=True)
