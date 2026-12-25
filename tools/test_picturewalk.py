"""Build a street using only pictures and pointer gestures on desktop and phone."""
import json
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SHELVES = ('all', 'road', 'building', 'landmark', 'nature', 'transit', 'people', 'stuff', 'kits')


def check(browser, source, phone):
    size = dict(width=390, height=844) if phone else dict(width=1366, height=850)
    page = browser.new_page(viewport=size, is_mobile=phone, has_touch=phone,
                            locale='ko-KR', accept_downloads=True)
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if phone else page.click
    place = page.touchscreen.tap if phone else page.mouse.click
    canvas = page.locator('#canvas')
    cards = page.locator('#tiles [data-code]')
    touch = page.context.new_cdp_session(page) if phone else None
    if phone and sys.platform == 'darwin':
        # A Retina headless Chrome window can clip scroll gestures in the
        # bottom half. Enlarge just the host window, keeping the phone viewport.
        host = touch.send('Browser.getWindowForTarget')
        touch.send('Browser.setWindowBounds', dict(windowId=host['windowId'],
                                                  bounds=dict(width=780, height=1688)))

    def shelf(key):
        target = f'#categories [data-shelf="{key}"]'
        # A click/tap can scroll a long row into view. Its centre must be
        # reachable and a single action must always leave placement mode.
        press(target)
        expect(page.locator(target)).to_be_in_viewport(ratio=.85)
        expect(page.locator(target)).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#categories [aria-pressed="true"]')).to_have_count(1)
        expect(canvas).to_have_attribute('data-tool', 'pointer')
        expect(page.locator('#tiles .active')).to_have_count(0)
        expect(page.locator('#filters')).to_be_hidden()
        assert cards.count(), key
        return set(cards.evaluate_all('nodes=>nodes.map(n=>n.dataset.code)'))

    def card(code):
        target = f'#tiles [data-code="{code}"]'
        press(target)
        expect(page.locator(target)).to_have_attribute('aria-pressed', 'true')
        expect(canvas).to_have_attribute('data-tool', 'place')

    def point(x, y):
        return page.locator('#world').evaluate("""(world,[x,y])=>{
          const p=new DOMPoint((x-y)*Math.sqrt(3)/2,(x+y)/2).matrixTransform(world.getScreenCTM())
          if(!document.elementFromPoint(p.x,p.y)?.closest('#canvas'))throw Error('Canvas obscured')
          return [p.x,p.y]
        }""", [x, y])

    def drag(first, last):
        if not phone:
            page.mouse.move(*first)
            page.mouse.down()
            page.mouse.move(*last, steps=10)
            page.mouse.up()
            return
        for i in range(11):
            x, y = [a + (b-a)*i/10 for a,b in zip(first,last)]
            touch.send('Input.dispatchTouchEvent', dict(type='touchMove' if i else 'touchStart',
                                                        touchPoints=[dict(x=x,y=y,id=1)]))
        touch.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))

    def objects():
        press('#save')
        with page.expect_download() as download:
            press('#jsonOut')
        return json.loads(download.value.path().read_bytes())['objects']

    try:
        page.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=45000)
        press('#blank')
        assert page.evaluate('[innerWidth, innerHeight]') == [size['width'], size['height']]
        expect(page.locator('#categoryButton')).to_have_count(0)
        expect(page.locator('#categories [data-shelf] svg')).to_have_count(len(SHELVES))
        for key in SHELVES:
            expect(page.locator(f'#categories [data-shelf="{key}"]')).to_be_in_viewport(ratio=.85)
        expect(page.locator('#categories [data-shelf="all"]')).to_have_attribute('aria-pressed', 'true')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.evaluate("""() => {
            window.focusedSearch = false
            document.addEventListener('focusin', e => {
                if(e.target.id==='query')window.focusedSearch=true
            })
        }""")
        roads = shelf('road')
        assert {'road.straight','sidewalk.paving','curb.ramp','crossing.assembly'} <= roads
        assert not {'people.walking','road.curve','crossing.zebra','sidewalk.corner_cut','sidewalk.driveway'} & roads
        assert {c for c in roads if c.startswith('curb.')} == {'curb.ramp'}
        site = '#tiles [data-brush="site"]'
        press(site)
        expect(canvas).to_have_attribute('data-tool','place')
        press(site)
        expect(canvas).to_have_attribute('data-tool','pointer')
        card('road.straight')
        drag(point(-5000, 0), point(5000, 0))
        # The road brush stays in hand until 완료, which hands over the street just drawn.
        press('#finishPick')
        press('#addDetail')
        details = set(cards.evaluate_all('nodes=>nodes.map(n=>n.dataset.code)'))
        assert {'crossing.zebra','traffic_control.marking.arrow','road.lane.bus'} <= details
        assert not {'sidewalk.border','sidewalk.tactile.line','curb.straight.high'} & details
        press('#endDetails')
        expect(page.locator('#tiles [data-code="crossing.zebra"]')).to_have_count(0)

        assert 'landscape.sapling' in shelf('nature')
        card('landscape.sapling')
        for menu in ('#more','#chooseView'):
            press(menu)
            expect(page.locator(menu)).to_have_attribute('aria-expanded', 'true')
            # In portrait the open menu covers the canvas centre. Tap the
            # exposed left side. point() still verifies a real canvas hit.
            place(*point(-500, 12400) if phone else point(0, 0))
            expect(page.locator(menu)).to_have_attribute('aria-expanded', 'false')
            expect(canvas).to_have_attribute('data-tool', 'place')
        # The light is no menu. It stays open beside the drawing, and the press plants the tree.
        if phone:
            press('#environment')
        place(*point(-1300, 5400))
        expect(page.locator('#lightPanel')).to_be_visible()
        if phone:
            press('#closeLight')
        assert 'people.walking' in shelf('people')
        card('people.walking')
        place(*point(2200, 5400))
        assert len(shelf('kits')) == 18
        if phone:
            row = page.locator('#tiles').bounding_box()
            y = row['y'] + row['height'] / 2
            drag([size['width']-50, y], [50, y])
            page.wait_for_function("document.querySelector('#tiles').scrollLeft > 90")
            expect(canvas).to_have_attribute('data-tool', 'pointer')
        actual = objects()
        assert [o['code'] for o in actual] == ['road.straight','landscape.sapling','people.walking']
        assert actual[1]['position'] != actual[2]['position']
        assert 'building.house' in shelf('building')
        assert len(shelf('landmark')) == 9
        assert 'vehicle.bus' in shelf('transit')
        assert 'street_furniture.bench' in shelf('stuff')
        basic = shelf('all')
        assert {'building.commercial','sidewalk.paving','road.straight'} <= basic
        assert {'traffic_control.signal.head','road.curve','sidewalk.tactile.dot'}.isdisjoint(basic)
        if phone:
            shelf('kits')
            assert page.locator('#tiles').evaluate('list=>list.scrollLeft') > 90
        assert objects() == actual, 'Browsing categories changed the scene'
        press('#undo')
        assert objects() == actual[:2], 'Only the person should disappear'
        press('#redo')
        assert objects() == actual
        if not phone:
            press('#blank')
            shelf('road')
            box = page.locator('#tiles [data-code="road.straight"]').bounding_box()
            drag([box['x']+box['width']/2, box['y']+box['height']/2], point(3200,0))
            assert objects()[0]['code'] == 'road.straight'
        assert not page.evaluate('window.focusedSearch'), 'Browsing opened the keyboard'
        assert not errors, errors
        print('PASS', source, size['width'], '· nine categories, road drag and details, sapling, walker, sets and undo without typing')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            for phone in (False, True):
                check(chrome, entry, phone)
        chrome.close()
