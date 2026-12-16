"""Exercise whole-stroke paving transforms via real pointer gestures in Chrome."""
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ROAD, WALK, CROSSING = 'road.straight', 'sidewalk.paving', 'crossing.assembly'


def check(browser):
    page = browser.new_page(viewport=dict(width=1550, height=1020), offline=True, accept_downloads=True)
    page.set_default_timeout(6000)
    mouse, click = page.mouse, page.click
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const p = new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def drag(start, *path, blocked=False):
        mouse.move(*point(*start))
        mouse.down()
        for target in path:
            mouse.move(*point(*target), steps=8)
        if blocked:
            page.wait_for_selector('#obstacle')
        mouse.up()

    def pick(code):
        if code == CROSSING:
            click('#categories [data-shelf="road"]')
        click(f'#tiles [data-code="{code}"]')

    def objects():
        click('#save')
        with page.expect_download() as output:
            click('#jsonOut')
        return json.loads(output.value.path().read_bytes())['objects']

    def group(tiles, count):
        assert len(tiles) == count and all(o['code'] == WALK for o in tiles)
        ids = {o['options']['pavingGroup'] for o in tiles}
        assert len(ids) == 1
        return ids.pop()

    try:
        page.goto((ROOT / 'index.html').as_uri(), timeout=30000)

        # A legal intermediate preview cannot become the drop destination.
        click('#blank')
        pick(ROAD)
        drag((-12000, 0), (12000, 0))
        roadway = objects()
        pick(WALK)
        drag((-6000, 5100), (6000, 8100))
        paved = objects()
        group(paved[1:], 10)
        click('#pointer')
        drag((0, 5100, 150), (3000, 8100, 150), (3000, 0, 150), blocked=True)
        assert objects() == paved
        click('#undo')
        assert objects() == roadway
        click('#redo')
        assert objects() == paved

        # A repeated click on the same road must not stack two crossings.
        pick(CROSSING)
        mouse.click(*point(0, 0))
        mouse.click(*point(0, 0))
        crossed = objects()
        assert crossed[:-1] == paved and crossed[-1]['code'] == CROSSING

        # Copy the complete rectangle from an interior tile. The original
        # and the new stroke must have independent identities and undo steps.
        click('#blank')
        pick(WALK)
        drag((-6000, 0), (6000, 3000))
        original = objects()
        source_id = group(original, 10)
        click('#pointer')
        mouse.click(*point(0, 0, 150))
        if not page.is_visible('#copy'):
            click('#toggleProperties')
        click('#copy')
        mouse.click(*point(9000, 9000))
        both = objects()
        assert both[:10] == original and group(both[10:], 10) != source_id
        assert len({o['instanceId'] for o in both}) == 20
        assert {tuple(o['position']) for o in both[10:]} == {
            (o['position'][0]+9000, o['position'][1]+9000, 0) for o in original
        }
        page.keyboard.press('Delete')
        assert objects() == original
        click('#undo')
        assert objects() == both

        # The final two paving columns extend beyond the road's endpoint.
        click('#blank')
        pick(ROAD)
        drag((-6000, 0), (6000, 0))
        pick(WALK)
        drag((-6000, 5100), (18000, 8100))
        before = objects()
        group(before[1:], 18)
        click('#pointer')
        drag((0, 0), (0, -3000))
        after = objects()
        assert len(before) == len(after)
        for old, new in zip(before, after):
            x, y, z = old['position']
            assert new == {**old, 'position': [x, y-3000, z]}
        click('#undo')
        assert objects() == before
        click('#redo')
        assert objects() == after
        assert not errors, errors
        print('PASS · blocked group drop, duplicate crossing, copy, delete, connected road, undo and redo')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            check(browser)
        finally:
            browser.close()
