"""Exercise the on-canvas road-width and pavement-height grips in Chrome.

Run python3 tools/test_direct_ground.py for both offline editors, or choose
--index or --portable. The original scene files are opened read-only.
"""
import argparse
from copy import deepcopy
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

if __package__:
    from .test_widths import check_widened, items
else:
    from test_widths import check_widened, items


ROOT = Path(__file__).resolve().parents[1]
WIDTH = '#highlight [data-grip="roadWidthMm"][data-side="1"]'
HEIGHT = '#highlight [data-grip="walkHeightMm"]'


def run(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def save():
        page.click('#save')
        with page.expect_download() as event:
            page.click('#jsonOut')
        return json.loads(event.value.path().read_bytes())

    def load(name, marker):
        page.set_input_files('#sceneFile', ROOT / 'scenes' / name)
        page.wait_for_selector(f'#draw .unit[data-id="{marker}"]')
        assert page.inner_text('#degrees') == '45°'
        return save()

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z]) => {
            const p = new DOMPoint((x-y)*Math.sqrt(3)/2,(x+y)/2-z)
                .matrixTransform(world.getScreenCTM());
            return [p.x,p.y];
        }""", [x, y, z])

    def select(instance, position):
        page.click('#pointer')
        xy = point(*position)
        hit = page.evaluate("""([x,y]) =>
            document.elementFromPoint(x,y)?.closest('.unit')?.dataset.id""", xy)
        assert hit == instance, (entry, instance, hit, xy)
        page.mouse.click(*xy)

    def drag(selector, dx, dy):
        grip = page.locator(selector).first
        grip.wait_for(state='visible')
        x, y = grip.evaluate("""node => {
            const box = (node.querySelector('circle') || node).getBoundingClientRect();
            const x = box.left + box.width/2, y = box.top + box.height/2;
            if (!node.contains(document.elementFromPoint(x,y)))
                throw Error('Covered grip: ' + node.dataset.grip);
            return [x,y];
        }""")
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=8)
        # A rejected preview may disappear immediately on pointerup.
        warning = page.inner_text('#obstacle') if page.is_visible('#obstacle') else ''
        page.mouse.up()
        if not warning and page.is_visible('#obstacle'):
            warning = page.inner_text('#obstacle')
        return warning.strip()

    def widen(instance, symmetric=True):
        select(instance, (0, 0))
        # The same 600 mm drag moves one edge, or both while holding Alt.
        x0, y0 = point(0, 0)
        x1, y1 = point(0, 600)
        if symmetric:
            page.keyboard.down('Alt')
        try:
            return drag(WIDTH, x1-x0, y1-y0)
        finally:
            if symmetric:
                page.keyboard.up('Alt')

    def slopes():
        return page.locator('#draw [data-ground="slope"]').count()

    try:
        page.goto((ROOT / entry).as_uri())
        layers = load('layers.json', 'layer-3')
        initial = items(layers)
        assert initial['layer-3']['options']['roadWidthMm'] == 7200
        assert slopes() == 2
        assert not widen('layer-3', symmetric=False)
        one = items(save())
        for key in ('layer-3','layer-4'):
            assert one[key]['options']['roadWidthMm'] == 7800 and one[key]['position'][1] == 300
        assert one['layer-1'] == initial['layer-1']
        assert one['layer-2']['position'][1] == 5700 and slopes() == 2
        page.click('#undo')
        assert items(save()) == initial
        assert not widen('layer-3')
        # Reuse the exact linked-object and ramp-profile expectations of
        # the numeric width test, while changing width only via the grip.
        check_widened(page, layers, save())
        page.click('#undo')
        assert items(save()) == initial, 'Width undo did not restore all linked objects'

        assert initial['layer-1']['options']['walkHeightMm'] == 150
        assert slopes() == 2
        select('layer-1', (0, -5700, 150))
        assert not drag(HEIGHT, 0, 44)
        expected = deepcopy(initial)
        expected['layer-1']['options']['walkHeightMm'] = 0
        for key in ('layer-6', 'layer-7', 'layer-9'):
            assert initial[key]['position'][2] == 150
            expected[key]['position'][2] = 0
        flat = items(save())
        assert flat == expected, [key for key in expected if flat.get(key) != expected[key]]
        assert slopes() == 0
        assert page.locator('#draw [data-ground="curb-top"]').count() == 0
        page.click('#undo')
        assert items(save()) == initial, 'Height undo did not restore people and furniture'
        assert slopes() == 2
        assert page.locator('#draw [data-ground="curb-top"]').count() > 0

        frontage = items(load('frontage.json', 'street'))
        assert frontage['street']['options']['roadWidthMm'] == 6000
        assert not widen('street')
        wider = items(save())
        assert wider['street']['options']['roadWidthMm'] == 7200
        for name in ('public', 'site-drive', 'site-alley', 'site-garage', 'site-parking', 'parked'):
            x, y, z = frontage[name]['position']
            assert wider[name]['position'] == [x, y - 600, z], name
            assert wider[name]['options'] == frontage[name]['options']
        assert wider['car'] == frontage['car']
        page.click('#undo')
        assert items(save()) == frontage, 'Undo must restore the entire frontage'
        assert not errors, errors
        print(f'PASS · {entry} · 도로 폭 손잡이, 보도·시설물 연동, 높이 손잡이, 턱낮춤, 취소, 마당과 건물 이동')
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group()
    target.add_argument('--index', action='store_true')
    target.add_argument('--portable', action='store_true')
    target.add_argument('--both', action='store_true')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            if not args.portable:
                run(browser, 'index.html')
            if not args.index:
                run(browser, 'Open-Urban-Atlas.html')
        finally:
            browser.close()
