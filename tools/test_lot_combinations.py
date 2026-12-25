"""Edit occupied lots from both sides, keeping real courtyards available."""
from pathlib import Path
import json
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport=dict(width=1550, height=970), offline=True, accept_downloads=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    click, mouse, press = p.click, p.mouse, p.keyboard.press

    def blank():
        click('#blank')
        for _ in range(3):
            click('#decrease')

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const q=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM())
          return [Math.round(q.x),Math.round(q.y)]
        }""", [x, y, z])

    def choose(text, code):
        p.fill('#query', text)
        click(f'#tiles [data-code="{code}"]')

    def tree(x, y):
        choose('나무', 'landscape.tree')
        mouse.click(*point(x, y))
        click('#pointer')

    def villa(x=0):
        choose('빌라', 'building.villa')
        mouse.move(*point(x-4800, -4500))
        mouse.down()
        mouse.move(*point(x+4800, 4500), steps=7)
        mouse.up()
        # The brush stays armed; 완료 opens the building drawn last.
        click('#finishPick')

    def inspect():
        if not p.is_visible('#buildingType'):
            click('#toggleProperties')
        if not p.is_visible('#lotFloors'):
            click('#inspector .exactSize:has(#lotFloors) > summary')

    def edit(field, value):
        inspect()
        p.fill(field, str(value))
        p.press(field, 'Enter')

    def save():
        click('#save')
        with p.expect_download() as event:
            click('#jsonOut')
        return json.loads(event.value.path().read_bytes())

    def limited(before, wanted, key='widthMm'):
        # As far as the tree lets it, in one step, and nobody else moves.
        now = save()
        size = now['objects'][1]['options'][key]
        assert before['objects'][1]['options'][key] < size < wanted*1000, size
        assert p.inner_text('#hint') == f'가로수가 있어 {size/1000:g} m까지만 늘렸어요.' and p.is_hidden('#obstacle')
        assert now['objects'][0] == before['objects'][0]
        press('Control+z')
        assert save() == before

    try:
        p.goto((ROOT / source).as_uri(), timeout=35000)
        blank()
        tree(6800, 0)
        villa()
        original = save()
        assert len(original['objects']) == 2
        edit('#lotWidth', 19)
        limited(original, 19)
        press('Control+z')
        assert save()['objects'] == original['objects'][:1]
        press('Control+y')
        assert save() == original

        # Trees may occupy a private forecourt until a wall moves over them.
        blank()
        tree(0, 3200)
        villa()
        court = save()
        assert len(court['objects']) == 2
        edit('#lotDepth', 9.5)
        limited(court, 9.5, 'depthMm')

        blank()
        villa()
        house = save()
        # A tree on the wall comes forward into the court, where it can be seen.
        tree(0, 0)
        [(x, y, _)] = [o['position'] for o in save()['objects'][1:]]
        front = house['objects'][0]['position'][1]+house['objects'][0]['options']['depthMm']/2
        assert abs(x) < 60 and y == front+480, (x, y, front)
        press('Control+z')
        assert save()['objects'] == house['objects']
        blank()
        tree(0, 0)
        planted = save()
        # What is drawn later wins over small things, and says so. One undo
        # brings the tree back.
        choose('빌라', 'building.villa')
        mouse.move(*point(-4800, -4500))
        mouse.down()
        mouse.move(*point(4800, 4500), steps=7)
        assert '가로수 1개 지움' in p.inner_text('#hint'), p.inner_text('#hint')
        mouse.up()
        assert '가로수 1개를 지웠어요' in p.inner_text('#hint'), p.inner_text('#hint')
        assert [o['code'] for o in save()['objects']] == ['building.villa']
        press('Control+z')
        assert save() == planted

        # The first copy candidate would bury the tree. Try the next side.
        blank()
        tree(0, -1500)
        villa(-14300)
        source_lot = save()
        inspect()
        click('#copy')
        copies = save()['objects']
        assert len(copies) == 3 and copies[:2] == source_lot['objects']
        assert copies[2]['position'][0] == copies[1]['position'][0]
        assert copies[2]['position'][1] > copies[1]['position'][1]

        # At 81 m a third block appears right over the inner garden. A
        # smaller change and a storey edit must still work on the same lot.
        blank()
        tree(0, 0)
        choose('아파트 단지', 'building.apartment')
        assert p.input_value('#buildingType') == 'complex'
        mouse.click(*point(0, 0))
        click('#pointer')
        garden = save()
        assert len(garden['objects']) == 2
        mouse.click(*point(-12000, -4000, 2000))
        edit('#lotWidth', 81)
        limited(garden, 81)
        edit('#lotWidth', 66)
        wider = save()
        assert wider['objects'][1]['options']['widthMm'] == 66000
        edit('#lotFloors', 22)
        taller = save()
        assert taller['objects'][1]['options']['floors'] == 22
        press('Control+z')
        assert save() == wider
        press('Control+y')
        assert save() == taller
        click('#blank')
        p.set_input_files('#sceneFile', dict(name='garden.json', mimeType='application/json',
                                             buffer=json.dumps(taller).encode()))
        p.wait_for_selector('#draw .unit')
        assert save()['objects'] == taller['objects']
        assert not errors, errors
        print('PASS', source, 'building and tree overlap, copy, private courts, complex resizing and reload')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as chrome:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(chrome, entry)
