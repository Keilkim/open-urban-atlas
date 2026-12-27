"""Exercise global and per-instance drawing styles using the offline Chrome editor.

    python3 tools/test_inks.py             # index.html
    python3 tools/test_inks.py --portable  # Open-Urban-Atlas.html
    python3 tools/test_inks.py --both

Requires Python Playwright and Chrome. All downloads stay in the temporary browser context.
"""
import argparse
import json
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GLOBAL = dict(fill='#f6ae17', innerStroke='#cb10b3', outerStroke='#0675d9',
              innerWidth=30, outerWidth=60)
LOCAL = dict(fill='#40da89', innerStroke='#7911f3', outerStroke='#fa4232',
             innerWidth=40, outerWidth=80)
COLORS = ('fill', 'innerStroke', 'outerStroke')


# What stands in the drawing. The forecourt of a house is a drawing of its own below the shadows and is not counted.
THINGS = """[...document.querySelectorAll('#draw .unit')]
    .filter(n => !n.querySelector('use')?.getAttribute('href').endsWith('-ground')).length"""


def run(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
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

    def load(payload, expected_units):
        click('#blank')
        assert page.locator('#draw .unit').count() == 0
        page.set_input_files('#sceneFile', {
            'name': 'test-scene.json', 'mimeType': 'application/json', 'buffer': payload
        })
        page.wait_for_function(
            f"n => {THINGS} === n",
            arg=expected_units,
        )
        return scene()

    def set_ink(key, value):
        kind = 'color' if key in COLORS else 'range'
        control = page.locator(f'#inspector input[type="{kind}"][data-ink="{key}"]')
        control.wait_for(state='visible')
        control.evaluate("""(el, value) => {
            el.value = String(value);
            if (el.value !== String(value)) throw Error('Rejected ' + el.dataset.ink + ' = ' + value);
            for (const event of ['input', 'change']) {
                el.dispatchEvent(new Event(event, {bubbles: true}));
            }
        }""", value)

    def assert_global(data):
        for key, value in GLOBAL.items():
            section = data['style'] if key.endswith('Stroke') else data['ink']
            assert section.get(key) == value, (key, section)

    def assert_objects(data, selected_id):
        assert_global(data)
        by_id = {o['instanceId']: o for o in data['objects']}
        assert len(by_id) == 2
        override = by_id.pop(selected_id)['ink']
        for key, value in LOCAL.items():
            assert override.get(key) == value, (key, override)
        other = next(iter(by_id.values()))
        assert not other.get('ink'), other

    def assert_svg(left, right):
        """Check painted pixels as well as markup. Invisible definitions must not pass."""
        svg = download('svg').decode('utf-8-sig')
        assert ElementTree.fromstring(svg).tag.endswith('svg')
        colors = [palette[key] for palette in (GLOBAL, LOCAL) for key in COLORS]
        expected = [set(left), set(right)]
        for color in expected[0] | expected[1]:
            assert color in svg.lower(), f'{color} missing from SVG'
        # Two identical buildings are separated horizontally. Sampling away from the
        # midpoint avoids counting the other building's outline or a shared shadow.
        result = page.evaluate("""async ({svg, colors}) => {
            const url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
            try {
                const img = new Image();
                img.src = url;
                await img.decode();
                const canvas = document.createElement('canvas');
                const w = canvas.width = img.naturalWidth, h = canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                const data = ctx.getImageData(0, 0, w, h).data;
                const lookup = new Map(colors.map(c => [parseInt(c.slice(1), 16), c]));
                const found = [new Set(), new Set()];
                for (let y = 0; y < h; ++y) {
                    for (let x = 0; x < w; ++x) {
                        if (x > w * .47 && x < w * .53) continue;
                        const i = (y * w + x) * 4;
                        if (data[i + 3] < 250) continue;
                        const key = (data[i] << 16) | (data[i+1] << 8) | data[i+2];
                        const color = lookup.get(key);
                        if (color) found[+(x >= w/2)].add(color);
                    }
                }
                return found.map(values => Array.from(values));
            } finally { URL.revokeObjectURL(url); }
        }""", {'svg': svg, 'colors': colors})
        assert [set(side) for side in result] == expected, (entry, expected, result)

    try:
        page.goto((ROOT / entry).as_uri())
        page.wait_for_selector('#draw .unit')
        original_count = page.evaluate(f'() => {THINGS}')
        assert scene()['ink']['mode'] == 'diagram'
        # Validate every projected silhouette, even if the demo never places that asset.
        views = page.evaluate("ATLAS.taxonomy.filter(row => row.kind === 'asset').length") * 4
        assert page.evaluate("""() => {
            const holder = document.createElementNS('http://www.w3.org/2000/svg','defs');
            const lib = AtlasInks.library(holder), state = AtlasInks.preset('diagram');
            lib.refresh(state);
            for (const code of Object.keys(VIEWS)) {
                for (const angle of [45,135,225,315]) {
                    const item = Recipes.create('one',code,0,0);
                    lib.symbol(state,item,angle,0,item,false);
                    const g = holder.lastElementChild, path = g.lastElementChild;
                    // A mountain is many trees. Its thick lines leave no part of the outline open.
                    if (code === 'landscape.mountain') {
                        const pairs = text => (text.match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number).reduce((l, n, i, a) => i % 2 ? [...l, [a[i-1], n]] : l, []);
                        const thick = [...g.querySelectorAll('polyline[data-stroke="outerStroke"]')].map(n => pairs(n.getAttribute('points')));
                        const spans = thick.flatMap(l => l.slice(1).map((b, i) => [l[i], b]));
                        const from = (p, [a, b]) => {
                            const [u, v] = [b[0] - a[0], b[1] - a[1]], n = u * u + v * v;
                            const t = n ? Math.max(0, Math.min(1, ((p[0] - a[0]) * u + (p[1] - a[1]) * v) / n)) : 0;
                            return Math.hypot(p[0] - a[0] - t * u, p[1] - a[1] - t * v);
                        };
                        const gaps = pairs(OUTLINES[code][angle]).map(p => Math.min(...spans.map(s => from(p, s))));
                        if (gaps.length < 100 || Math.max(...gaps) > 250 || gaps.filter(n => n > 40).length > gaps.length * .05 ||
                            /NaN|undefined/.test(g.innerHTML)) throw Error(code + ' ' + angle + ' ' + Math.max(...gaps));
                        continue;
                    }
                    // Hedges and lawns draw their outline themselves, to leave it open where they go on.
                    // A single piece has one closed line, last of all, round exactly the listed outline.
                    if (code === 'landscape.hedge' || code === 'landscape.grass') {
                        const numbers = text => (text.match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
                        const line = numbers(path.getAttribute('points') || ''), listed = numbers(OUTLINES[code][angle]);
                        let length = 0;
                        for (let i = 2; i < line.length; i += 2) length += Math.hypot(line[i] - line[i-2], line[i+1] - line[i-1]);
                        if (!(length > 1000)) throw Error(code + ' ' + angle + ' length ' + length);
                        const near = (a, b) => {
                            for (let i = 0; i < a.length; i += 2) {
                                let least = Infinity;
                                for (let j = 0; j < b.length; j += 2) least = Math.min(least, Math.hypot(a[i] - b[j], a[i+1] - b[j+1]));
                                if (least > 1) return false;
                            }
                            return a.length > 7;
                        };
                        if (!path.matches('polyline[data-stroke="outerStroke"]') ||
                            g.querySelectorAll('[data-stroke="outerStroke"]').length !== 1 ||
                            Math.hypot(line[0] - line.at(-2), line[1] - line.at(-1)) > 1 ||
                            !near(line, listed) || !near(listed, line) || /NaN|undefined/.test(g.innerHTML)) {
                            throw Error(code + ' ' + angle);
                        }
                        continue;
                    }
                    if (!path.matches('path[data-stroke="outerStroke"]') ||
                        path.getAttribute('d') !== OUTLINES[code][angle] ||
                        !path.getTotalLength() || /NaN|undefined/.test(g.innerHTML)) {
                        throw Error(code + ' ' + angle);
                    }
                }
            }
            return holder.childElementCount;
        }""") == views

        # Duplicate the same source without copying an instance-level override.
        click('#blank')
        click('#tiles .tile[data-code="building.commercial"]')
        canvas = page.locator('#canvas').bounding_box()
        for fraction in (.19, .63):
            page.mouse.click(canvas['x'] + canvas['width'] * fraction,
                             canvas['y'] + canvas['height'] * .64)
        click('#pointer')
        assert page.evaluate(f'() => {THINGS}') == 2

        click('#paint')
        for mode in ('original', 'diagram', 'mono'):
            click(f'#inspector [data-preset="{mode}"]')
            assert scene()['ink']['mode'] == mode, mode
        for key, value in GLOBAL.items():
            set_ink(key, value)
        assert_global(scene())
        common = [GLOBAL[key] for key in COLORS]
        custom = [LOCAL[key] for key in COLORS]
        assert_svg(common, common)

        set_ink('innerWidth', 0)
        assert scene()['ink']['innerWidth'] == 0
        outline = [GLOBAL['fill'], GLOBAL['outerStroke']]
        assert_svg(outline, outline)
        set_ink('outerWidth', 0)
        assert scene()['ink']['outerWidth'] == 0
        assert_svg([GLOBAL['fill']], [GLOBAL['fill']])
        click('#undo')
        assert_svg(outline, outline)
        click('#undo')
        assert_global(scene())

        click('#pointer')
        units = page.locator('#draw .unit').all()
        left = min(units, key=lambda node: node.bounding_box()['x'])
        selected_id = left.get_attribute('data-id')
        left.click()
        click('#toggleProperties')
        click('#objectPaint')
        for key, value in LOCAL.items():
            set_ink(key, value)
        assert_objects(scene(), selected_id)
        assert_svg(custom, common)

        set_ink('outerWidth', 0)
        no_outline = [LOCAL['fill'], LOCAL['innerStroke']]
        assert_svg(no_outline, common)
        click('#undo')
        assert_objects(scene(), selected_id)
        click('#redo')
        assert_svg(no_outline, common)
        click('#undo')
        saved = download('json')
        restored = load(saved, 2)
        assert_objects(restored, selected_id)
        assert_svg(custom, common)

        # A lot is drawn from kept pieces. One step back shows the colour before, not the last one.
        click('#blank')
        click('#tiles [data-brush="site"]')
        area = page.locator('#canvas').bounding_box()
        page.mouse.move(area['x'] + area['width']*.4, area['y'] + area['height']*.5)
        page.mouse.down()
        page.mouse.move(area['x'] + area['width']*.6, area['y'] + area['height']*.55, steps=8)
        page.mouse.up()
        click('#pointer')
        page.locator('#draw .unit').first.click()
        if page.is_hidden('#objectPaint'):
            click('#toggleProperties')
        click('#objectPaint')
        drawn = lambda color: color in page.locator('#draw').evaluate('n => n.outerHTML.toLowerCase()')
        set_ink('fill', '#a1b2c3')
        assert drawn('#a1b2c3')
        set_ink('fill', '#c3b2a1')
        assert drawn('#c3b2a1') and not drawn('#a1b2c3')
        click('#undo')
        assert drawn('#a1b2c3') and not drawn('#c3b2a1')

        # A sidewalk that is selected as one is painted, counted, taken back and reset as one.
        strip = page.evaluate("""() => ({...ATLAS.scene, sceneId: 'SC-LOCAL', view: 45, objects: [0, 1, 2, 3].map(i => {
            const {version, sha256} = ATLAS.items['sidewalk.paving'];
            return {...Recipes.create('cell' + i, 'sidewalk.paving', i * 3000, 0, 0, 0, {pavingGroup: 'strip'}), version, sha256};
        })})""")
        load(json.dumps(strip).encode('utf-8'), 4)

        def cell_inks():
            return [item.get('ink') for item in scene()['objects']]

        def paint_strip():
            page.locator('#draw .unit').nth(1).click()
            if page.is_hidden('#objectPaint'):
                click('#toggleProperties')
            click('#objectPaint')

        paint_strip()
        set_ink('fill', LOCAL['fill'])
        assert cell_inks() == [{'fill': LOCAL['fill']}]*4
        click('#scopeAll')
        assert '따로 바꾼 물체 1개' in page.inner_text('#inspector .inkScopeHint')
        click('#undo')
        assert cell_inks() == [None]*4
        click('#redo')
        paint_strip()
        click('#paletteReset')
        assert cell_inks() == [None]*4

        # Import the project's older scene without requiring any per-object ink keys.
        legacy = json.loads((ROOT / 'scenes' / 'intersection.json').read_text(encoding='utf-8'))
        legacy.pop('ink', None)
        for item in legacy['objects']:
            item.pop('ink', None)
        restored = load(json.dumps(legacy).encode('utf-8'), original_count)
        assert restored.get('ink', {}).get('mode', 'original') == 'original'
        assert restored['style'] == legacy['style']
        assert [o['instanceId'] for o in restored['objects']] == [o['instanceId'] for o in legacy['objects']]
        assert all(not o.get('ink') for o in restored['objects'])
        for example in ('diagram', 'street'):
            example_path = ROOT / 'scenes' / (example + '.json')
            expected = json.loads(example_path.read_text())
            click('#blank')
            page.set_input_files('#sceneFile', example_path)
            page.locator('#hint').filter(has_text='열었어요').wait_for(state='attached')
            for key in ('style', 'objects', 'ink'):
                value = scene()[key]
                if key == 'style':  # a role added after the file was saved gets its default
                    value = {role: value[role] for role in expected[key]}
                assert value == expected[key], (example, key)
            for angle in (135, 225, 315, 45):
                click('#chooseView')
                click(f'#paletteDirections [data-angle="{angle}"]')
                assert page.evaluate("""() => Array.from(document.querySelectorAll('#draw use')).every(u =>
                    document.getElementById(u.getAttribute('href').slice(1)))""")
            assert scene()['objects'] == expected['objects']
        click('#paint')
        click('#inkRoles summary')
        page.fill('[data-hex=roofFill]', 'abc123')
        page.press('[data-hex=roofFill]', 'Enter')
        assert page.evaluate("""() => Array.from(document.querySelectorAll('#draw .unit use'))
            .filter(n => document.getElementById(n.getAttribute('href').slice(1))
                .querySelector('[fill="#abc123"]')).length""") == 1
        click('#accentPeople')
        assert scene()['ink']['accentPeople'] is False
        click('#uniformFill')
        assert page.is_disabled('[data-hex=roofFill]')
        click('#uniformFill')
        assert scene()['style']['roofFill'] == '#abc123'
        malformed = scene()
        malformed['objects'][0]['ink'] = {'fill': 'red'}
        page.set_input_files('#sceneFile', {
            'name': 'invalid.json', 'mimeType': 'application/json', 'buffer': json.dumps(malformed).encode()
        })
        page.locator('#hint').filter(has_text='16진수').wait_for(state='attached')
        assert scene()['objects'] == expected['objects']
        page.set_viewport_size({'width': 390, 'height': 844})
        assert page.evaluate("""() => {
            const panel = document.getElementById('inspector');
            return panel.scrollWidth <= panel.clientWidth && panel.getBoundingClientRect().right <= innerWidth;
        }""")
        assert not errors, errors
        print(f'PASS · {entry} · {views} outlines, presets, per-instance colors, hidden strokes, undo/redo, SVG, JSON, both demos, legacy scene, mobile panel')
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
