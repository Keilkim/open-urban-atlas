"""Type the length and width of streets, sidewalks and fences: which end stays, what blocks it, focus, wheel, Esc and undo."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def save():
        page.click('#save')
        with page.expect_download() as event:
            page.click('#jsonOut')
        return json.loads(event.value.path().read_bytes())['objects']

    def load(*rows):
        scene = page.evaluate("""rows=>({...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:rows.map(([id,code,x,y,options])=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create(id,code,x,y,0,0,options),version,sha256}
        })})""", rows)
        page.set_input_files('#sceneFile', dict(name='sizes.json', mimeType='application/json',
                                                buffer=json.dumps(scene).encode()))
        page.wait_for_function("ids=>ids.every(id=>document.querySelector('#draw [data-id=\"'+id+'\"]'))",
                               arg=[row[0] for row in rows])

    def screen(x, y):
        return page.locator('#world').evaluate("""(n,[x,y])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(n.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y])

    def panel(field='#roadLength'):
        if not page.is_visible(field):
            page.click('#toggleProperties')
        page.wait_for_selector(field)

    def select(x, y, field='#roadLength'):
        page.click('#pointer')
        page.mouse.click(*screen(x, y))
        panel(field)

    def draw(a, b):
        page.mouse.move(*screen(*a))
        page.mouse.down()
        page.mouse.move(*screen(*b), steps=8)
        page.mouse.up()
        page.click('#finishPick')

    def cells():
        return sorted(o['position'][0] for o in save() if o['code'] == 'sidewalk.paving')

    def put(field, value):
        page.click(field, click_count=3)
        page.keyboard.type(value)
        page.keyboard.press('Enter')

    def value(field):
        return float(page.input_value(field))

    def focus():
        return page.evaluate('document.activeElement.id')

    def ends(road):
        half = (road['options'].get('lengthMm') or 7200*road['options'].get('repeat', 1))/2
        return round(road['position'][0]-half), round(road['position'][0]+half)

    try:
        page.goto(entry if entry.startswith('http') else (ROOT / entry).as_uri())
        page.click('#blank')
        # A street drawn by hand has any length. The panel states it.
        page.click('#tiles [data-code="road.straight"]')
        draw((-10000, 0), (9000, 0))
        panel()
        drawn, = save()
        assert abs((ends(drawn)[1]-ends(drawn)[0])/1000-value('#roadLength')) < .05
        assert '왼쪽 끝은 그대로' in page.get_attribute('#roadLength', 'title')
        # The left end stays, the field keeps the keyboard and the next digits replace the number.
        put('#roadLength', '20')
        page.keyboard.type('30.5')
        page.keyboard.press('Enter')
        longer, = save()
        assert longer['options']['lengthMm'] == 30500, longer
        assert ends(longer)[0] == ends(drawn)[0]
        assert '30.5 m' in page.inner_text('#hint') and '왼쪽 끝은 그대로' in page.inner_text('#hint')
        page.click('#roadLength')
        # Whole modules stay in the form of older files.
        put('#roadLength', '36')
        whole, = save()
        assert whole['options'].get('repeat') == 5 and 'lengthMm' not in whole['options'], whole
        page.click('#roadLength')
        # The wheel scrolls. It never changes a size.
        box = page.locator('#roadLength').bounding_box()
        page.mouse.move(box['x']+box['width']/2, box['y']+box['height']/2)
        page.mouse.wheel(0, 300)
        page.wait_for_timeout(100)
        assert value('#roadLength') == 36 and focus() == 'roadLength'
        # The first Esc drops the typed text, the second one leaves the field.
        page.keyboard.press('ControlOrMeta+A')
        page.keyboard.type('77')
        page.keyboard.press('Escape')
        assert value('#roadLength') == 36 and focus() == 'roadLength'
        page.keyboard.press('Escape')
        assert focus() == 'canvas' and page.is_visible('#inspector')
        # Undo works while the keyboard is in a field that holds no typed text.
        page.click('#roadLength')
        page.keyboard.press('ControlOrMeta+Z')
        assert save()[0] == longer
        # A press on a button right after typing is not lost with the old row.
        load(['road', 'road.straight', 0, 0, {'lengthMm': 20000}])
        select(0, 0)
        page.click('#streetWidth', click_count=3)
        page.keyboard.type('8.1')
        page.click('#widthMore')
        road, = save()
        assert road['options']['roadWidthMm'] == 8200, road
        assert ends(road) == (-10000, 10000)
        # An end that meets another street stays, also when it is the right one. In the same
        # line the two are a single street, see test_streetmoves.py.
        load(['main', 'road.straight', 20000, 2000, {'lengthMm': 20000, 'roadWidthMm': 9000}], ['side', 'road.straight', 0, 0, {'lengthMm': 20000}])
        select(0, 0)
        assert '이어진 끝은 그대로' in page.get_attribute('#roadLength', 'title')
        put('#roadLength', '25')
        main, side = save()
        assert ends(side) == (-15000, 10000) and ends(main) == (10000, 30000)
        # Something in the way: go as far as possible and say so.
        load(['road', 'road.straight', 0, 0, {'lengthMm': 20000}], ['home', 'building.villa', 20000, 0, {}])
        select(0, 0)
        put('#roadLength', '60')
        road, home = save()
        assert 20000 < road['options']['lengthMm'] < 40000, road
        assert home['position'][:2] == [20000, 0]
        assert '건물이 있어' in page.inner_text('#hint') and '까지만 늘렸어요' in page.inner_text('#hint'), page.inner_text('#hint')
        assert value('#roadLength') == road['options']['lengthMm']/1000
        # Numbers outside the limits end at the limit, no number changes nothing.
        load(['road', 'road.straight', 0, 0, {'lengthMm': 20000}])
        select(0, 0)
        for typed, metres in (('1000', 300), ('0.2', 1), ('12.34', 12.3), ('', 12.3)):
            page.click('#roadLength', click_count=3)
            page.keyboard.press('Backspace')
            page.keyboard.type(typed)
            page.keyboard.press('Enter')
            assert value('#roadLength') == metres, (typed, value('#roadLength'))
        put('#streetWidth', '2')
        assert value('#streetWidth') == 3 and '3 m부터' in page.inner_text('#hint')
        # A sidewalk drawn in one stroke is as long as all its cells. They come and go at its right end.
        page.click('#blank')
        page.click('#tiles [data-code="sidewalk.paving"]')
        draw((-6000, 0), (6000, 0))
        panel('#pieceLength')
        drawn = cells()
        assert len(drawn) == 5 and value('#pieceLength') == 15, drawn
        assert '왼쪽 끝은 그대로' in page.get_attribute('#pieceLength', 'title') and '3 m씩' in page.get_attribute('#pieceLength', 'title')
        page.click('#widen')
        assert value('#pieceLength') == 18 and cells() == drawn+[drawn[-1]+3000]
        page.click('#narrow')
        page.click('#narrow')
        assert cells() == drawn[:-1] and '12 m' in page.inner_text('#hint')
        # Its own cells are not something else that had to follow.
        page.click('#walkMore')
        assert page.inner_text('#hint') == '폭을 3.1 m로 바꿨어요.', page.inner_text('#hint')
        page.click('#walkLess')
        assert value('#walkWidth') == 3
        put('#pieceLength', '20')
        assert focus() == 'pieceLength' and value('#pieceLength') == 21 and cells() == [drawn[0]+3000*i for i in range(7)]
        put('#pieceLength', '20')
        assert value('#pieceLength') == 21 and '3 m씩' in page.inner_text('#hint')
        # The last cell is left, and it can grow again from the same field.
        put('#pieceLength', '3')
        assert focus() == 'pieceLength' and cells() == drawn[:1]
        put('#pieceLength', '9')
        single, = save()
        assert single['options']['repeat'] == 3 and single['position'][0]-4500 == drawn[0]-1500, single
        for n in (1, 7):
            page.keyboard.press('ControlOrMeta+Z')
            assert len(cells()) == n
        # A wide one grows in all its rows. Its width is that of a row, and is called so.
        page.click('#blank')
        page.click('#tiles [data-code="sidewalk.paving"]')
        page.click('#paveArea')
        draw((-6000, -4500), (6000, 4500))
        panel('#pieceLength')
        before = cells()
        assert value('#pieceLength') == 12 and len(before) == 12 and '줄 폭' in page.inner_text('#inspector')
        page.click('#widen')
        assert value('#pieceLength') == 15 and cells() == sorted(before+[max(before)+3000]*3)
        # The end at a street stays, and a building stops the other one.
        walk = [['w%d' % i, 'sidewalk.paving', 3000*i, 0, {'pavingGroup': 'g'}] for i in range(4)]
        load(*walk, ['main', 'road.straight', 14100, 0, {'lengthMm': 7200}], ['home', 'building.villa', -20000, 0, {}])
        select(3000, 0, '#pieceLength')
        assert '이어진 끝은 그대로' in page.get_attribute('#pieceLength', 'title')
        page.click('#widen')
        assert cells() == [-3000, 0, 3000, 6000, 9000]
        put('#pieceLength', '60')
        assert -20000 < cells()[0] < -6000 and '건물이 있어' in page.inner_text('#hint'), cells()
        page.click('#widen')
        assert page.is_visible('#obstacle') and '건물이 있어 더 늘릴 수 없어요' in page.inner_text('#obstacle')
        # What comes in modules is typed as well, a piece of exact length to 10 cm.
        load(['fence', 'street_furniture.construction_fence', 0, 0, {'repeat': 2}], ['piece', 'sidewalk.paving', 0, 9000, {'lengthMm': 2400}])
        select(0, 0, '#pieceLength')
        put('#pieceLength', '10')
        fence, piece = save()
        assert fence['options']['repeat'] == 4 and fence['position'][:2] == [2400, 0] and value('#pieceLength') == 9.6, fence
        select(0, 9000, '#pieceLength')
        put('#pieceLength', '3.7')
        fence, piece = save()
        assert piece['options']['lengthMm'] == 3700 and piece['position'][0] == 650, piece
        # The panel stays where it was scrolled when a control further down is used.
        load(['road', 'road.straight', 0, 0, {'lengthMm': 20000}])
        select(0, 0)
        page.set_viewport_size({'width': 1366, 'height': 480})
        page.click('#roadDetails > summary')
        page.locator('#centerLines').scroll_into_view_if_needed()
        top = page.evaluate("document.querySelector('#inspector').scrollTop")
        assert top > 0
        page.click('#centerLines')
        assert page.evaluate("document.querySelector('#inspector').scrollTop") == top
        assert page.evaluate("document.querySelector('#roadDetails').open")
        assert focus() == 'centerLines'
        # Another object starts at the top, also when the panel was closed in between.
        load(['road', 'road.straight', 0, 0, {'lengthMm': 20000}], ['other', 'road.straight', 0, 15000, {'lengthMm': 20000}])
        select(0, 0)
        page.click('#roadDetails > summary')
        page.evaluate("document.querySelector('#inspector').scrollTop=90")
        page.click('#exitInspect')
        assert page.is_hidden('#inspector')
        select(0, 15000)
        assert page.evaluate("document.querySelector('#inspector').scrollTop") == 0
        assert not errors, errors
        print('PASS', entry, 'typed sizes of streets, sidewalks and fences, fixed end, limits, obstacle, focus, wheel, Esc, undo, scroll position')
    finally:
        if errors:
            print(errors)
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for path in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, path)
        chrome.close()
