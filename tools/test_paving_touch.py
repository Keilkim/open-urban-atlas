"""Use Chrome touch events for both paving modes and the grouped drag handles."""
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True,
                            has_touch=True, offline=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    cdp = page.context.new_cdp_session(page)

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def drag(*points):
        for index, (x, y) in enumerate(points):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if index else 'touchStart',
                                                  'touchPoints': [dict(x=x, y=y, id=1)]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    def verify_controls(selector):
        failed = page.locator(selector).evaluate_all("""list=>list.filter(n=>{
          const r=n.getBoundingClientRect()
          if(!r.width||!r.height)return false
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
          const min=innerWidth<=720&&n.matches('button')?36:24
          return !n.contains(hit)||r.width<min||r.height<min||r.left<0||r.right>innerWidth
        }).map(n=>n.id||n.dataset.grip)""")
        assert not failed, (width, failed)

    try:
        page.goto((ROOT / 'index.html').as_uri())
        page.tap('#blank')
        page.tap('[data-brush="sidewalk.paving"]')
        verify_controls('#pickTools button')
        page.tap('#paveLine')
        assert page.get_attribute('#paveLine', 'aria-pressed') == 'true'
        drag(point(-3000, -3000), point(3000, -3000), point(3000, 3000))
        assert page.locator('#draw .unit').count() == 5
        page.tap('#undo')
        if not page.is_visible('#paveArea'):
            page.tap('[data-brush="sidewalk.paving"]')
        page.tap('#paveArea')
        drag(point(-4500, -4500), point(4500, 4500))
        assert page.locator('#draw .unit').count() == 9
        page.tap('#pointer')
        center = point(0, 0, 150)
        page.touchscreen.tap(*center)
        assert page.inner_text('#splitGround') == '묶음 풀기'
        verify_controls('#objectTools button,#highlight [data-grip]')
        units = page.locator('#draw .unit')
        coords = 'nodes=>nodes.map(n=>n.getBoundingClientRect().x)'
        old = units.evaluate_all(coords)
        x, y = center
        drag(center, (x+16, y+10), (x+30, y+20))
        new = units.evaluate_all(coords)
        assert len(new) == len(old) and all(26 <= b-a <= 34 for a, b in zip(old, new)), (width, old, new)
        verify_controls('#objectTools button,#highlight [data-grip]')
        if width == 745:
            # The open light lies over half of the paving. The grips step aside, each to a place of its own.
            # They do so with the next frame, sooner than a finger can follow.
            settle = lambda: page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            page.tap('#environment')
            settle()
            verify_controls('#objectTools button,#highlight [data-grip]')
            page.tap('#closeLight')
            settle()
        grip = page.locator('[data-grip="walkWidthMm"][data-side="1"]').bounding_box()
        x, y = grip['x']+grip['width']/2, grip['y']+grip['height']/2
        drag((x, y), (x+8, y-5), (x+14, y-8))
        assert page.inner_text('#groundMode') != '폭 3 m'
        page.tap('#splitGround')
        assert not page.is_visible('#splitGround')
        if width == 390:
            # At 64% the road's width grip covers the middle of the neighboring sidewalk.
            page.tap('#blank')
            page.tap('#tiles [data-code="sidewalk.paving"]')
            page.tap('#decrease')
            page.tap('#decrease')
            drag(point(-3000, 0), point(0, 0), point(3000, 0))
            page.tap('[data-next="road"]')
            drag(point(-5250, -5100), point(0, -5100), point(4850, -5100))
            page.tap('#finishPick')
            center = point(0, 0, 150)
            assert page.evaluate("""([x,y])=>document.elementFromPoint(x,y)
                ?.closest('[data-grip]')?.dataset.grip""", center) == 'roadWidthMm'
            page.touchscreen.tap(*center)
            assert page.is_visible('[data-next="lower"]')
            page.tap('#pointer')
            page.touchscreen.tap(*point(-1650, -5100))
            assert page.is_visible('[data-grip="roadWidthMm"]')
            old = page.inner_text('#groundMode')
            drag(center, point(0, 900, 150), point(0, 1600, 150))
            assert page.is_visible('[data-grip="roadWidthMm"]')
            assert page.inner_text('#groundMode') != old
        assert not errors, errors
        print('PASS', width, height, 'paving modes, grouped drag, width handle and ungroup')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            for size in [(320, 568), (390, 844), (430, 913), (745, 650)]:
                check(browser, *size)
        finally:
            browser.close()
