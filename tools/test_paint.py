"""Paint and edit sidewalk blocks with real pointer input in local Chrome."""
import argparse
from copy import deepcopy
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CARD = '#tiles .tile[data-code="sidewalk.paving"]'


def run(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / entry).as_uri())
    mouse, click = page.mouse, page.click

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z]) => {
            const angle = parseInt(document.querySelector('#degrees').textContent) - 45
            const [u,v] = Recipes.rot([x,y],angle)
            const p = new DOMPoint((u-v)*.8660254,(u+v)*.5-z).matrixTransform(world.getScreenCTM())
            return [p.x,p.y]
        }""", [x, y, z])

    def drag(*path, release=True):
        mouse.move(*point(*path[0]))
        mouse.down()
        for end in path[1:]:
            # A single event per leg deliberately skips intermediate squares.
            mouse.move(*point(*end))
        if release:
            mouse.up()

    def save():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())['objects']

    def positions(tiles):
        assert len({o['instanceId'] for o in tiles}) == len(tiles)
        assert all(o['code'] == 'sidewalk.paving' and o['options'].get('repeat', 1) == 1 for o in tiles)
        return [o['position'] for o in tiles]

    def choose_line():
        click(CARD)
        click('#paveLine')
        assert page.get_attribute('#paveLine', 'aria-pressed') == 'true'

    try:
        click('#blank')
        choose_line()
        a, b, c = (-6000, -3000), (6000, -3000), (6000, 3000)
        drag(a, b, c, b, a, release=False)
        # Tiles appear during the gesture, including turns and the reverse pass.
        page.wait_for_function("document.querySelectorAll('#draw .unit').length === 7")
        assert page.is_visible('#readout')
        mouse.up()
        tiles = save()
        assert positions(tiles) == [[x, -3000, 0] for x in range(-6000, 6001, 3000)] + [
            [6000, 0, 0], [6000, 3000, 0]
        ], tiles
        click('#undo')
        assert save() == [], 'One undo must remove the entire stroke'
        click('#redo')
        assert save() == tiles

        # One gesture groups the path. Ungroup it before editing a single cell.
        click('#pointer')
        mouse.click(*point(0, -3000, 150))
        assert page.inner_text('#splitGround') == '묶음 풀기'
        click('#splitGround')
        grouped = deepcopy(tiles)
        groups = {tile['options'].pop('pavingGroup') for tile in tiles}
        assert len(groups) == 1 and save() == tiles
        click('#undo')
        assert save() == grouped
        click('#redo')
        assert save() == tiles

        # Move just the middle cell, then remove it and recover it by ID.
        click('#pointer')
        drag((0, -3000, 150), (0, 0, 150))
        moved = deepcopy(tiles)
        moved[2]['position'] = [0, 0, 0]
        assert save() == moved
        click('#pointer')
        mouse.click(*point(0, 0, 150))
        page.keyboard.press('Delete')
        assert save() == moved[:2] + moved[3:]
        click('#undo')
        assert save() == moved
        click('#undo')
        assert save() == tiles

        # Esc rolls the visible partial stroke back without losing redo.
        choose_line()
        drag((-6000, 3000), (0, 3000), release=False)
        page.wait_for_function("document.querySelectorAll('#draw .unit').length === 10")
        page.keyboard.press('Escape')
        mouse.up()
        assert save() == tiles
        click('#redo')
        assert save() == moved

        # Camera changes and asset rotation are independent of the brush path.
        for angle in (135, 225, 315, 45):
            click('#blank')
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            choose_line()
            page.keyboard.press('r')
            drag((-9000, 0), (9000, 0))
            row = save()
            assert positions(row) == [[x, 0, 0] for x in range(-9000, 9001, 3000)], (angle, row)
            assert all(o['rotation'] == 90 for o in row)
            # A new stroke can pass through existing blocks without replacing them.
            assert page.is_visible('#splitGround')
            assert page.get_attribute('#canvas','data-tool') == 'pointer'
            click('#nextSteps [data-next=moreWalk]')
            drag((0, -3000), (0, 3000))
            crossed = save()
            assert crossed[:7] == row
            assert positions(crossed[7:]) == [[0, -3000, 0], [0, 3000, 0]]

        # Drag directly out of the palette without an intermediate click.
        click('#blank')
        card = page.locator(CARD).bounding_box()
        mouse.move(card['x'] + card['width']/2, card['y'] + card['height']/2)
        mouse.down()
        mouse.move(*point(-3000, 0))
        mouse.move(*point(3000, 0))
        mouse.up()
        assert positions(save()) == [[-3000, 0, 0], [0, 0, 0], [3000, 0, 0]]

        # A fast drag through the villa stops on the near side of the lot.
        click('#blank')
        click('#build')
        mouse.click(*point(0, 0))
        original = save()
        assert len(original) == 1 and original[0]['code'] == 'building.villa'
        choose_line()
        drag((-10500, 0), (10500, 0), release=False)
        page.wait_for_selector('#obstacle')
        assert '건물' in page.inner_text('#obstacle')
        mouse.up()
        blocked = save()
        assert blocked[:1] == original
        assert positions(blocked[1:]) == [[-10500, 0, 0], [-7500, 0, 0]], blocked
        click('#undo')
        assert save() == original
        assert not errors, errors
        print('PASS ·', entry, '· sidewalk painting, individual edits, undo/redo, Esc, four views, fast drag, palette drag, building stop')
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--index', action='store_true')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            run(browser, 'index.html')
            if not args.index:
                run(browser, 'Open-Urban-Atlas.html')
        finally:
            browser.close()
