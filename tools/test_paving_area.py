"""Drag back over an area, move it, shrink it, save it and reopen it in real Chrome."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sys

from playwright.sync_api import sync_playwright
from portable import build

ROOT = Path(__file__).resolve().parents[1]


def check(browser, file):
    page = browser.new_page(viewport={'width': 1540, 'height': 970}, accept_downloads=True, offline=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(file.as_uri(), timeout=45000)
    mouse, click = page.mouse, page.click

    def pt(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],Number.parseInt(document.querySelector('#degrees').textContent)-45)
          const q=new DOMPoint(.8660254*(u-v),.5*(u+v)-z).matrixTransform(world.getScreenCTM())
          return [q.x,q.y]
        }""", [x, y, z])

    def save():
        click('#save')
        with page.expect_download() as out:
            click('#jsonOut')
        return json.loads(out.value.path().read_bytes())

    def grip(key, side, x, y, cancel=False, alt=False):
        box = page.locator(f'#highlight [data-grip="{key}"][data-side="{side}"]').bounding_box()
        a, b = box['x']+box['width']/2, box['y']+box['height']/2
        dx, dy = [u-v for u,v in zip(pt(x,y), pt(0,0))]
        if alt:
            page.keyboard.down('Alt')
        mouse.move(a, b)
        mouse.down()
        mouse.move(a+dx, b+dy, steps=11)
        if cancel:
            page.keyboard.press('Escape')
        mouse.up()
        if alt:
            page.keyboard.up('Alt')

    try:
        for angle in (45, 135, 225, 315):
            click('#blank')
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            click('#tiles [data-brush="sidewalk.paving"]')
            if angle == 45:
                # A strip along the hand is the default. The mode stays as chosen.
                assert page.get_attribute('#paveLine', 'aria-pressed') == 'true'
                click('#paveArea')
            assert page.get_attribute('#paveArea', 'aria-pressed') == 'true'
            # The rectangle grows from the pressed corner. What it shows is
            # what a release would lay.
            mouse.move(*pt(-7500,-4500))
            mouse.down()
            mouse.move(*pt(10500,7500), steps=9)
            page.wait_for_selector('[data-paving-range="24"]')
            assert page.locator('#draw .unit').count() == 24
            assert page.text_content('#readout').startswith('보도 18 × 12 m')
            mouse.move(*pt(4500,4500), steps=7)
            page.wait_for_selector('[data-paving-range="12"]')
            assert page.locator('#draw .unit').count() == 12
            mouse.up()
            assert not page.locator('[data-paving-range]').count()
            assert page.get_attribute('#tiles [data-brush="sidewalk.paving"]', 'aria-pressed') == 'true'
            original = save()
            tiles = original['objects']
            assert len(tiles) == 12
            assert len({o['options']['pavingGroup'] for o in tiles}) == 1
            assert {tuple(o['position']) for o in tiles} == {
                (x,y,0) for x in range(-6000,3001,3000) for y in range(-3000,3001,3000)}
            click('#pointer')
            mouse.click(*pt(3000,0,150))
            grip('repeat', 1, -3000, 0, alt=True)
            inside = save()['objects']
            assert inside == [o for o in tiles if o['position'][0] in (-3000,0)], angle
            click('#undo')
            assert save()['objects']==tiles
            mouse.click(*pt(-3000,0,150))
            grip('repeat', -1, -3000, 0, alt=True)
            ends = save()['objects']
            assert len(ends)==18 and {o['position'][0] for o in ends}==set(range(-9000,6001,3000)),angle
            click('#undo')
            mouse.click(*pt(3000,0,150))
            grip('repeat', 1, -3000, 0, cancel=True)
            assert save()['objects'] == tiles
            mouse.click(*pt(3000,0,150))
            grip('repeat', 1, -3000, 0)
            short = save()
            assert short['objects'] == [o for o in tiles if o['position'][0] <= 0], angle
            click('#undo')
            assert save()['objects'] == tiles
            click('#redo')
            assert save()['objects'] == short['objects']
            mouse.click(*pt(-3000,0,150))
            grip('repeat', -1, -3000, 0)
            longer = save()
            assert len(longer['objects']) == 12, angle
            assert min(o['position'][0] for o in longer['objects']) == -9000
            mouse.click(*pt(-3000,0,150))
            grip('walkWidthMm', 1, 0, -700)
            narrow = save()
            assert sum(o['options'].get('walkWidthMm') == 2300 for o in narrow['objects']) == 4, angle
            # The second drag must stop when the narrower row reaches 1.8 m.
            mouse.click(*pt(-3000,0,150))
            grip('walkWidthMm', -1, 0, 800, alt=True)
            symmetric = save()['objects']
            assert {(o['position'][1],o['options'].get('walkWidthMm',3000)) for o in symmetric} == {
                (-2750,2500),(0,3000),(2400,1800)}, (angle,symmetric)
            click('#undo')
            assert save()['objects']==narrow['objects']
            click('#blank')
            page.set_input_files('#sceneFile', {'name':'paving.json','mimeType':'application/json',
                                                'buffer':json.dumps(narrow).encode()})
            page.wait_for_selector('#draw .unit')
            assert save()['objects'] == narrow['objects']
            # The ground moves once it is selected, before that a drag pans.
            mouse.click(*pt(-3000,0,150))
            mouse.move(*pt(-3000,0,150))
            mouse.down()
            mouse.move(*pt(0,3000,150), steps=11)
            mouse.up()
            moved = save()['objects']
            for a, b in zip(narrow['objects'],moved):
                assert [y-x for x,y in zip(a['position'],b['position'])] == [3000,3000,0], (angle,a,b)
            click('#undo')
            assert save()['objects'] == narrow['objects']
        # A thin north/south run has its green handles on the two ends.
        click('#blank')
        click('#tiles [data-brush="sidewalk.paving"]')
        click('#paveLine')
        mouse.move(*pt(0,-3000))
        mouse.down()
        mouse.move(*pt(0,3000), steps=6)
        mouse.up()
        click('#pointer')
        mouse.click(*pt(0,0,150))
        grip('repeat', 1, 0, -6000)
        single, = save()['objects']
        assert single['position'] == [0,-3000,0] and 'pavingGroup' not in single['options']
        click('#undo')
        assert len(save()['objects']) == 3
        assert not errors, errors
        print('PASS',file.name,'· area preview, retract, grips, save/reopen, movement and undo · four views')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', headless='--visible' not in sys.argv)
        check(b, ROOT/'index.html')
        file = Path(tmp)/'personal.html'
        file.write_text(build(diagnostics=True),encoding='utf-8')
        check(b, file)
        b.close()
