"""Draw sidewalks and lots by hand in Chrome: strips along kerbs, past side streets
and around houses, lots beneath streets, a brush that stays in the hand, and touch."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WALK, ROAD = 'sidewalk.paving', 'road.straight'


def box(o):
    x, y, _ = o['position']
    opt = o['options']
    if o['code'] == ROAD:
        a, b = opt.get('lengthMm') or 7200*(opt.get('repeat') or 1), opt.get('roadWidthMm', 7200)
    else:
        a, b = opt.get('lengthMm') or 3000*(opt.get('repeat') or 1), opt.get('walkWidthMm', 3000)
    if o['rotation'] % 180:
        a, b = b, a
    return [x-a/2, y-b/2, x+a/2, y+b/2]


def hull(items):
    rows = [box(o) for o in items]
    return [f(b[i] for b in rows) for i, f in enumerate((min, min, max, max))]


def overlaps(items):
    rows = [box(o) for o in items]
    return [(a, b) for i, a in enumerate(rows) for b in rows[:i]
            if min(a[2], b[2])-max(a[0], b[0]) > 1 and min(a[3], b[3])-max(a[1], b[1]) > 1]


def readout(page):
    # A move is drawn with the next frame.
    page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
    return page.inner_text('#readout')


# The grip on the side of a lot that lies farthest out along x or y (0 or 1).
def lot_grip(page, axis, out):
    grips = []
    for grip in page.query_selector_all(f'#highlight [data-grip="plot"][data-axis="{axis}"]'):
        area = grip.bounding_box()
        x, y = area['x']+area['width']/2, area['y']+area['height']/2
        # On the screen x runs right and down, y left and down.
        grips.append((out*((1 if axis == 0 else -1)*x*.57735+y), x, y))
    return max(grips)[1:]


def editor(page, errors):
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: errors.append(str(e)))

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def objects():
        (page.tap if page.viewport_size['width'] < 700 else page.click)('#save')
        with page.expect_download() as out:
            (page.tap if page.viewport_size['width'] < 700 else page.click)('#jsonOut')
        return json.loads(out.value.path().read_bytes())['objects']

    return point, objects


def desktop(browser, source):
    page = browser.new_page(viewport=dict(width=1366, height=850), offline=True, accept_downloads=True)
    errors = []
    point, objects = editor(page, errors)
    click, mouse, press = page.click, page.mouse, page.keyboard.press

    def drag(*points, release=True):
        mouse.move(*point(*points[0]))
        mouse.down()
        for p in points[1:]:
            mouse.move(*point(*p), steps=9)
        if release:
            mouse.up()

    def brush(kind):
        card = '#tiles [data-brush="site"]' if kind == 'site' else f'#tiles [data-code="{kind}"]'
        if page.get_attribute(card, 'aria-pressed') != 'true':
            click(card)

    def walks(items=None):
        return [o for o in items or objects() if o['code'] == WALK and not o['options'].get('site')]

    def lots(items=None):
        return [o for o in items or objects() if o['options'].get('site')]

    def armed():
        return page.get_attribute('#pointer', 'aria-pressed') == 'false'

    def selected():
        return page.evaluate('()=>document.querySelector("#highlight [data-grip]")!==null')

    try:
        page.goto((ROOT / source).as_uri(), timeout=40000)

        # A side street does not stop the strip. A slanted hand still draws one
        # straight strip against the kerb, and it is what the preview showed.
        click('#blank')
        brush(ROAD)
        drag((-15000, 0), (15000, 0))
        drag((0, 0), (0, 9000))
        brush(WALK)
        assert page.get_attribute('#paveLine', 'aria-pressed') == 'true'
        drag((-13000, 4300), (13000, 6100), release=False)
        assert readout(page).startswith('보도 ')
        shown = page.locator('#draw .unit').count()
        mouse.up()
        scene = objects()
        strip = walks(scene)
        assert len(scene) == shown and len(strip) >= 6, (shown, len(scene))
        assert {(box(o)[1], box(o)[3]) for o in strip} == {(3600, 6600)}, strip
        assert not overlaps(strip) and not [o for o in strip if box(o)[2] > -3600 and box(o)[0] < 3600], strip
        assert hull(strip)[0] <= -13000 and hull(strip)[2] >= 13000
        assert len({o['options']['pavingGroup'] for o in strip}) == 1

        # The brush stays. On the asphalt the nearer kerb is meant.
        assert armed()
        drag((-13000, -2400), (13000, -3300))
        both = walks()
        assert {(box(o)[1], box(o)[3]) for o in both[len(strip):]} == {(-6600, -3600)}, both
        # Again over the same place: a sentence and no undo step.
        drag((-12000, -5000), (12000, -5000))
        assert '이미 보도가' in page.inner_text('#hint') and walks() == both and armed()
        click('#undo')
        assert walks() == strip and armed()
        click('#redo')
        assert walks() == both and armed()
        press('Escape')
        assert not armed() and selected()
        press('Escape')
        assert not selected()

        # A house keeps its place, the strip goes on behind it.
        click('#blank')
        page.fill('#query', '단독주택')
        click('#tiles [data-code="building.house"]')
        mouse.click(*point(0, 0))
        page.fill('#query', '')
        brush(WALK)
        drag((-12000, 300), (12000, -300), release=False)
        assert page.locator('#snapGuide [data-paving-skip]').count() == 1
        assert '건물 자리 비움' in readout(page)
        mouse.up()
        parted = walks()
        assert page.inner_text('#hint').startswith('건물 자리는 비우고 보도를 깔았어요')
        assert hull(parted)[0] <= -12000 and hull(parted)[2] >= 12000
        assert not [o for o in parted if box(o)[2] > -4170 and box(o)[0] < 4170], parted
        # Nothing at all fits inside the house. That is said, with a way out.
        drag((-1500, 0), (1500, 0))
        assert '건물 자리예요' in page.inner_text('#obstacle, #hint') and walks() == parted

        # A lot is as large as the drag and leaves its ground to the street,
        # whichever of the two was drawn first. A click on the crossing selects
        # the street, one beside it the lot.
        for order in ((ROAD, 'site'), ('site', ROAD)):
            click('#blank')
            for kind in order:
                brush(kind)
                drag(*(((-15000, 1000), (15000, 1000)) if kind == ROAD else ((-9000, -8000), (9000, 10000))))
            press('Escape')
            press('Escape')
            scene = objects()
            assert len(lots(scene)) == 6 and hull(lots(scene)) == [-9000, -8000, 9000, 10000], (order, lots(scene))
            paper = page.locator('#draw .unit').evaluate_all('nodes=>nodes.map(n=>n.dataset.id)')
            # Nothing is drawn of the two rows that the street covers altogether.
            # The other four are cut at its kerbs, so their order does not matter.
            _, near, _, far = box(next(o for o in scene if o['code'] == ROAD))
            beneath = [o for o in lots(scene) if box(o)[1] >= near and box(o)[3] <= far]
            assert len(beneath) == 2 and not [o for o in beneath if o['instanceId'] in paper], (order, paper)
            assert not [o for o in lots(scene) if o not in beneath and o['instanceId'] not in paper], (order, paper)
            mouse.click(*point(3000, 2500))
            assert page.locator('#highlight [data-grip="roadWidthMm"]').count(), order
            mouse.click(*point(3000, 8000, 150))
            assert page.locator('#highlight [data-grip="plot"]').count() >= 4, order

        # A lot that is let go near a kerb lies flush with it and takes its house
        # along, whichever row the hand holds.
        click('#blank')
        brush(ROAD)
        drag((-15000, -9000), (15000, -9000))
        brush('site')
        drag((-6000, -2000), (6000, 7000))
        press('Escape')
        press('Escape')
        page.fill('#query', '단독주택')
        click('#tiles [data-code="building.house"]')
        mouse.click(*point(0, 2500))
        page.fill('#query', '')
        click('#pointer')
        before = objects()
        house = before[-1]
        assert hull(lots(before)) == [-6000, -2000, 6000, 7000] and house['code'] == 'building.house'
        mouse.click(*point(5400, 6300, 150))
        drag((5400, 6300, 150), (5400, 3100, 150))
        moved = objects()
        assert hull(lots(moved)) == [-6000, -5400, 6000, 3600], lots(moved)
        assert moved[-1]['position'][1] == house['position'][1]-3400, moved[-1]
        click('#undo')
        assert objects() == before

        # Every side of a lot has a grip and moves alone, the house stays where
        # it is. Near the kerb the side meets it.
        def pull(axis, out, by):
            x, y = lot_grip(page, axis, out)
            dx, dy = [b-a for a, b in zip(point(0, 0), point(*by))]
            mouse.move(x, y)
            mouse.down()
            mouse.move(x+dx, y+dy, steps=9)
            shown = readout(page)
            mouse.up()
            return shown

        assert page.locator('#highlight [data-grip="plot"]').count() == 4
        assert pull(0, 1, (4000, 0)) == '대지 16 × 9 m'
        assert hull(lots()) == [-6000, -2000, 10000, 7000] and not overlaps(lots())
        assert pull(1, 1, (0, -2500)) == '대지 16 × 6.5 m'
        assert pull(1, -1, (0, -3000)) == '대지 16 × 9.9 m · 차도에 맞춤'
        wide = objects()
        assert hull(lots(wide)) == [-6000, -5400, 10000, 4500] and not overlaps(lots(wide)), lots(wide)
        assert [o for o in wide if o['code'] == 'building.house'] == [house]
        for _ in range(3):
            click('#undo')
        assert objects() == before
        # Through the opposite side it goes no further than the smallest lot.
        pull(0, 1, (-24000, 0))
        assert hull(lots()) == [-6000, -2000, -4200, 7000], hull(lots())
        click('#undo')

        # A typed size moves the side in the open.
        if page.locator('#inspector').is_hidden():
            click('#toggleProperties')
        assert (page.input_value('#plotWidth'), page.input_value('#plotDepth')) == ('12', '9')
        page.fill('#plotDepth', '14.5')
        press('Enter')
        assert hull(lots()) == [-6000, -2000, 6000, 12500] and '14.5 m로 바꿨어요' in page.inner_text('#hint')
        click('#plotWidthMore')
        assert hull(lots()) == [-6000, -2000, 7000, 12500], hull(lots())
        click('#undo')
        click('#undo')
        assert objects() == before

        # A lot turns about its middle and takes the house along.
        click('#turnObject')
        turned = objects()
        assert hull(lots(turned)) == [-4500, -3500, 4500, 8500], hull(lots(turned))
        assert turned[-1]['position'] == house['position'] and turned[-1]['rotation'] == 90
        for _ in range(3):
            click('#turnObject')
        assert objects() == before

        # Up to the next lot it touches it, further on the two are one.
        press('Escape')
        brush('site')
        drag((9000, -2000), (18000, 7000))
        press('Escape')
        press('Escape')
        mouse.click(*point(-5000, 6000, 150))
        assert pull(0, 1, (3300, 0)) == '대지 15 × 9 m · 대지에 맞춤'
        assert len({o['options']['pavingGroup'] for o in lots()}) == 2 and not overlaps(lots())
        click('#undo')
        assert pull(0, 1, (6000, 0)) == '대지 24 × 9 m · 기존 대지와 합침'
        assert len({o['options']['pavingGroup'] for o in lots()}) == 1 and hull(lots()) == [-6000, -2000, 18000, 7000]
        click('#undo')
        # Carried onto the next lot with 옮기기 it becomes one with it as well.
        click('#moveHere')
        assert page.inner_text('#aimName') == '대지 옮기는 중'
        spot = point(11000, 3000)
        mouse.move(*spot, steps=5)
        page.wait_for_function("document.getElementById('readout').textContent==='누르면 기존 대지와 합쳐져요'")
        mouse.click(*spot)
        assert page.inner_text('#hint') == '기존 대지와 하나로 합쳤어요.'
        assert len({o['options']['pavingGroup'] for o in lots()}) == 1 and (hull(lots())[0], hull(lots())[2]) == (6000, 18000), lots()
        click('#undo')
        assert len({o['options']['pavingGroup'] for o in lots()}) == 2

        # The second mode fills the rectangle of the drag and tells its size.
        click('#blank')
        brush(WALK)
        click('#paveArea')
        drag((-6000, -4000), (6000, 5000), release=False)
        assert readout(page) == '보도 12 × 9 m'
        mouse.up()
        assert hull(walks()) == [-6000, -4000, 6000, 5000] and not overlaps(walks())
        click('#paveLine')
        assert not errors, errors
        print('PASS', source, 'strips, side streets, houses, lots cut by streets and their sides, undo with the brush in the hand')
    finally:
        page.close()


def phone(browser, source):
    page = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True,
                            offline=True, accept_downloads=True)
    errors = []
    point, objects = editor(page, errors)
    cdp = page.context.new_cdp_session(page)

    def fingers(kind, *points):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touch'+kind, 'touchPoints': [
            dict(x=x, y=y, id=i) for i, (x, y) in enumerate(points)]})

    def drag(*points):
        track = [point(*p) for p in points]
        fingers('Start', track[0])
        for (a, b), (c, d) in zip(track, track[1:]):
            for i in range(1, 9):
                fingers('Move', (a+(c-a)*i/8, b+(d-b)*i/8))
        fingers('End')

    try:
        page.goto((ROOT / source).as_uri(), timeout=40000)
        page.tap('#blank')
        page.tap(f'#tiles [data-code="{ROAD}"]')
        drag((-9000, 0), (9000, 0))
        page.tap(f'#tiles [data-code="{WALK}"]')
        drag((-8000, 2500), (8000, 4800))
        drag((-8000, -5200), (8000, -4400))
        scene = objects()
        strip = [o for o in scene if o['code'] == WALK]
        assert {(box(o)[1], box(o)[3]) for o in strip} == {(3600, 6600), (-6600, -3600)}, strip
        # Two fingers look around. They lay nothing, even if one landed first.
        fingers('Start', (170, 330))
        fingers('Move', (174, 332))
        fingers('Start', (170, 330), (230, 360))
        for i in range(1, 7):
            fingers('Move', (170-6*i, 330-3*i), (230+6*i, 360+3*i))
        fingers('End')
        assert objects() == scene
        page.tap('#undo')
        assert len([o for o in objects() if o['code'] == WALK]) < len(strip)
        assert page.inner_text('#finishPick') == '완료'
        page.tap('#finishPick')
        assert page.locator('#highlight [data-grip="walkWidthMm"]').count()

        # A finger pulls the side of a lot like a mouse does.
        page.tap('#blank')
        page.tap('#tiles [data-brush="site"]')
        drag((-4500, -4500), (4500, 4500))
        page.tap('#finishPick')
        x, y = lot_grip(page, 0, 1)
        dx, dy = [b-a for a, b in zip(point(0, 0), point(3000, 0))]
        fingers('Start', (x, y))
        for i in range(1, 9):
            fingers('Move', (x+dx*i/8, y+dy*i/8))
        assert readout(page) == '대지 12 × 9 m'
        fingers('End')
        lot = [o for o in objects() if o['options'].get('site')]
        assert hull(lot) == [-4500, -4500, 7500, 4500] and not overlaps(lot), lot
        assert not errors, errors
        print('PASS', source, 'strips by touch, pinch with the brush in the hand, undo and finish, the side of a lot')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless='--visible' not in sys.argv)
        for entry in ['index.html', 'Open-Urban-Atlas.html']:
            desktop(chrome, entry)
            phone(chrome, entry)
