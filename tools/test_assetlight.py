"""Place lights on an uploaded image using the editor and an isolated Chrome profile."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from test_drawing import illustration

ROOT = Path(__file__).resolve().parents[1]


def spot(page, x, y):
    # A resize redraws the elevation and replaces the polygon. Resolve it
    # inside the stable stage in the same frame used to read the coordinates.
    page.locator('#drawingStage > polygon').wait_for(state='visible')
    return page.locator('#drawingStage').evaluate("""(stage,[x,y])=>{
      const box=stage.querySelector(':scope > polygon').getBoundingClientRect()
      return [box.x+x*box.width,box.y+y*box.height]
    }""", [x, y])


def check(browser, source):
    p = browser.new_page(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    p.set_default_timeout(10000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    click, mouse = p.click, p.mouse
    pins = p.locator('#drawingStage [data-bulb]')
    bulbs = p.locator('#draw [data-facility-light]')

    def download(button):
        with p.expect_download() as data:
            click('#'+button)
        return data.value.path().read_bytes()

    def export(fmt):
        click('#save')
        return download(fmt+'Out')

    def load(name, contents):
        p.set_input_files('#sceneFile', dict(name=name, mimeType='application/json', buffer=contents))

    try:
        p.goto(source, timeout=40000)
        click('#blank')
        click('#newDrawing')
        p.set_input_files('#drawingFile', illustration(p))
        click('#drawingLights')
        mouse.click(*spot(p, .97, .03))
        assert pins.count() == 0 and p.is_visible('#drawingError')
        mouse.click(*spot(p, .24, .54))
        mouse.click(*spot(p, .77, .6))
        assert pins.count() == 2
        start, end = spot(p, .24, .54), spot(p, .32, .36)
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=7)
        mouse.up()
        mouse.click(*end)
        assert pins.count() == 1
        p.keyboard.press('Control+z')
        assert pins.count() == 2
        p.keyboard.press('Control+y')
        assert pins.count() == 1
        p.keyboard.press('Control+z')
        raw = download('drawingFacility')
        model = json.loads(raw)['drawing']
        assert len(model['lights']) == 2 and b'base64' not in raw
        assert all(abs(a-b) < .01 for a,b in zip(model['lights'][0], [.32,.36]))
        views = ElementTree.fromstring(download('drawingSvg'))
        assert len(views.findall('.//{*}circle')) == 8
        assert len(views.findall('.//{*}ellipse')) == 8
        assert len(ElementTree.fromstring(download('drawingPlan')).findall('.//{*}circle')) == 2
        p.keyboard.press('Escape')
        load('store.facility.json', raw)
        click('#drawingLights')
        assert pins.count() == 2
        click('#drawingPlace')
        mouse.click(770, 460)
        click('#pointer')
        expect(p.locator('#draw .unit')).to_have_count(1)
        assert bulbs.count() == 0
        click('#environment')
        click('[data-sky=night]')
        click('#closeLight')
        expect(bulbs).to_have_count(2)
        snapshot = export('json')
        assert json.loads(snapshot)['drawings']['drawing.1']['lights'] == model['lights']
        svg = export('svg')
        assert svg.count(b'data-facility-light') == 2 and b'var(--' not in svg
        assert export('png').startswith(b'\x89PNG')
        click('#blank')
        load('store.json', snapshot)
        expect(bulbs).to_have_count(2)
        for view, n in [(135,0), (225,0), (315,2), (45,2)]:
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{view}"]')
            expect(bulbs).to_have_count(n)
            assert p.locator('#draw [fill="url(#lightPool)"]').count() == 2

        # Clicking through a halo should select the placement it belongs to.
        face = p.locator('#draw .unit').first.bounding_box()
        mouse.click(face['x']+face['width']/2, face['y']+face['height']*.62)
        if p.is_hidden('#editDrawing'):
            click('#toggleProperties')
        click('#editDrawing')
        click('#drawingLights')
        mouse.click(*spot(p, *model['lights'][0]))
        assert pins.count() == 1
        click('#drawingPlace')
        expect(bulbs).to_have_count(1)
        click('#undo')
        expect(bulbs).to_have_count(2)
        assert not errors, errors
        print('PASS', source, '· uploaded front, light placement, move, undo, facility, views, scene, SVG, PNG, edit')
    finally:
        p.close()


def touch(browser, source):
    p = browser.new_page(viewport={'width': 320, 'height': 568}, is_mobile=True, has_touch=True)
    p.set_default_timeout(9000)
    try:
        p.goto(source, timeout=40000)
        p.tap('#newDrawing')
        p.tap('#drawingSample')
        p.tap('#drawingLights')
        p.touchscreen.tap(*spot(p, .42, .35))
        expect(p.locator('[data-bulb]')).to_have_count(1)
        p.touchscreen.tap(*spot(p, .42, .35))
        expect(p.locator('[data-bulb]')).to_have_count(0)
        p.tap('#drawingUndo')
        expect(p.locator('[data-bulb]')).to_have_count(1)
        assert p.locator('#drawingDialog').evaluate('d=>d.scrollWidth <= d.clientWidth')
        print('PASS', source, '· place, remove and undo a light on 320px touch display')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for name in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            url = name if name.startswith('http') else (ROOT / name).as_uri()
            check(b, url)
            touch(b, url)
        b.close()
