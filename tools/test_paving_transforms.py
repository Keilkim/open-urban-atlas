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

    def drag(start, *path):
        mouse.move(*point(*start))
        mouse.down()
        for target in path:
            mouse.move(*point(*target), steps=8)
        mouse.up()

    def area(start, end):
        # The rectangle reaches from the pressed corner to the hand.
        click('#paveArea')
        drag(start, end)

    def pick(code):
        if code == CROSSING:
            click('#categories [data-shelf="road"]')
        click(f'#tiles [data-code="{code}"]')

    def grip(key, x, y):
        box = page.locator(f'#highlight [data-grip="{key}"][data-side="1"]').bounding_box()
        a, b = box['x'] + box['width']/2, box['y'] + box['height']/2
        dx, dy = [v-u for v, u in zip(point(x, y), point(0, 0))]
        mouse.move(a, b)
        mouse.down()
        mouse.move(a+dx, b+dy, steps=8)
        mouse.up()

    def staggered():
        click('#blank')
        click('#tiles [data-code="sidewalk.paving"]')
        click('#paveLine')
        drag((-3000, 0), (0, 0))
        pick(WALK)
        drag((-3000, 3000), (6000, 3000))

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

        # A rectangle that is pushed onto the street stays right beside it and
        # goes along with the hand.
        click('#blank')
        pick(ROAD)
        drag((-12000, 0), (12000, 0))
        roadway = objects()
        pick(WALK)
        area((-7500, 3600), (7500, 9600))
        paved = objects()
        group(paved[1:], 10)
        click('#pointer')
        mouse.click(*point(0, 5100, 150))
        drag((0, 5100, 150), (3000, 8100, 150), (3000, 0, 150))
        beside = objects()
        assert beside[0] == roadway[0] and len(beside) == len(paved)
        for old, new in zip(paved[1:], beside[1:]):
            x, y, z = old['position']
            assert new == {**old, 'position': [x+3000, y, z]}, new
        click('#undo')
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
        area((-7500, -1500), (7500, 4500))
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
        area((-7500, 3600), (19500, 9600))
        before = objects()
        group(before[1:], 18)
        click('#pointer')
        mouse.click(*point(0, 0))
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

        # The first row only touches half the next group. Its far end
        # touches a third row carrying a bench. Move all three in one edit.
        staggered()
        pick(WALK)
        drag((3000, 6000), (6000, 6000))
        page.fill('#query', '벤치')
        pick('street_furniture.bench')
        mouse.click(*point(6000, 6000, 150))
        start = objects()
        assert len(start) == 9 and start[-1]['position'] == [6000, 6000, 150]
        click('#pointer')
        mouse.click(*point(-3000, 0, 150))
        grip('walkWidthMm', 0, 1500)
        wide = objects()
        assert all(o['options']['walkWidthMm'] == 4500 for o in wide[:2])
        for old, new in zip(start[2:], wide[2:]):
            x, y, z = old['position']
            assert new == {**old, 'position': [x, y+1500, z]}
        mouse.click(*point(0, 4500, 150))
        grip('repeat', 3000, 0)
        longer = objects()
        assert longer[:-1] == wide and longer[-1]['position'] == [9000, 4500, 0]
        grip('repeat', -3000, 0)
        assert objects() == wide
        # Pushed a little onto the next strip it stays, pushed on it goes past it.
        drag((0, 4500, 150), (0, 3400, 150))
        assert objects() == wide
        drag((0, 4500, 150), (0, 500, 150))
        past = objects()
        assert [o['position'][1] for o in past[2:6]] == [-3000]*4, past[2:6]
        assert past[:2] == wide[:2] and past[6:] == wide[6:]
        click('#undo')
        assert objects() == wide
        click('#undo')
        assert objects() == longer
        click('#redo')
        assert objects() == wide

        # A narrowing would pull the far end into an isolated square.
        staggered()
        pick(WALK)
        mouse.click(*point(6000, 0))
        crowded = objects()
        click('#pointer')
        mouse.click(*point(-3000, 0, 150))
        grip('walkWidthMm', 0, -1000)
        assert page.is_visible('#obstacle') and objects() == crowded

        # A widening must not push either group onto the other street.
        staggered()
        for y in (-5100, 8100):
            pick(ROAD)
            drag((-9000, y), (11000, y))
        blocked = objects()
        assert len(blocked) == 8
        click('#pointer')
        mouse.click(*point(-3000, 0, 150))
        grip('walkWidthMm', 0, 1500)
        assert page.is_visible('#obstacle') and objects() == blocked

        # Both site strips follow the far edge. A copy dropped on a walk goes
        # to the nearest free ground, on open ground it lands under the hand.
        staggered()
        click('#tiles [data-brush="site"]')
        drag((1500, 4500), (7500, 10500))
        click('#pointer')
        mouse.click(*point(-3000, 0, 150))
        grip('walkWidthMm', 0, 1500)
        estate = objects()
        assert [o['position'][1] for o in estate if o['options'].get('site')] == [7500, 10500]
        mouse.click(*point(0, 4500, 150))
        if not page.is_visible('#copy'):
            click('#toggleProperties')
        click('#copy')
        mouse.click(*point(0, 1500))
        aside = objects()
        assert aside[:-4] == estate and group(aside[-4:], 4) != group(estate[2:6], 4)
        assert {o['position'][1] for o in aside[-4:]} == {-3000}, aside[-4:]
        click('#undo')
        assert objects() == estate
        click('#pointer')
        mouse.click(*point(0, 4500, 150))
        click('#copy')
        mouse.click(*point(0, -7500))
        copied = objects()
        assert copied[:-4] == estate and group(copied[-4:], 4) != group(estate[2:6], 4)
        click('#undo')
        assert objects() == estate
        assert not errors, errors
        print('PASS · group pushed onto a street, duplicate crossing, copy, delete, connected road, undo and redo')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            check(browser)
        finally:
            browser.close()
