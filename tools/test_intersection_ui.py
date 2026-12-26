"""Draw, revisit and restore intersections using the visible desktop and touch controls."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(browser, source, touch):
    w, h = (320, 690) if touch else (1366, 900)
    p = browser.new_page(viewport=dict(width=w, height=h), has_touch=touch, accept_downloads=True)
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    p.set_default_timeout(6500)
    p.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=35000)
    hit = p.touchscreen.tap if touch else p.mouse.click
    press = p.tap if touch else p.click
    all_corners = '#junctionTools [data-lower=all]'
    one_corner = '#junctionTools [data-lower=corner]'
    scramble = '#junctionTools [data-cross-mode=scramble]'
    standard = '#junctionTools [data-cross-mode=standard]'

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
            const [a,b]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45)
            const q=new DOMPoint((a-b)*.8660254,(a+b)/2-z).matrixTransform(n.getScreenCTM())
            return [q.x,q.y]}""", [x, y, z])

    def panel(selector):
        rect = p.locator(selector).bounding_box()
        assert rect and 0 <= rect['x'] <= w-rect['width'] and 0 <= rect['y'] <= h-rect['height'], rect
        assert p.locator(selector + ' button:visible').evaluate_all("""buttons=>buttons.length && buttons.every(b=>{
            const r=b.getBoundingClientRect()
            return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        })""")

    def count(tag):
        return p.locator(f'#draw [data-ground="{tag}"]').count()

    def download(kind='json'):
        press('#save')
        with p.expect_download() as result:
            press('#' + kind + 'Out')
        data = result.value.path().read_bytes()
        return json.loads(data) if kind == 'json' else data

    def load(scene):
        p.set_input_files('#sceneFile', dict(name='cross.json', mimeType='application/json',
                                             buffer=json.dumps(scene).encode()))
        p.wait_for_selector('#draw [data-id="' + scene['objects'][0]['instanceId'] + '"]')

    try:
        # Start by changing the example without visiting the property inspector.
        hit(*point(0, 0))
        panel('#junctionTools')
        press(all_corners)
        assert count('corner-slope') == 4
        hit(*point(5600, 5600, 150))
        panel('#junctionTools')
        press(one_corner)
        assert count('corner-slope') == 3
        press('#undo')
        assert count('corner-slope') == 4
        press('#redo')
        assert count('corner-slope') == 3
        # A preset chosen before placement must work for the very first tap.
        press('#blank')
        p.fill('#query', '스크램블')
        press('#tiles [data-code="road.intersection.four_way"]')
        panel('#pickJunction')
        press('#pickJunction [data-cross-mode=scramble]')
        hit(*point(0, 0))
        assert count('corner-slope') == 4 and count('diagonal')
        # The card stays in the hand. 완료 opens the junction that was placed last.
        press('#finishPick')
        panel('#junctionTools')
        assert p.is_hidden('#pickTools') and count('corner-slope') == 4 and count('diagonal')
        press(standard)
        assert count('corner-slope') == count('diagonal') == 0
        hit(*point(5600, 5600, 150))
        press(one_corner)
        assert count('corner-slope') == 1
        hit(*point(0, 0))
        press(scramble)
        assert count('corner-slope') == 4
        press(standard)
        assert count('corner-slope') == 1
        # Rebuild the saved scramble from the two roads and four ordinary pavers.
        scene = json.loads((ROOT / 'scenes/corners.json').read_bytes())
        original = scene['objects'][0]['options'].pop('intersections')
        load(scene)
        hit(*point(0, 0))
        panel('#junctionTools')
        assert p.is_visible('#groundMode') and p.is_hidden('#junctionTools [data-cross-mode=diagonal]')
        press(scramble)
        assert count('scramble') == 1 and count('diagonal') and count('zebra')
        assert download()['objects'][0]['options']['intersections'] == original
        assert p.locator('#draw .unit:has([data-ground=corner-slope])').count() == 4
        hit(*point(5800, 5800))
        panel('#junctionTools')
        press(one_corner)
        assert p.locator('#draw .unit:has([data-ground=corner-slope])').count() == 3
        data = download()
        assert len(data['objects']) == 6
        assert data['objects'][0]['options']['intersections'] == [
            dict(roadId='branch', scramble=True, scrambleCorners=[1, 2, 3])]
        assert b'data-ground="scramble"' in download('svg')
        press('#blank')
        load(data)
        assert count('scramble') == 1 and count('corner-slope')
        hit(*point(0, 0))
        press(standard)
        assert not count('scramble') and not count('corner-slope')
        assert 'intersections' not in download()['objects'][0]['options']
        # Pressed on a building, a junction goes beside it, and the sentence says so.
        press('#blank')
        for code, spot in (('building.house', (0, 0)), ('road.intersection.three_way', (0, 0))):
            p.fill('#query', p.evaluate('c=>ATLAS.items[c].nameKo||c', code))
            press(f'#tiles [data-code="{code}"]')
            hit(*point(*spot))
        assert p.inner_text('#hint').startswith('건물과 겹치지 않게 옆에 놓았어요.'), p.inner_text('#hint')
        # It is laid as the two streets that meet there. Neither touches the house.
        house, *streets = download()['objects']
        assert house['code'] == 'building.house' and [o['code'] for o in streets] == ['road.straight']*2, streets
        assert abs(streets[0]['rotation']-streets[1]['rotation']) % 180 == 90, streets
        assert p.evaluate('([a,...list])=>list.every(b=>!(AtlasConstraints.overlapArea(a,b)>1))', [house, *streets]), (house, streets)
        press('#undo')
        assert [o['code'] for o in download()['objects']] == ['building.house']
        press('#finishPick')
        if not touch:
            # A drag creates a bend. The same controls are usable before a sidewalk exists.
            press('#blank')
            for _ in range(3):
                press('#decrease')
            press('[data-brush="road.straight"]')
            p.mouse.move(*point(-10400, -5200))
            p.mouse.down()
            for xy in [(4000, -5200), (4000, 9200)]:
                p.mouse.move(*point(*xy), steps=7)
            p.mouse.up()
            assert p.is_hidden('#junctionTools') and p.is_visible('#pickTools')
            press('#finishPick')
            panel('#junctionTools')
            assert count('road-bend') and p.is_hidden(scramble)
            press(all_corners)
            assert '보도' in p.inner_text('#hint')
            press('[data-brush="sidewalk.paving"]')
            p.mouse.move(*point(-10400, -100))
            p.mouse.down()
            for xy in [(-1100, -100), (-1100, 9200)]:
                p.mouse.move(*point(*xy), steps=7)
            p.mouse.up()
            assert count('lowered-curb') and count('corner-slope')
        assert not errors, errors
        print('PASS', source, w, 'placement, selection, corner overrides, history, scramble, save and reload')
    except Exception:
        print('Errors', errors, 'Hint', p.inner_text('#hint'), 'Tools', p.locator('#junctionTools').text_content())
        raise
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            for mobile in (False, True):
                exercise(browser, entry, mobile)
        browser.close()
