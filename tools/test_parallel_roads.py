"""Turn a T into three parallel roads, deliberately missing on each edit."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from portable import build


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport={'width': 1480, 'height': 960}, offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    click, mouse = page.click, page.mouse

    def point(x, y):
        return page.locator('#world').evaluate("""(world, [x,y])=>{
            const q = new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(world.getScreenCTM())
            return [Math.round(q.x),Math.round(q.y)]
        }""", [x, y])

    def drag(start, end):
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=14)
        mouse.up()

    def pick(code):
        page.fill('#query', page.evaluate('key=>ATLAS.items[key].nameKo', code))
        click(f'#tiles [data-code="{code}"]')

    def fresh():
        click('#blank')
        if page.get_attribute('#snap', 'aria-pressed') != 'true':
            click('#snap')
        for _ in range(2):
            click('#decrease')

    def save():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())['objects']

    def rejected(previous, reason='나란한 차도'):
        # After clicking the floating turn button, the captured pointer
        # leaves the canvas and its warning is retained in the status line.
        message = page.inner_text('#obstacle' if page.is_visible('#obstacle') else '#hint')
        assert reason in message, message
        assert save() == previous

    try:
        page.goto(source.as_uri(), timeout=40000)
        click('#blank')
        if page.get_attribute('#snap', 'aria-pressed') == 'false':
            click('#snap')
        click('#tiles [data-code="road.straight"]')
        drag((-13000, 0), (13000, 0))
        click('#pointer')
        click('[data-brush="road.straight"]')
        drag((0, 0), (0, 7600))
        junction = save()
        assert [o['rotation'] for o in junction] == [0, 90]
        click('#pointer')
        mouse.click(*point(0, 6600))
        # Turned on the spot it would lie along the other street. It turns beside it.
        click('#turnObject')
        beside = save()
        assert beside[0] == junction[0] and beside[1]['rotation'] % 180 == 0, beside
        assert abs(beside[1]['position'][1] - beside[0]['position'][1]) == 7200, beside
        assert '옮겨서 돌렸어요' in page.inner_text('#hint')
        page.keyboard.press('Control+z')
        assert save() == junction

        # Moving the arm away first permits the same quarter-turn in its place.
        # It is still selected; only then does a drag move a street.
        drag((0, 6600), (0, 14200))
        moved = save()
        # It comes to rest with its end on the kerb of the other street.
        end = moved[1]['position'][1] - moved[1]['options']['lengthMm'] / 2
        assert moved[0] == junction[0] and end == moved[0]['position'][1] + 3600, moved
        click('#turnObject')
        turned = save()
        assert turned[1]['rotation'] == 180
        if not page.is_visible('#copy'):
            click('#toggleProperties')
        # A copy put on the other street lands beside it, not on top.
        click('#copy')
        mouse.click(*point(3000, 0))
        beside = save()
        assert len(beside) == 3 and beside[:2] == turned
        assert abs(beside[2]['position'][1] - turned[0]['position'][1]) >= 7200
        page.keyboard.press('Control+z')
        assert save() == turned
        mouse.click(*point(0, 11000))
        click('#copy')
        mouse.click(*point(0, -10500))
        triple = save()
        assert len(triple) == 3 and triple[:2] == turned

        click('#pointer')
        mouse.click(*point(0, 0))
        click('#groundMode')
        page.select_option('#roadWidth', '19200')
        rejected(triple)
        page.select_option('#roadWidth', '13200')
        wider = save()
        assert wider[0]['options']['roadWidthMm'] == 13200 and wider[1:] == triple[1:]

        # Only successful operations should consume a history entry.
        for expected in (triple, turned, moved, junction):
            page.keyboard.press('Control+z')
            assert save() == expected
        for expected in (moved, turned, triple, wider):
            page.keyboard.press('Control+y')
            assert save() == expected

        # A short perpendicular street must keep an exposed arm when
        # the wider street moves or grows across it. Test both sides
        # of the boundary with ordinary 100 mm snapping enabled.
        for y in (-5600, -6500):
            click('#blank')
            click('#tiles [data-code="road.straight"]')
            drag((-13000, y), (13000, y))
            click('#pointer')
            mouse.click(*point(-10000, y))
            click('#groundMode')
            page.select_option('#roadWidth', '3000')
            click('#pointer')
            click('[data-brush="road.straight"]')
            # Without snapping the arm stops short instead of joining.
            click('#snap')
            drag((0, 0), (0, 600))
            click('#snap')
            pair = save()
            assert [o['rotation'] for o in pair] == [0, 90]
            click('#pointer')
            mouse.click(*point(-10000, y))
            click('#groundMode')
            page.select_option('#roadWidth', '19200')
            if y == -5600:
                rejected(pair, '전부 가려져요')
                continue
            connected = save()
            assert connected[0]['options']['roadWidthMm'] == 19200
            assert connected[1] == pair[1], [pair, connected]
            # The arm ends at it and goes along. Hardly any of it is left, so this one stays.
            drag((-10000, y), (-10000, 0))
            rejected(connected, '이어진 차도가 없어져요')

        # The asphalt clears the other road. Its five attached paving
        # cells would cover most of the opposing sidewalk, so all of it
        # stops where the two sidewalks meet.
        fresh()
        for y in (-8600, 8600):
            pick('road.straight')
            drag((-14400, y), (13600, y))
        for y in (-3500, 3500):
            pick('sidewalk.paving')
            drag((-6000, y), (6000, y))
        click('#pointer')
        banks = save()
        assert len(banks) == 12
        click('#snap')
        mouse.click(*point(-9000, -8600))
        drag((-9000, -8600), (-9000, -2600))
        beside = save()
        assert beside[1] == banks[1] and beside[7:] == banks[7:]
        assert all(abs(beside[7]['position'][1] - o['position'][1] - 3000) < 1 for o in beside[2:7]), beside
        dy = beside[0]['position'][1] - banks[0]['position'][1]
        assert all(abs(beside[i]['position'][1] - banks[i]['position'][1] - dy) < 1 for i in range(2, 7)), beside
        page.keyboard.press('Control+z')
        assert save() == banks
        drag((-9000, -8600), (-9000, -5600))
        closer = save()
        assert closer[1] == banks[1] and closer[7:] == banks[7:]
        dy = closer[0]['position'][1] - banks[0]['position'][1]
        assert 2900 < dy < 3100
        assert all(closer[i]['position'][1] - banks[i]['position'][1] == dy for i in range(2, 7))
        page.keyboard.press('Control+z')
        assert save() == banks
        page.keyboard.press('Control+y')
        assert save() == closer

        # Two separate crossings look valid on their own. On snapping
        # the roads together a signal base would block the opposite cut.
        # The one that comes along makes room on its own street.
        fresh()
        for start, end in [(-20200, -6200), (6000, 19900)]:
            pick('road.straight')
            drag((start, 0), (end, 0))
        left, right = save()
        edge = left['position'][0] + left['options']['repeat'] * 3600
        other = right['position'][0] - right['options']['repeat'] * 3600
        # A new crossing is 4.2 m wide and stands 40 cm from the end here.
        for x in (edge - 2500, other + 2500):
            pick('crossing.assembly')
            mouse.click(*point(x, 0))
        click('#pointer')
        crossings = save()
        assert len(crossings) == 4
        assert abs(crossings[2]['position'][0] - edge + 2500) <= 100 and abs(crossings[3]['position'][0] - other - 2500) <= 100, crossings
        join = (-15500 + other - edge, 0)
        mouse.click(*point(-15500, 0))
        drag((-15500, 0), join)
        apart = save()
        assert apart[1] == crossings[1] and len(apart) == 4, apart
        assert apart[0]['position'][0] - left['position'][0] == other - edge
        mine, theirs = sorted((o['position'][0], o['options']['widthMm']) for o in apart[2:])
        assert apart[0]['position'][0] < mine[0] < other and theirs[0] == crossings[3]['position'][0], apart
        assert theirs[0] - mine[0] >= (mine[1] + theirs[1]) / 2, apart
        assert '횡단보도' in page.inner_text('#hint'), page.inner_text('#hint')
        page.keyboard.press('Control+z')
        assert save() == crossings
        drag((edge - 2500, 0), (edge - 5700, 0))
        spaced = save()
        assert spaced[:2] == crossings[:2] and spaced[-1] == crossings[-1]
        assert spaced[2]['position'][0] < edge - 5500
        mouse.click(*point(-15500, 0))
        drag((-15500, 0), join)
        joined = save()
        assert joined[0]['position'][0] - left['position'][0] == other - edge
        assert joined[2]['position'][0] - spaced[2]['position'][0] == other - edge

        # Remove the aligned arm below a vehicle. The remaining street
        # keeps its heading and carries the car on the next drag.
        fresh()
        pick('road.straight')
        drag((-14800, 0), (13200, 0))
        pick('road.straight')
        drag((0, -14200), (0, 13000))
        pick('vehicle.car')
        mouse.click(*point(-900, 1700))
        click('#pointer')
        original = save()
        mouse.click(*point(-11000, 0))
        page.keyboard.press('Delete')
        remaining = save()
        assert remaining == original[1:] and len(remaining) == 2
        mouse.click(*point(0, 9600))
        drag((0, 9600), (9900, 9600))
        moved = save()
        assert moved[0]['position'][0] > 9500
        for axis in (0, 1):
            assert moved[1]['position'][axis] - moved[0]['position'][axis] == (
                remaining[1]['position'][axis] - remaining[0]['position'][axis])
        click('#groundMode')
        page.select_option('#roadWidth', '3000')
        rejected(moved, '차도 폭보다 넓어요')
        for expected in (remaining, original):
            page.keyboard.press('Control+z')
            assert save() == expected
        for expected in (remaining, moved):
            page.keyboard.press('Control+y')
            assert save() == expected
        assert not errors, errors
        print('PASS', source.name, 'T-junction, parallel streets, paving, crossings, traffic and undo/redo')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        portable = Path(folder) / 'portable.html'
        portable.write_text(build(), encoding='utf-8')
        with pw.chromium.launch(channel='chrome') as browser:
            check(browser, ROOT / 'index.html')
            check(browser, portable)
