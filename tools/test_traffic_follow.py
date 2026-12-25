"""Exercise traffic on both sides of a road with real offline Chrome input."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    hosted = source.startswith(('http://', 'https://'))
    page = browser.new_page(viewport=dict(width=1366, height=880), offline=not hosted, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    mouse, click, press = page.mouse, page.click, page.keyboard.press

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const p = new DOMPoint((x-y)*.8660254, (x+y)/2-z).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def choose(term, code):
        page.fill('#query', term)
        click(f'#tiles [data-code="{code}"]')

    def drag(start, end):
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=13)
        mouse.up()

    def save():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def check_pose(objects, expected):
        actual = [(o['code'], *o['position'], o['rotation']) for o in objects]
        assert actual == expected, (source, actual, expected)

    try:
        page.goto(source if hosted else (ROOT / source).as_uri(), timeout=30000)
        click('#blank')
        choose('연속 차도', 'road.straight')
        drag((0, -16500), (0, 16500))
        choose('승용차', 'vehicle.car')
        mouse.click(*point(1700, 0))
        choose('자전거', 'road.lane.bike')
        mouse.click(*point(-2200, 0))
        click('#pointer')
        start = save()['objects']
        check_pose(start, [('road.straight', 0, 0, 0, 90),
                           ('vehicle.car', 1700, 0, 0, 270),
                           ('road.lane.bike', -2200, 0, 0, 90)])

        # Grab clear asphalt, away from the car, the bike lane and the handles.
        # A street moves only once it is selected.
        mouse.click(*point(0, -8000))
        drag((0, -8000), (10400, -8000))
        moved = save()['objects']
        check_pose(moved, [('road.straight', 10400, 0, 0, 90),
                           ('vehicle.car', 12100, 0, 0, 270),
                           ('road.lane.bike', 8200, 0, 0, 90)])
        press('Control+z')
        assert save()['objects'] == start
        press('Control+y')
        assert save()['objects'] == moved

        mouse.click(*point(10400, -8000))
        click('#turnObject')
        press('Escape')
        rotated = save()['objects']
        check_pose(rotated, [('road.straight', 10400, 0, 0, 180),
                             ('vehicle.car', 10400, 1700, 0, 0),
                             ('road.lane.bike', 10400, -2200, 0, 180)])
        # A vehicle can still be repositioned by itself along its lane.
        drag((10400, 1700, 800), (5100, 1700, 800))
        doc = save()
        street, car, path = doc['objects']
        assert street == rotated[0] and path == rotated[2]
        assert car['instanceId'] == rotated[1]['instanceId']
        assert car['position'] == [5100, 1700, 0] and car['rotation'] == 0, car

        click('#blank')
        page.set_input_files('#sceneFile', dict(name='traffic.json', mimeType='application/json',
                                                buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw .unit', state='attached')
        assert save()['objects'] == doc['objects']
        # The stripe must still be visible above asphalt, and the road must
        # still carry both items after a reload and an independent vehicle edit.
        hit = page.evaluate("""([x,y])=>document.elementFromPoint(x,y)?.closest('#draw .unit')?.dataset.id""",
                            point(*path['position']))
        assert hit == path['instanceId'], hit
        mouse.click(*point(-3700, 1500))
        drag((-3700, 1500), (-3700, 4500))
        after = save()['objects']
        check_pose(after, [('road.straight', 10400, 3000, 0, 180),
                                       ('vehicle.car', 5100, 4700, 0, 0),
                                       ('road.lane.bike', 10400, 800, 0, 180)])
        click('#pointer')
        mouse.click(*point(-3700, 4500))
        press('Delete')
        assert save()['objects'] == []
        press('Control+z')
        assert save()['objects'] == after
        assert not errors, errors
        print('PASS', source, 'traffic follows road drag, undo, redo, rotation, independent edit and reload')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            for source in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(browser, source)
        finally:
            browser.close()
