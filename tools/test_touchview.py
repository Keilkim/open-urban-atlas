"""Replay phone gestures with actual touch contacts in Chrome, including late pinches."""
import json
from math import atan2, cos, dist, radians, sin
from pathlib import Path
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True,
                            is_mobile=True, accept_downloads=True)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    cdp = page.context.new_cdp_session(page)

    def fingers(phase, *points):
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touch' + phase,
            'touchPoints': [dict(x=x, y=y, id=i+1) for i, (x, y) in enumerate(points)]
        })

    def scene():
        page.tap('#save')
        with page.expect_download() as event:
            page.tap('#jsonOut')
        return json.loads(event.value.path().read_text())['objects']

    def camera():
        return page.locator('#world').evaluate('''node=>{
          const m=node.getScreenCTM()
          return [m.a,m.e,m.f]
        }''')

    def pinch(factor=2, dx=0, dy=0, late=False, cancel=False):
        # Initial contacts are on the road, around its midpoint.
        old = camera()[0]
        if late:
            fingers('Start', (cx-60, cy-34))
            fingers('Move', (cx-40, cy-20))
            page.wait_for_timeout(50)
        # Until the second finger arrives, the first one slides the paper.
        _, ox, oy = camera()
        fingers('Start', (cx-40, cy-20), (cx+40, cy+20))
        for step in range(1, 9):
            t = step/8
            x, y, r = cx+dx*t, cy+dy*t, 20*(1+(factor-1)*t)
            fingers('Move', (x-r*2,y-r), (x+r*2,y+r))
        fingers('Cancel' if cancel else 'End')
        k, tx, ty = camera()
        assert abs(k/old-factor) < .02, (old, k, factor)
        assert abs((cx-ox)*k/old+tx-cx-dx) < 1
        assert abs((cy-oy)*k/old+ty-cy-dy) < 1

    try:
        page.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=35000)
        page.tap('#blank')
        page.tap('[data-brush="road.straight"]')
        area = page.locator('#canvas').bounding_box()
        cx, cy = round(area['x']+area['width']/2), round(area['y']+area['height']/2)
        fingers('Start', (cx-114, cy-66))
        for i in range(-5,7):
            fingers('Move', (cx+i*19, cy+i*11))
        fingers('End')
        page.tap('#pointer')
        roads = scene()
        assert [o['code'] for o in roads] == ['road.straight']

        pinch(dx=12, dy=20)
        pinch(.5, dx=-6, dy=-10)
        pinch(1, dx=30, dy=32)
        assert scene() == roads
        page.tap('#undo')
        assert scene() == [], 'Zooming should not add a history entry'
        page.tap('#redo')
        page.tap('#fit')
        page.tap('#pointer')
        pinch(late=True)
        assert scene() == roads, 'Roll back the first finger even if the road has moved'

        page.tap('#fit')
        page.touchscreen.tap(cx, cy)
        page.tap('#moveHere')
        pinch()
        # The new place may be out of sight. Looking for it is part of the move.
        assert page.is_visible('#cancelMove') and page.inner_text('#hint') == '옮길 곳을 누르세요.'
        page.tap('#fit')
        page.tap('#cancelMove')
        assert scene() == roads, 'Do not commit a move at the first finger'
        page.touchscreen.tap(cx, cy)
        page.tap('#moveHere')
        page.touchscreen.tap(cx, cy+72)
        tapped = scene()
        assert tapped != roads, 'Single tap to move still works'
        page.tap('#undo')
        page.tap('#fit')

        # A finger can start on a valid destination, slide, then lift on
        # controls or the palette. The initial press must not become a move.
        def move_here():
            page.tap('#pointer')
            page.touchscreen.tap(cx, cy)
            page.tap('#moveHere')

        for x, y, phase in ((cx, 760, 'End'), (cx, cy+72, 'Cancel')):
            move_here()
            fingers('Start', (cx, cy+44))
            fingers('Move', (cx, cy+72))
            page.wait_for_selector('#ghost .unit', state='attached')
            fingers('Move', (x, y))
            fingers(phase)
            assert not page.is_visible('#cancelMove')
            assert not page.locator('#ghost .unit').count()
            assert scene() == roads and page.is_enabled('#redo')

        # Retrying with a drag must have the same result as tapping the
        # destination, including a single undo step and a clean redo.
        move_here()
        fingers('Start', (cx+30, cy-44))
        fingers('Move', (cx, cy+72))
        fingers('End')
        assert scene() == tapped
        page.tap('#undo')
        assert scene() == roads
        page.tap('#redo')
        assert scene() == tapped
        page.tap('#undo')
        page.tap('#fit')

        # If the viewport changes underneath a held finger, discard both
        # its preview and the contact before trying another placement.
        move_here()
        fingers('Start', (cx, cy+44))
        fingers('Move', (cx+20, cy+76))
        page.wait_for_selector('#ghost .unit', state='attached')
        page.set_viewport_size(dict(width=350, height=800))
        page.wait_for_selector('#cancelMove', state='hidden')
        fingers('Move', (cx+50, cy+65))
        fingers('End')
        assert scene() == roads and page.is_enabled('#redo')
        page.set_viewport_size(dict(width=390, height=844))
        page.tap('#fit')
        page.fill('#query', '느티나무')
        page.tap('#tiles [data-code="landscape.zelkova"]')
        pinch(1.5, late=True, cancel=True)
        assert scene() == roads, 'No extra tree from a pinch during placement'
        page.touchscreen.tap(cx, cy-120)
        assert [o['code'] for o in scene()] == ['road.straight','landscape.zelkova']
        page.tap('#finishPick')
        assert page.get_attribute('#canvas','data-tool')=='pointer'
        still = scene()
        pinch(1.5)
        zoomed = camera()
        page.tap('#undo')
        assert scene()==roads and camera()==zoomed
        page.tap('#redo')
        assert scene()==still and camera()==zoomed
        page.tap('#blank')
        page.tap('#kitFilter')
        page.tap('#tiles [data-code="kit.bus"]')
        page.touchscreen.tap(cx,cy)
        page.tap('#finishPick')
        page.tap('#splitGround')
        page.fill('#query','나무')
        page.tap('#tiles [data-code="landscape.zelkova"]')
        page.touchscreen.tap(cx,cy+85)
        page.tap('#finishPick')
        planted = scene()
        assert len(planted)==5 and planted[-1]['code']=='landscape.zelkova'
        pinch()
        assert scene()==planted and 'R 회전' not in page.inner_text('#hint')
        assert not errors, errors
        print('PASS', source, '· pinch, pan, cancel, palette drop, drag retry, resize, placement and undo')
    finally:
        page.close()


def palms(browser, source):
    """A hand that touches the glass spoils nothing, two fingers that mean the view always have it."""
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, accept_downloads=True)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    cdp = page.context.new_cdp_session(page)
    down = {}

    # The clock of the browser is told, so that a busy computer cannot stretch a gesture.
    clock = [time.time()]

    def send(phase, points, ms):
        clock[0] += ms / 1000
        cdp.send('Input.dispatchTouchEvent', dict(type='touch' + phase, timestamp=clock[0],
                 touchPoints=[dict(id=i, x=x, y=y) for i, (x, y) in points.items()]))

    def press(i, at, ms=20):
        down[i] = at
        send('Start', down, ms)

    def move(at, ms=16):
        down.update(at)
        send('Move', down, ms)

    def lift(i, ms=16):
        # A touchEnd names the fingers that leave the glass.
        send('End', {i: down.pop(i)}, ms)

    def objects():
        page.tap('#save')
        with page.expect_download() as event:
            page.tap('#jsonOut')
        return [(o['code'], o['position'], o['rotation'], o['options']) for o in json.loads(event.value.path().read_text())['objects']]

    zoom = lambda: page.locator('#world').evaluate('node=>node.getScreenCTM().a')
    # Things, not drawings: the forecourt of a house is a drawing of its own, below the house.
    count = lambda: page.locator('#draw .unit:not(:has(use[href$="-ground"]))').count()

    def blank(card=None):
        clock[0] = max(clock[0] + .5, time.time())
        page.tap('#blank')
        page.tap('#fit')
        if card:
            page.evaluate('code=>pickAsset(code)', card)

    x0, y0 = 60, 330

    def stroke(to, second=None, at=None):
        """One finger draws to the right. `second` happens when it has come `at` px."""
        press(0, (x0, y0))
        for d in range(20, to + 1, 20):
            move({0: (x0 + d, y0)})
            if d == at and second(d) == 'over':
                return
        lift(0)
        for i in list(down):
            lift(i)
        page.wait_for_timeout(120)

    def brush(d):
        press(1, (330, 470))
        lift(1, 50)

    def rest(d):
        press(1, (330, 470))

    def two(d, grow=2, turn=0):
        """The second finger lands below the first one and both move the view."""
        a, b = (x0 + d, y0), (x0 + d - 60, y0 + 80)
        press(1, b)
        cx, cy, r, t = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, dist(a, b) / 2, atan2(a[1] - b[1], a[0] - b[0])
        for i in range(1, 13):
            k, w = r * (1 + (grow - 1) * i / 12), t + radians(turn) * i / 12
            move({0: (cx + cos(w) * k, cy + sin(w) * k), 1: (cx - cos(w) * k, cy - sin(w) * k)})
            page.wait_for_timeout(8)
        lift(0)
        lift(1)
        page.wait_for_timeout(400)
        return 'over'

    try:
        page.goto((ROOT / source).as_uri(), timeout=35000)
        road = 'road.straight'
        drawn = {}
        for to in (200, 240):
            blank(road)
            start = zoom()
            stroke(to)
            drawn[to] = objects()
            assert drawn[to]
        assert drawn[200] != drawn[240]
        for second, at in ((brush, 20), (brush, 40), (brush, 200), (rest, 60), (rest, 200)):
            blank(road)
            stroke(240, second, at)
            assert objects() == drawn[240] and zoom() == start, (second.__name__, at)
        # The palm slides along with the hand that draws.
        blank(road)
        press(0, (x0, y0))
        for d in range(20, 241, 20):
            move({0: (x0 + d, y0), **({1: (230 + (d - 100) * .7, 472)} if d > 100 else {})})
            if d == 100:
                press(1, (230, 470))
        lift(1)
        lift(0)
        page.wait_for_timeout(120)
        assert objects() == drawn[240] and zoom() == start
        # The hand lies on the palette and picks nothing there.
        blank(road)
        tile = page.locator('#tiles [data-code="sidewalk.paving"]').bounding_box()

        def card(d):
            press(1, (tile['x'] + 40, tile['y'] + 40))
            lift(1, 60)
        stroke(240, card, 200)
        assert objects() == drawn[240] and page.inner_text('#pickName').startswith('차도')

        # Two fingers that go apart or around each other have the view at once.
        # What was drawn until then stays, in one step.
        for grow, turn in ((2, 0), (.6, 0), (1, 100)):
            blank(road)
            stroke(300, lambda d: two(d, grow, turn), 200)
            assert abs(zoom() / start - grow) < .03, (grow, turn, zoom() / start)
            assert page.inner_text('#degrees') == ('135°' if turn else '45°')
            assert objects() == drawn[200], (grow, turn)
            assert page.is_visible('#finishPick')
            page.tap('#undo')
            assert count() == 0
            if turn:
                page.evaluate('()=>resetView.click()')
        # Right after the press the first finger has not begun anything.
        for grow, turn in ((2, 0), (1, 100)):
            blank(road)
            stroke(300, lambda d: two(d, grow, turn), 20)
            assert abs(zoom() / start - grow) < .03 and count() == 0
            assert page.inner_text('#degrees') == ('135°' if turn else '45°')
            assert '취소했어요' in page.inner_text('#hint')
            page.evaluate('()=>resetView.click()')
        # A tap with two fingers builds nothing.
        blank('building.villa')
        press(0, (180, 300))
        press(1, (240, 360))
        lift(1, 60)
        lift(0, 10)
        page.wait_for_timeout(120)
        assert count() == 0 and page.is_visible('#finishPick')

        # A house that is carried arrives, too.
        def carry(second=None):
            blank('building.villa')
            page.touchscreen.tap(195, 330)
            page.tap('#finishPick')
            b = page.locator('#draw .unit').last.bounding_box()
            x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] * .6
            clock[0] = max(clock[0] + .5, time.time())
            press(0, (x, y))
            for i in range(1, 13):
                move({0: (x + 8 * i, y + 4 * i)})
                if second and i == 8:
                    press(1, (330, 560))
                    if second == 'brush':
                        lift(1, 50)
            lift(0)
            for i in list(down):
                lift(i)
            page.wait_for_timeout(200)
            return objects()
        moved = carry()
        assert carry('brush') == moved and carry('rest') == moved

        # While a pen draws, the hand that holds it lies on the glass, often before the pen comes.
        def pen(kind, x, y, held=1):
            clock[0] += .016
            cdp.send('Input.dispatchMouseEvent', dict(type='mouse' + kind, x=x, y=y, button='left', buttons=held,
                                                      clickCount=1, pointerType='pen', timestamp=clock[0]))
        for hand in (0, 1, 2):
            blank(road)
            if hand:
                press(1, (330, 470))
            pen('Pressed', x0, y0)
            for d in range(20, 241, 20):
                pen('Moved', x0 + d, y0)
                if d == 100 and hand == 2:
                    press(2, (300, 500))
            pen('Released', x0 + 240, y0, 0)
            for i in list(down):
                lift(i)
            page.wait_for_timeout(120)
            assert objects() == drawn[240] and zoom() == start, hand
        assert not errors, errors
        print('PASS', source, '· palms, pens and pinches in the middle of a stroke')
    finally:
        page.close()


def nearby(browser, source):
    """Beside a grip a pull takes the grip, and a tap picks what lies there."""
    page = browser.new_page(viewport={'width': 320, 'height': 690}, has_touch=True, is_mobile=True, accept_downloads=True)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    cdp = page.context.new_cdp_session(page)

    def saved():
        page.tap('#save')
        with page.expect_download() as event:
            page.tap('#jsonOut')
        return json.loads(event.value.path().read_text())

    def screen(x, y, z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
            const q=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM())
            return [q.x,q.y]}""", [x, y, z])

    def grips():
        return page.locator('#highlight [data-grip]').evaluate_all("""list=>list.map(n=>{
            const b=n.querySelector('circle').getBoundingClientRect()
            return [b.x+b.width/2,b.y+b.height/2]})""")

    def pull(at, dx, dy):
        send = lambda phase, *points: cdp.send('Input.dispatchTouchEvent', dict(type='touch' + phase, touchPoints=list(points)))
        send('Start', dict(x=at[0], y=at[1]))
        for i in range(1, 9):
            send('Move', dict(x=at[0] + dx * i / 8, y=at[1] + dy * i / 8))
        send('End')
        page.wait_for_timeout(200)

    try:
        page.goto((ROOT / source).as_uri(), timeout=35000)
        # The corner of the junction in the example lies between its grips.
        before = saved()['objects']
        page.touchscreen.tap(*screen(0, 0))
        corner = screen(5600, 5600, 150)
        assert 10 < min(dist(corner, g) for g in grips()) <= 20
        page.touchscreen.tap(*corner)
        assert page.is_visible('#junctionTools [data-lower=corner]')
        page.touchscreen.tap(*screen(0, 0))
        pull(corner, 34, -20)
        assert saved()['objects'] != before and page.locator('#undo').is_enabled()

        # The same at the side of a lot.
        page.tap('#blank')
        page.tap('#tiles [data-brush=site]')
        pull((90, 330), 130, 20)
        page.tap('#finishPick')
        page.tap('#fit')
        scene = saved()
        lot = scene['objects'][0]
        assert lot['options']['site']
        left, top, right, bottom = page.locator('#draw .unit').evaluate_all("""list=>{
            const b=list.map(n=>n.getBoundingClientRect())
            return [Math.min(...b.map(r=>r.left)),Math.min(...b.map(r=>r.top)),Math.max(...b.map(r=>r.right)),Math.max(...b.map(r=>r.bottom))]}""")
        page.touchscreen.tap((left + right) / 2, (top + bottom) / 2)
        sides = [g for g in grips() if min(g[0] - left, right - g[0]) < (right - left) * .4]
        assert sides
        x, y = sides[0]
        cx, cy = (left + right) / 2 - x, (top + bottom) / 2 - y
        k = 17 / dist((0, 0), (cx, cy))
        spot = (x + cx * k, y + cy * k)
        kept = saved()['objects']
        page.touchscreen.tap(*spot)
        assert saved()['objects'] == kept
        page.touchscreen.tap((left + right) / 2, (top + bottom) / 2) if not grips() else None
        pull(spot, -cx * .4, -cy * .4)
        assert saved()['objects'] != kept
        assert not errors, errors
        print('PASS', source, '· taps and pulls beside a grip')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(b, entry)
        palms(b, 'index.html')
        nearby(b, 'index.html')
        b.close()
