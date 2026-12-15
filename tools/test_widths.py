"""Exercise connected road width edits in both Chrome builds.

Run python3 tools/test_widths.py for both, or add --index or --portable.
The blocked scene is uploaded from memory. The examples stay untouched.
"""
import argparse
import copy
import json
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
WIDTH = '#inspector #roadWidth'


def items(scene):
    return {o['instanceId']: o for o in scene['objects']}


def check_widened(page, initial, widened):
    expected = copy.deepcopy(items(initial))
    for i in (3, 4):
        expected[f'layer-{i}']['options']['roadWidthMm'] = 8400
    for i in (1, 2, 5, 6, 7, 8, 9, 10, 11):
        point = expected[f'layer-{i}']['position']
        point[1] += 600 if point[1] > 0 else -600
    actual = items(widened)
    assert actual.keys() == expected.keys()
    for key, obj in expected.items():
        assert actual[key] == obj, (key, actual[key], obj)
    assert actual['layer-1']['position'] == [0, -5700, 0]
    assert actual['layer-2']['position'] == [0, 5700, 0]
    assert actual['layer-1']['options']['walkHeightMm'] == 150
    assert actual['layer-2']['options']['walkHeightMm'] == 0
    assert actual['layer-4']['position'] == [-3300, 0, 0]
    assert actual['layer-5']['position'] == [4200, -5250, 0]

    # Slopes and contacts are derived from the saved positions at runtime.
    # Sample the kerb, midpoint and top, including the flush opposite side.
    profiles = page.evaluate("""objects => {
        const sample = (x, side) => [4500, 5250, 6000].map(y =>
            AtlasGround.surface(objects, [x, side * y]).z);
        return [sample(-3300, -1), sample(-3300, 1), sample(4200, -1)];
    }""", widened['objects'])
    assert profiles == [[0, 75, 150], [0, 0, 0], [0, 75, 150]], profiles


def run(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def load(scene, marker):
        page.set_input_files('#sceneFile', {
            'name': 'width-test.json', 'mimeType': 'application/json',
            'buffer': json.dumps(scene).encode('utf-8')
        })
        page.wait_for_selector(f'#draw .unit[data-id="{marker}"]')

    def save():
        page.click('#save')
        with page.expect_download() as event:
            page.click('#jsonOut')
        return json.loads(event.value.path().read_bytes())

    def select_road():
        page.click('#pointer')
        # Pick an unobstructed piece of pavement in the road's own SVG.
        # World coordinates keep the selection stable after fitting the house.
        point = page.locator('#world').evaluate("""node => {
            for (const [x,y] of [[0,0],[2200,-700],[-8800,1400],[5000,-1500]]) {
                const p = new DOMPoint((x-y)*Math.sqrt(3)/2,(x+y)/2)
                  .matrixTransform(node.getScreenCTM());
                const hit = document.elementFromPoint(p.x,p.y);
                if (hit?.closest('.unit')?.dataset.id === 'layer-3') return [p.x,p.y];
            }
            throw Error('No exposed road in the loaded Layers scene');
        }""")
        page.mouse.click(*point)
        if not page.is_visible('#inspector'):
            page.click('#toggleProperties')
        page.wait_for_selector(WIDTH)
        assert page.input_value(WIDTH) == '7200'

    try:
        page.goto((ROOT / entry).as_uri())
        layers = json.loads((ROOT / 'scenes/layers.json').read_bytes())
        load(layers, 'layer-3')
        initial = save()
        select_road()
        page.select_option(WIDTH, value='8400')
        assert page.input_value(WIDTH) == '8400'
        widened = save()
        check_widened(page, initial, widened)
        page.click('#undo')
        assert items(save()) == items(initial), 'One undo must restore every linked object'
        page.click('#redo')
        assert items(save()) == items(widened), 'One redo must repeat the complete width edit'

        # Leave 300 mm beyond the old outer pavement edge. Only the proposed
        # sidewalk, not the widened asphalt, can hit this unmodified house.
        house = page.evaluate("""() => {
            const code = 'building.house', m = ATLAS.items[code];
            return {instanceId:'width-house', code, version:m.version, sha256:m.sha256,
                position:[0,-6600-300-m.design.dimensions[1]/2,235], rotation:0, options:{}};
        }""")
        blocked = copy.deepcopy(layers)
        blocked['objects'].append(house)
        load(blocked, 'width-house')
        before = items(save())
        assert before['width-house']['position'] == house['position']
        select_road()
        page.select_option(WIDTH, value='8400')
        page.wait_for_selector('#obstacle', state='visible')
        warning = page.inner_text('#obstacle').strip()
        assert warning and any(s in warning for s in ('겹', '건물', '주택', 'width-house')), warning
        assert page.input_value(WIDTH) == '7200'
        after = items(save())
        assert after['width-house']['position'] == house['position']
        assert after == before, 'A blocked edit must not leave a partially moved sidewalk'
        assert not errors, errors
        print(f'PASS · {entry} · 연결된 차도 폭, 양쪽 보도 높이, 횡단·경사로, 실행 취소·다시 실행, 건물 충돌 시 전체 취소')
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
