"""Check crossing placement, feedback and cancelled moves on the actual canvas."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

from portable import build

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source, diagnostics=False):
    page = browser.new_page(viewport=dict(width=1400, height=900), offline=True, accept_downloads=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def point(x, y):
        return page.locator('#world').evaluate("""(n,[x,y])=>{
            const p=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(n.getScreenCTM())
            return [p.x,p.y]
        }""", [x, y])

    def objects():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())['objects']

    def pick_crossing():
        page.click('#tiles [data-code="crossing.assembly"]')

    try:
        page.goto(source.as_uri(), timeout=30000)
        page.click('#blank')
        page.click('#tiles [data-code="sidewalk.paving"]')
        page.locator('#canvas').click()
        pick_crossing()
        page.mouse.move(*point(0, 0))
        page.wait_for_selector('#snapGuide polygon[stroke="#e03238"]')
        page.mouse.click(*point(0, 0))
        page.wait_for_selector('#obstacle')
        assert [o['code'] for o in objects()] == ['sidewalk.paving']
        if diagnostics:
            assert page.evaluate("""AtlasDiagnostics.snapshot(false).events.some(
               e=>!e.edited&&e.issues.some(i=>i.code==='crossing'))""")

        fixture = page.evaluate("""()=>{
            const item=(id,code,x,y,rotation,options)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y,rotation,0,options),version,sha256}
            }
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:[
                item('street','road.straight',0,0,90,{lengthMm:28800,roadWidthMm:8400}),
                item('walk','sidewalk.paving',5700,0,90,{repeat:8})
            ]}
        }""")
        page.set_input_files('#sceneFile', dict(name='street.json', mimeType='application/json',
                                                buffer=json.dumps(fixture).encode()))
        page.wait_for_selector('#draw [data-id=street]')
        pick_crossing()
        assert not page.is_visible('#turnPick')
        page.mouse.click(*point(5700, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        # Grid toggles must not bypass the surface requirement.
        page.click('#snap')
        page.mouse.click(*point(-6500, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        page.click('#snap')
        page.mouse.click(*point(2600, 0))
        page.click('#pointer')
        placed = objects()
        crossing = placed[-1]
        assert crossing['code'] == 'crossing.assembly'
        assert crossing['options']['roadWidthMm'] == 8400 and crossing['rotation'] == 90
        assert crossing['position'] == [0, 0, 0]
        # Passing through a valid location before dropping on a sidewalk
        # must not silently commit the last valid intermediate frame.
        page.mouse.move(*point(0, 0))
        page.mouse.down()
        page.mouse.move(*point(0, 4400), steps=8)
        page.mouse.move(*point(5700, 4400), steps=8)
        page.wait_for_selector('#snapGuide polygon[stroke="#e03238"]')
        page.mouse.up()
        page.wait_for_selector('#obstacle')
        assert objects() == placed
        page.click('#undo')
        assert len(objects()) == 2
        page.click('#redo')
        assert objects() == placed
        page.mouse.click(*point(0, 0))
        if not page.is_visible('#copy'):
            page.click('#toggleProperties')
        page.click('#copy')
        page.mouse.click(*point(5700, -6000))
        page.wait_for_selector('#obstacle')
        page.mouse.click(*point(0, -6000))
        copied = objects()
        assert len(copied) == 4 and copied[-1]['position'] == [0, -6000, 0]
        assert copied[-1]['options']['roadWidthMm'] == 8400
        page.click('#moveHere')
        page.mouse.click(*point(-6500, 7500))
        page.wait_for_selector('#obstacle')
        page.mouse.click(*point(1100, 6000))
        moved = objects()
        assert len(moved) == 4 and moved[-1]['position'] == [0, 6000, 0]
        assert not errors, errors
        print('PASS', source.name, 'crossing fit, rejected sidewalk, drag rollback, undo/redo')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder) / 'diagnostics.html'
        file.write_text(build(diagnostics=True), encoding='utf-8')
        browser = pw.chromium.launch(channel='chrome')
        try:
            check(browser, ROOT / 'index.html')
            check(browser, file, diagnostics=True)
        finally:
            browser.close()
