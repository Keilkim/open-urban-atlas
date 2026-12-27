"""Test intersection geometry, surface placement and scene round trips in Chrome.

    python3 tools/test_ground.py             # index.html
    python3 tools/test_ground.py --portable  # Open-Urban-Atlas.html
    python3 tools/test_ground.py --both

Uses Python Playwright. The browser context owns all temporary downloads.
"""
import argparse
import json
import struct
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
JUNCTION = '#draw .unit[data-id="i-1"]'
OPTIONS = {
    'roadWidth': ('roadWidthMm', [6000, 7200, 8400, 9600, 13200, 19200]),
    'cornerStyle': ('cornerStyle', ['round', 'bevel', 'square']),
    'cornerRadius': ('cornerRadiusMm', ['auto', 1200, 1800, 2400, 4000, 6000]),
    'crossingMode': ('crossingMode', ['standard', 'diagonal', 'scramble']),
    'walkHeight': ('walkHeightMm', [0, 100, 150, 200]),
}


def junction_options(data):
    root = next(item for item in data['objects'] if item['instanceId'] == 'i-1')
    assert root['code'] == 'road.intersection.four_way'
    return root['options']


def run(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    click = page.click

    def download(kind):
        click('#save')
        with page.expect_download() as event:
            click('#' + kind + 'Out')
        return event.value.path().read_bytes()

    def scene():
        return json.loads(download('json'))

    def world_click(x, y, z=0):
        # Use the actual world transform so zoom, camera fitting and toolbar size
        # cannot shift a click onto the wrong surface. These clicks use view 45°.
        assert page.inner_text('#degrees') == '45°'
        screen = page.locator('#world').evaluate("""(world, [x, y, z]) => {
            const point = new DOMPoint((x-y)*Math.sqrt(3)/2, (x+y)/2-z)
                .matrixTransform(world.getScreenCTM());
            const target = document.elementFromPoint(point.x, point.y);
            if (!target?.closest('#canvas')) throw Error('Point outside canvas: ' + [x, y, z]);
            return [point.x, point.y];
        }""", [x, y, z])
        page.mouse.click(*screen)

    def select_junction():
        click('#pointer')
        world_click(0, 0)
        if not page.is_visible('#inspector'):
            click('#toggleProperties')
        page.wait_for_selector('#inspector #roadWidth')

    def choose(control, value):
        selector = '#inspector select#' + control
        page.select_option(selector, value=str(value))
        assert page.input_value(selector) == str(value), (control, value)

    def assert_options(expected):
        options = junction_options(scene())
        for key, value in expected.items():
            assert options.get(key) == value, (entry, key, value, options)

    def place_person(previous, x, y, height):
        known = {obj['instanceId'] for obj in previous['objects']}
        page.evaluate("window.pickAsset('people.walking')")
        world_click(x, y, height)
        click('#pointer')
        result = scene()
        added = [obj for obj in result['objects'] if obj['instanceId'] not in known]
        assert len(added) == 1 and added[0]['code'] == 'people.walking', added
        assert added[0]['position'] == [x, y, height], (entry, added[0])
        return result

    def assert_exports():
        svg = download('svg')
        assert b'NaN' not in svg and b'undefined' not in svg
        root = ElementTree.fromstring(svg)
        assert root.tag == '{http://www.w3.org/2000/svg}svg'
        targets = {el.get('id') for el in root.iter() if el.get('id')}
        uses = list(root.iter('{http://www.w3.org/2000/svg}use'))
        assert uses, 'No scene objects in exported SVG'
        for node in uses:
            link = node.get('href') or node.get('{http://www.w3.org/1999/xlink}href')
            assert link and link.startswith('#') and link[1:] in targets, link
        png = download('png')
        assert png.startswith(b'\x89PNG\r\n\x1a\n') and png[12:16] == b'IHDR'
        width, height = struct.unpack('>II', png[16:24])
        assert width > 0 and height > 0 and b'IDAT' in png and png[-8:-4] == b'IEND'

    try:
        page.goto((ROOT / entry).as_uri())
        page.wait_for_selector(JUNCTION)
        kinds = page.evaluate("ATLAS.taxonomy.map(row => row.kind)")
        approved = page.evaluate("Object.keys(AtlasApproved).length")
        visible = page.evaluate("ATLAS.taxonomy.filter(({code}) => AtlasShelves.basic(code)).length")
        assert 0 < visible < len(kinds)
        assert page.locator('#tiles .tile > svg').count() == visible + approved
        assert page.locator('#tiles .tile img').count() == 0
        # A custom scene color must appear on the palette, the ghost and the newly placed art.
        click('#paint')
        page.fill('[data-hex=fill]', '4a87de')
        page.press('[data-hex=fill]', 'Enter')
        click('#exitInspect')
        # A building can no longer be painted across the existing intersection.
        click('#blank')
        tile = '#tiles [data-code="building.commercial"]'
        def shape(selector, part=0):
            return page.locator(selector + ' use').nth(part).evaluate("""el => {
                const g = document.getElementById(el.getAttribute('href').slice(1));
                if (!g.querySelector('[fill="#4a87de"]')) throw Error('Missing scene paint');
                return g.id;
            }""")
        projected = shape(tile)
        click(tile)
        page.mouse.move(612, 570)
        page.wait_for_selector('#ghost use')
        assert shape('#ghost') == projected
        page.mouse.click(612, 570)
        click('#pointer')
        # The same drawing in two parts: the shadows lie between the forecourt and the house.
        assert page.locator('#draw [data-id="i-201"] use').count() == 2
        assert [shape('#draw [data-id="i-201"]', part) for part in (0, 1)] == [projected + '-ground', projected + '-solids']
        click('#more')
        click('#manage')
        assert page.locator('.ouam-thumb > svg').count() == len(kinds)
        click('.ouam [data-preview="original"]')
        assert page.locator('.ouam-thumb img').count() == kinds.count('asset')
        click('.ouam [data-preview="scene"]')
        assert shape('.ouam-entry[data-code="building.commercial"]') == projected
        page.keyboard.press('Escape')
        click('#more')
        click('#reset')
        select_junction()
        for control, (_, choices) in OPTIONS.items():
            selector = '#inspector select#' + control
            actual = page.locator(selector + ' option').evaluate_all('opts => opts.map(o => o.value)')
            assert set(actual) == set(map(str, choices)), (control, actual)
        defaults = {'roadWidth': 7200, 'cornerStyle': 'round', 'walkHeight': 150,
                    'crossingMode': 'standard', 'cornerRadius': 4000}
        for control, value in defaults.items():
            assert page.input_value('#' + control) == str(value), (control, value)

        # Select a radius while the round corner controls are active. End on bevel
        # so a lost style cannot be masked by the round default during JSON import.
        choose('roadWidth', 6000)
        choose('roadWidth', 8400)
        choose('roadWidth', 9600)
        choose('cornerRadius', 1200)
        choose('cornerRadius', 1800)
        choose('cornerRadius', 2400)
        choose('cornerStyle', 'square')
        choose('cornerStyle', 'bevel')
        choose('crossingMode','standard')
        standard = download('svg')
        choose('crossingMode', 'diagonal')
        diagonal = download('svg')
        choose('crossingMode', 'scramble')
        assert len({standard, diagonal, download('svg')}) == 3, 'Crossing modes rendered identically'
        choose('walkHeight', 100)
        choose('walkHeight', 200)
        expected = dict(roadWidthMm=9600, cornerStyle='bevel', cornerRadiusMm=2400,
                        crossingMode='scramble', walkHeightMm=200)
        assert_options(expected)
        click('#undo')
        assert_options({**expected, 'walkHeightMm': 100})
        click('#redo')
        assert_options(expected)

        # Rotation must not rewrite any local corner or crossing settings.
        before = scene()
        for view in [135, 225, 315, 45]:
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{view}"]')
            assert page.inner_text('#degrees') == f'{view}°'
            assert page.locator(JUNCTION).count() > 0
            assert page.evaluate("""() => Array.from(document.querySelectorAll('#draw use')).every(n =>
                document.getElementById(n.getAttribute('href').slice(1)))""")
        assert scene()['objects'] == before['objects']

        for step in [100, 300, 600, 1200]:
            click('#snapStepButton')
            click(f'#choiceList [data-value="{step}"]')
            assert page.input_value('#snapStep') == str(step)
        assert page.get_attribute('#snap', 'aria-pressed') == 'true'
        click('#snap')
        assert page.get_attribute('#snap', 'aria-pressed') == 'false'
        click('#snap')
        assert page.get_attribute('#snap', 'aria-pressed') == 'true'
        with_walk = place_person(before, 12000, 12000, 200)
        placed = place_person(with_walk, 0, 0, 0)
        saved = download('json')
        click('#blank')
        assert page.locator('#draw .unit').count() == 0
        page.set_input_files('#sceneFile', {
            'name': 'ground.json', 'mimeType': 'application/json', 'buffer': saved
        })
        page.wait_for_selector(JUNCTION)
        restored = scene()
        assert junction_options(restored) == junction_options(placed)
        for data in (placed, restored):
            assert all(junction_options(data).get(k) == v for k, v in expected.items())
        assert {o['instanceId']: o['position'] for o in restored['objects']} == {
            o['instanceId']: o['position'] for o in placed['objects']
        }
        assert_exports()
        # Use an empty plot so the new six-lane intersection can expand
        # without overlapping the buildings of the two-lane example.
        click('#blank')
        page.evaluate("window.pickAsset('road.intersection.four_way')")
        world_click(0, 0)
        click('#pointer')
        select_junction()
        for width,lanes in [(13200,2),(19200,3)]:
            choose('roadWidth',width)
            assert page.locator('#draw [data-ground^=arrow-]').count()==lanes*4
            assert page.locator('#draw [data-ground=lane-divider]').count()==(lanes-1)*8
        assert b'data-ground="arrow-left"' in download('svg')
        click('#roadDetails summary')
        click('#turnArrows')
        assert page.is_visible('#turnArrows')
        assert not page.locator('#draw [data-ground^=arrow-]').count()
        assert page.locator('#draw [data-ground=stop]').count() == 4
        assert page.locator('#draw [data-ground=lane-divider]').count() == 16
        assert scene()['objects'][0]['options']['turnArrows'] is False
        # Draw an independent wide road, then align a crossing away from its centreline.
        click('#blank')
        click('#snapStepButton')
        click('#choiceList [data-value="300"]')
        page.evaluate("window.pickAsset('road.straight')")
        click('#pickSettings')
        choose('roadWidth', 8400)
        world_click(0, 0)
        click('#pointer')
        page.evaluate("window.pickAsset('crossing.assembly')")
        world_click(0, 2100)
        click('#pointer')
        crossing = scene()['objects'][-1]
        assert crossing['options']['roadWidthMm'] == 8400 and crossing['position'] == [0,0,0]
        assert page.locator('#draw [data-ground=slope]').count() == 0
        assert not errors, errors
        print(f'PASS · {entry} · intersection settings, crossings, undo/redo, views, snap, sidewalk and road heights, JSON, SVG and PNG')
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group()
    target.add_argument('--portable', action='store_true', help='Test the standalone HTML only')
    target.add_argument('--both', action='store_true', help='Test both editor builds')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            if not args.portable:
                run(browser, 'index.html')
            if args.portable or args.both:
                run(browser, 'Open-Urban-Atlas.html')
        finally:
            browser.close()
