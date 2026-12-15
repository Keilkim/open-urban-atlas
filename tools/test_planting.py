"""Test planting and attaching accessories on a phone with Chrome touch input."""
import json
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source, width, height):
    page = browser.new_page(viewport={'width': width, 'height': height}, locale='ko-KR',
                            is_mobile=True, has_touch=True, accept_downloads=True)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    tap = page.touchscreen.tap

    def choose(query, code):
        page.tap('#query')
        page.fill('#query', query)
        if code == 'sapling':
            expect(page.locator('#tiles [data-code]')).to_have_count(1)
        page.tap(f'#tiles [data-code="landscape.{code}"]')

    def save():
        page.tap('#save')
        with page.expect_download() as event:
            page.tap('#jsonOut')
        return event.value.path().read_bytes()

    def objects():
        return json.loads(save())['objects']

    try:
        page.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=35000)
        page.tap('#blank')
        area = page.locator('#canvas').bounding_box()
        x, y = width // 2, round(area['y'] + area['height'] / 2)
        destination = x+66, y+38
        page.tap('[data-brush="sidewalk.paving"]')
        tap(x, y)
        tap(*destination)
        page.tap('#pointer')
        paving = objects()
        assert [o['code'] for o in paving] == ['sidewalk.paving'] * 2, paving

        choose('수목 지지대', 'sapling')
        tap(x, y)
        planted = objects()
        tree = planted[-1]
        assert planted[:-1] == paving and tree['code'] == 'landscape.sapling', planted
        assert tree['position'][2] == 150 and not tree['options'].get('guard'), tree

        choose('가로수 보호대', 'tree_guard')
        tap(x, y)
        guarded = paving + [dict(tree, options={**tree['options'], 'guard': True})]
        assert objects() == guarded, 'The tree should own the guard'
        for query, code in [('수목 보호판', 'tree_grate'), ('가로수 보호대', 'tree_guard')]:
            choose(query, code)
            tap(x-1, y)
            expect(page.locator('#moveHere')).to_be_visible()
            assert objects() == guarded, f'Duplicate {code} added to a sapling'

        # Neither an existing grate nor a second guard should add an undo step.
        page.tap('#undo')
        assert objects() == planted
        page.tap('#redo')
        assert objects() == guarded
        tap(x, y-7)
        page.tap('#turnObject')
        page.tap('#moveHere')
        tap(*destination)
        saved = save()
        moved = json.loads(saved)['objects']
        assert moved[:-1] == paving and moved[-1]['position'] != tree['position'], moved
        assert moved[-1]['position'][2] == 150, moved
        assert moved[-1] == dict(guarded[-1], rotation=90, position=moved[-1]['position']), moved

        page.tap('#blank')
        with page.expect_file_chooser() as picker:
            page.tap('#load')
        picker.value.set_files({'name': 'planting.json', 'mimeType': 'application/json', 'buffer': saved})
        expect(page.locator(f'#draw .unit[data-id="{tree["instanceId"]}"]').first).to_be_attached()
        assert objects() == moved, 'Saved tree and guard must reopen as one placement'

        if width == 320:
            # Free placement also exercises the tolerance without centre alignment.
            for snap in ('true', 'false'):
                page.tap('#blank')
                if page.get_attribute('#snap', 'aria-pressed') != snap:
                    page.tap('#snap')
                choose('가로수 보호대', 'tree_guard')
                tap(130, 179)
                tap(129, 179)
                guards = objects()
                assert [o['code'] for o in guards] == ['landscape.tree_guard'], (snap, guards)
                expect(page.locator('#moveHere')).to_be_visible()
                page.tap('#undo')
                assert not objects(), 'A repeat tap should select the existing guard'
        assert not errors, errors
        print('PASS', source, f'{width}×{height}', '· tree, attachments, undo, rotation, move, reopen')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            for size in [(390, 844), (320, 568)]:
                check(b, entry, *size)
        b.close()
