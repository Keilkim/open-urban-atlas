"""Exercise connected road width edits in both Chrome builds.

Run python3 tools/test_widths.py for both, or add --index or --portable.
The house test scene is uploaded from memory. The examples stay untouched.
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
        with_house = copy.deepcopy(layers)
        with_house['objects'].append(house)
        load(with_house, 'width-house')
        before = items(save())
        assert before['width-house']['position'] == house['position']
        select_road()
        page.select_option(WIDTH, value='8400')
        assert page.input_value(WIDTH) == '8400'
        after = items(save())
        moved = copy.deepcopy(house)
        moved['position'][1] -= 600
        assert after['width-house'] == moved
        assert after['layer-1']['position'] == [0, -5700, 0]
        page.click('#undo')
        assert items(save()) == before
        page.click('#redo')
        assert items(save()) == after

        # Two crossings right behind the corners of a T, a sidewalk along the main
        # street. A wider street slides them outwards instead of being refused.
        corner = page.evaluate("""base => {
            const make = (id, code, x, y, rotation, options) => ({...Recipes.create(id, code, x, y, rotation, 0, options),
                version: ATLAS.items[code].version, sha256: ATLAS.items[code].sha256});
            const cross = {roadWidthMm: 7200, widthMm: 3000, signals: true};
            return {...base, objects: [make('main', 'road.straight', -3600, 0, 0, {repeat: 8}),
                make('side', 'road.straight', 0, 14400, 90, {repeat: 4}),
                make('a', 'crossing.assembly', -11100, 0, 0, cross), make('b', 'crossing.assembly', 0, 11100, 90, cross),
                ...Array.from({length: 18}, (_, i) => make('w' + i, 'sidewalk.paving', -28500 + i * 3000, -5100, 0, {pavingGroup: 'w'}))]};
        }""", {k: v for k, v in layers.items() if k != 'objects'})

        def at(x, y):
            return page.locator('#world').evaluate("""(node, [x, y]) => {
                const p = new DOMPoint((x-y)*Math.sqrt(3)/2, (x+y)/2).matrixTransform(node.getScreenCTM());
                return [p.x, p.y];
            }""", [x, y])

        def pick(x, y):
            page.click('#pointer')
            page.mouse.click(*at(x, y))
            if not page.is_visible('#streetWidth'):
                page.click('#toggleProperties')
            page.wait_for_selector('#streetWidth')

        load(corner, 'main')
        before = items(save())
        for x, y, name in ((15000, 1500, 'main'), (1500, 22000, 'side')):
            pick(x, y)
            page.fill('#streetWidth', '13.2')
            page.press('#streetWidth', 'Enter')
            assert page.input_value('#streetWidth') == '13.2'
            assert '횡단보도는 모퉁이 밖으로 옮겼' in page.inner_text('#hint'), page.inner_text('#hint')
            after = items(save())
            assert after[name]['options']['roadWidthMm'] == 13200
            assert -20000 < after['a']['position'][0] < -11100 and after['a']['position'][1] == 0, after['a']
            assert 11100 < after['b']['position'][1] < 20000 and after['b']['position'][0] == 0, after['b']
            page.click('#undo')
            assert items(save()) == before, 'One undo brings the crossings back'

        # Only the sidewalk beside the wider part moves, and it says so.
        pick(15000, 1500)
        page.locator('#inspector details').evaluate_all('list => list.forEach(n => n.open = true)')
        page.click('#sectionStart')
        page.mouse.move(*at(-27000, 0))
        page.mouse.down()
        page.mouse.move(*at(-18000, 0), steps=6)
        page.mouse.up()
        page.click('#sectionMore')
        page.click('#sectionApply')
        assert '옆의 보도 3칸도 함께 맞췄어요' in page.inner_text('#hint'), page.inner_text('#hint')
        after = items(save())
        assert sorted(round(o['position'][0]) for o in after.values() if o['position'][1] == -6300) == [-25500, -22500, -19500]
        assert sum(o['position'][1] == -5100 for o in after.values()) == 15
        page.click('#undo')
        assert items(save()) == before

        # Back at the old width that sidewalk is one again.
        def section(x, y, lo, hi, *steps):
            pick(x, y)
            page.locator('#inspector details').evaluate_all('list => list.forEach(n => n.open = true)')
            page.click('#sectionStart')
            page.mouse.move(*at(lo, 0))
            page.mouse.down()
            page.mouse.move(*at(hi, 0), steps=6)
            page.mouse.up()
            for button in steps:
                page.click(button)
            page.click('#sectionApply')

        def walks():
            return sum(o['code'] == 'sidewalk.paving' for o in items(save()).values())

        section(15000, 1500, -27000, -18000, '#sectionMore')
        pick(-22000, 1500)
        page.fill('#streetWidth', '7.2')
        page.press('#streetWidth', 'Enter')
        assert '옆의 보도 3칸도 함께 맞췄어요' in page.inner_text('#hint'), page.inner_text('#hint')
        page.click('#pointer')
        page.mouse.click(*at(15000, -5100))
        page.keyboard.press('Delete')
        assert walks() == 0, 'All of the sidewalk is one thing again'
        page.click('#undo')
        assert walks() == 18

        # A second crossing behind the first one slides on before it.
        pair = copy.deepcopy(corner)
        second = copy.deepcopy(next(o for o in pair['objects'] if o['instanceId'] == 'a'))
        second.update(instanceId='c', position=[-17100, 0, 0])
        pair['objects'].append(second)
        load(pair, 'main')
        pick(1500, 22000)
        page.fill('#streetWidth', '9.6')
        page.press('#streetWidth', 'Enter')
        assert page.input_value('#streetWidth') == '9.6'
        after = items(save())
        assert after['a']['position'][0] < -11100 and after['c']['position'][0] <= after['a']['position'][0] - 3000, (after['a'], after['c'])

        # A lot right at the kerb takes the ground that a narrower part gives up.
        yard = {**corner, 'objects': [o for o in corner['objects'] if o['instanceId'] == 'main']}
        yard['objects'] += page.evaluate("""() => [0, 1, 2, 3].map(i => ({...Recipes.create('lot' + i, 'sidewalk.paving', 0, 5100 + i * 3000, 0, 0,
            {site: true, repeat: 6, pavingGroup: 'lot'}), version: ATLAS.items['sidewalk.paving'].version, sha256: ATLAS.items['sidewalk.paving'].sha256}))""")
        house['position'] = [-3000, 10000, 150]
        yard['objects'].append(house)
        load(yard, 'main')
        before = items(save())
        # It opens with the next wider step.
        section(15000, 1500, -15000, 3000, '#sectionLess', '#sectionLess')
        after = items(save())
        assert after['main']['options']['roadWidthMm'] == 6000
        assert after['width-house']['position'][:2] == house['position'][:2]
        for x, kerb in ((-8000, 3000), (0, 3000), (6000, 3600)):
            found = page.evaluate("""([objects, x, y]) => {
                const {plots} = AtlasGround.context(objects);
                return objects.filter(o => (plots.get(o.instanceId) || []).some(({box: [l, t, r, b]}) => x > l && x < r && y > t && y < b)).length;
            }""", [list(after.values()), x, kerb + 100])
            assert found == 1, (x, found)
        page.click('#undo')
        assert items(save()) == before
        assert not errors, errors
        print(f'PASS · {entry} · 연결된 차도 폭, 양쪽 보도 높이, 횡단·경사로, 실행 취소·다시 실행, 인접 건물 이동, 비켜나는 횡단보도, 일부 구간의 보도')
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
