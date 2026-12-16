"""Fill a real 1.2 m pavement gap by click and drag in Chrome."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from portable import build

ROOT = Path(__file__).resolve().parents[1]


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 940}, offline=True, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    mouse = page.mouse

    def point(x):
        return page.locator('#world').evaluate("""(world,x)=>{
          const [a,b] = Recipes.rot([x,10200],parseInt(document.querySelector('#degrees').textContent)-45)
          const p=new DOMPoint((a-b)*.8660254,(a+b)/2).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", x)

    def objects():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())['objects']

    def brush():
        if page.locator('[data-brush="sidewalk.paving"]').get_attribute('aria-pressed') != 'true':
            page.click('[data-brush="sidewalk.paving"]')

    def check_fill(rows, count):
        assert len(rows) == len(original)
        wide = [o for o in rows if o['options'].get('walkWidthMm') == 4200]
        assert len(wide) == count, wide
        assert all(o['position'][1] == 8700 for o in wide)
        assert rows[:2] == original[:2]
        assert [o['instanceId'] for o in rows] == [o['instanceId'] for o in original]

    try:
        page.goto(entry.as_uri(), timeout=30000)
        street = page.evaluate("""()=>{
          const objects=[]
          function add(id,code,x,y,options={}){
            const {version,sha256}=ATLAS.items[code]
            objects.push({...Recipes.create(id,code,x,y,0,0,options),version,sha256})
          }
          add('front','road.straight',0,0,{lengthMm:21000})
          add('back','road.straight',0,17400,{lengthMm:21000})
          for(let i=-3;i<=3;i++)for(const y of [5100,8100,12300]){
            add('cell-'+i+'-'+y,'sidewalk.paving',i*3000,y)
          }
          return {...ATLAS.scene,sceneId:'SC-LOCAL',objects,view:45}
        }""")
        page.set_input_files('#sceneFile', {'name': 'gap.json', 'mimeType': 'application/json',
                                            'buffer': json.dumps(street).encode()})
        page.wait_for_selector('#draw [data-id="front"]')
        original = objects()
        brush()
        mouse.click(*point(0))
        check_fill(objects(), 1)
        page.click('#undo')
        assert objects() == original
        brush()
        mouse.move(*point(-9000))
        mouse.down()
        mouse.move(*point(9000), steps=6)
        page.keyboard.press('Escape')
        mouse.up()
        assert objects() == original
        for view in [45, 135, 225, 315]:
            if view != 45:
                page.click('#chooseView')
                page.click(f'#paletteDirections [data-angle="{view}"]')
            brush()
            mouse.move(*point(-9000))
            mouse.down()
            mouse.move(*point(9000), steps=4)
            mouse.up()
            filled = objects()
            check_fill(filled, 7)
            page.click('#undo')
            assert objects() == original
            page.click('#redo')
            assert objects() == filled
            page.click('#undo')
        assert not errors, errors
        print('PASS', entry.name, 'narrow paving gap by click and drag, 4 views, Escape, undo and redo')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder) / 'private.html'
        file.write_text(build(diagnostics=True), encoding='utf-8')
        browser = pw.chromium.launch(channel='chrome')
        try:
            check(browser, ROOT / 'index.html')
            check(browser, file)
        finally:
            browser.close()
