"""Replay phone gestures with actual touch contacts in Chrome, including late pinches."""
import json
from pathlib import Path
import sys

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
        old, ox, oy = camera()
        if late:
            fingers('Start', (cx-60, cy-34))
            fingers('Move', (cx-40, cy-20))
            page.wait_for_timeout(50)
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
        assert not page.is_visible('#cancelMove')
        assert scene() == roads, 'Do not commit a move at the first finger'
        page.tap('#fit')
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
        page.tap('#startKits')
        page.tap('#tiles [data-code="kit.bus"]')
        page.touchscreen.tap(cx,cy)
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


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(b, entry)
        b.close()
