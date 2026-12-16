"""Build, collide, resize and separate real assemblies using Chrome input."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport={'width': 1480, 'height': 960}, offline=True, accept_downloads=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    click, mouse, key = p.click, p.mouse, p.keyboard.press

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(w,[x,y,z])=>{
          const q=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(w.getScreenCTM())
          return [Math.round(q.x),Math.round(q.y)]
        }""", [x, y, z])

    def tap(*xyz):
        mouse.click(*point(*xyz))

    def drag(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=12)
        mouse.up()

    def stretch(dx, dy):
        bounds = p.locator('#highlight [data-grip="repeat"][data-side="1"]').bounding_box()
        a, b = point(0, 0), point(dx, dy)
        x = bounds['x'] + bounds['width']/2
        y = bounds['y'] + bounds['height']/2
        drag((x, y), (x + b[0] - a[0], y + b[1] - a[1]))

    def blank():
        click('#blank')
        if p.get_attribute('#snap', 'aria-pressed') == 'true':
            click('#snap')

    def choose(code):
        p.fill('#query', p.evaluate('code=>ATLAS.items[code].nameKo', code))
        click(f'#tiles [data-code="{code}"]')

    def place(code, x, y):
        choose(code)
        tap(x, y)

    def save():
        click('#save')
        with p.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def rejected(scene):
        assert p.is_visible('#obstacle'), p.inner_text('#hint')
        assert save()['objects'] == scene['objects']

    def roundtrip(before, after):
        key('Control+z')
        assert save()['objects'] == before['objects']
        key('Control+y')
        assert save()['objects'] == after['objects']
        click('#blank')
        p.set_input_files('#sceneFile', dict(name='mixed.json', mimeType='application/json',
                                             buffer=json.dumps(after).encode()))
        p.locator('#hint').filter(has_text='작업본을 열었습니다').wait_for(state='attached')
        assert save()['objects'] == after['objects']

    try:
        p.goto((ROOT / source).as_uri(), timeout=40000)
        blank()
        click('#startRoad')
        drag(point(-13000, 0), point(13000, 0))
        place('vehicle.car', 0, 1600)
        car = save()
        assert len(car['objects']) == 2
        place('vehicle.taxi', 1200, 1650)
        rejected(car)
        tap(6600, 1600)
        taxis = save()
        assert len(taxis['objects']) == 3
        choose('road.lane.bike')
        drag(point(-9000, 1200), point(9000, 1200))
        rejected(taxis)
        drag(point(-9000, -1750), point(9000, -1750))
        place('vehicle.bicycle', -4300, -1750)
        traffic = save()
        assert len(traffic['objects']) == 9
        assert traffic['objects'][-1]['code'] == 'vehicle.bicycle'
        click('#pointer')
        tap(-12000, 0)
        click('#groundMode')
        p.select_option('#roadWidth', '3000')
        rejected(traffic)
        p.select_option('#roadWidth', '9600')
        wide = save()
        assert wide['objects'][0]['options']['roadWidthMm'] == 9600
        click('#pointer')
        tap(-12000, 0)
        click('#turnObject')
        turned = save()
        assert len(turned['objects']) == 9
        assert all(o['rotation'] % 180 == 90 for o in turned['objects'])
        roundtrip(wide, turned)

        # A rejected row must leave no fragments on either side of a kit.
        blank()
        place('kit.tree', 0, 0)
        tree = save()
        choose('street_furniture.fence')
        drag(point(-7000, 0), point(7100, 0))
        rejected(tree)
        drag(point(-7000, 2450), point(7100, 2450))
        fenced = save()
        assert len(fenced['objects']) == 6
        click('#pointer')
        tap(-1100, 0, 1200)
        click('#splitGround')
        split = save()
        assert len(split['objects']) == 10
        roundtrip(fenced, split)

        # The shade mast is offset from its canopy. Extending toward it is
        # blocked, but rotating the same strip leaves room for a second cell.
        blank()
        place('kit.shade', 0, 0)
        shade = save()
        place('street_furniture.bench', -750, -350)
        rejected(shade)
        place('landscape.green_strip', -8000, 0)
        strip = save()
        click('#pointer')
        tap(-8000, 0, 150)
        stretch(6000, 0)
        rejected(strip)
        stretch(-6000, 0)
        assert '최소' in p.inner_text('#hint') and not p.is_visible('#obstacle')
        assert save()['objects'] == strip['objects']
        click('#turnObject')
        rotated = save()
        stretch(0, 6000)
        longer = save()
        assert longer['objects'][1]['options']['repeat'] == 2
        roundtrip(rotated, longer)

        blank()
        place('kit.metro', 0, 0)
        metro = save()
        place('transit.subway_vent', -5800, 300)
        rejected(metro)
        tap(-5700, 7000)
        assert len(save()['objects']) == 2
        blank()
        place('transit.bus_stop.assembly', 0, 0)
        stop = save()
        place('transit.bus_stop.assembly', 1100, 100)
        rejected(stop)
        place('street_furniture.bench', 0, 0)
        seated = save()
        assert [o['code'] for o in seated['objects']] == ['transit.bus_stop.assembly', 'street_furniture.bench']
        roundtrip(stop, seated)
        assert not errors, errors
        print('PASS', source, 'traffic, rotation, split, stretch, station and shelter collisions, undo, reload')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as browser:
            for src in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(browser, src)
