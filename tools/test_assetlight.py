"""Place lights on an uploaded image using the editor and an isolated Chrome profile."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from studio import bare, centre, details, drag, picture, ready, save, step, views
from test_drawing import illustration

ROOT = Path(__file__).resolve().parents[1]


LAMPS = '#drawingStage g[data-grab=lamp]'


def spot(page, x, y):
    """A place on the front, as fractions of its width and height."""
    return centre(page.locator('#drawingStage .wall'), x, y)


def check(browser, source):
    p = browser.new_page(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    p.set_default_timeout(10000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    click, mouse = p.click, p.mouse
    pins = p.locator(LAMPS)
    bulbs = p.locator('#draw [data-facility-light]')

    def export(fmt):
        click('#save')
        with p.expect_download() as data:
            click('#'+fmt+'Out')
        return data.value.path().read_bytes()

    def load(name, contents):
        p.set_input_files('#sceneFile', dict(name=name, mimeType='application/json', buffer=contents))

    try:
        p.goto(source, timeout=40000)
        click('#blank')
        click('#newDrawing')
        picture(p, illustration(p))
        step(p, 'light')
        # Beside the gable there is no wall to hang a lamp on.
        mouse.click(*spot(p, .97, .03))
        assert pins.count() == 0 and p.is_visible('#drawingError')
        mouse.click(*spot(p, .24, .36))
        expect(p.locator('#drawingBubble')).to_be_visible()
        # A press beside it puts the bubble away before anything new happens.
        mouse.click(*spot(p, .55, .6))
        expect(p.locator('#drawingBubble')).to_be_hidden()
        assert pins.count() == 1
        mouse.click(*spot(p, .55, .6))
        assert pins.count() == 2
        drag(p, spot(p, .24, .36), spot(p, .42, .3), 7)
        click('#drawingRemove')
        assert pins.count() == 1
        p.keyboard.press('Control+z')
        assert pins.count() == 2
        p.keyboard.press('Control+y')
        assert pins.count() == 1
        p.keyboard.press('Control+z')
        raw = save(p, 'Facility')[1]
        model = json.loads(raw)['drawing']
        assert len(model['lights']) == 2 and b'base64' not in raw
        assert all(abs(a-b) < .01 for a,b in zip(model['lights'][0], [.42,.3]))
        sheet = ElementTree.fromstring(save(p, 'Svg')[1])
        assert len(sheet.findall('.//{*}circle')) == 8
        assert len(sheet.findall('.//{*}ellipse')) == 8
        assert len(ElementTree.fromstring(save(p, 'Plan')[1]).findall('.//{*}circle')) == 2
        p.keyboard.press('Escape')
        load('store.facility.json', raw)
        ready(p)
        step(p, 'light')
        assert pins.count() == 2
        click('#drawingPlace')
        click('#pointer')
        expect(p.locator('#draw .unit')).to_have_count(1)
        assert bulbs.count() == 0
        click('[data-sky=night]')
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
        step(p, 'light')
        mouse.click(*spot(p, *model['lights'][0]))
        click('#drawingRemove')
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
        picture(p, illustration(p))
        p.tap('#drawingSteps [data-step=light]')
        # The bubble of the new lamp opens beside it.
        p.touchscreen.tap(*bare(p))
        expect(p.locator(LAMPS)).to_have_count(1)
        p.tap('#drawingRemove')
        expect(p.locator(LAMPS)).to_have_count(0)
        p.tap('#drawingUndo')
        expect(p.locator(LAMPS)).to_have_count(1)
        p.touchscreen.tap(*centre(p.locator(LAMPS)))
        p.tap('[data-tone="#98d9ff"]')
        expect(p.locator('#drawingTone')).to_have_value('#98d9ff')
        p.tap('#drawingBeam > summary')
        p.tap('#drawingLampReset')
        expect(p.locator('#drawingLampReset')).to_be_disabled()
        assert p.locator('#drawingDialog').evaluate('d=>d.scrollWidth <= d.clientWidth')
        print('PASS', source, '· place, remove and undo a light on 320px touch display')
    finally:
        p.close()


def beam(browser, source):
    p = browser.new_page(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))

    def download(button):
        with p.expect_download() as event:
            p.click(button)
        return event.value.path().read_bytes()

    def shown():
        return ''.join(views(p, night=True))

    def control(name, value):
        p.locator('#drawing'+name).evaluate("""(el,value)=>{
            el.value=value
            el.dispatchEvent(new Event('input'))
            el.dispatchEvent(new Event('change'))
        }""", value)

    try:
        p.goto(source)
        p.click('#blank')
        p.click('#newDrawing')
        p.click('#drawingSample')
        ready(p)
        step(p, 'light')
        # Low enough to light up the ground in front.
        for _ in range(2):
            p.mouse.click(*bare(p, .8))
            p.keyboard.press('Escape')
        p.mouse.click(*centre(p.locator(LAMPS).nth(1)))
        p.click('[data-tone="#ffac57"]')
        expect(p.locator('#drawingTone')).to_have_value('#ffac57')
        control('Tone', '#5599ff')
        control('Power', 146)
        expect(p.locator('#drawingPowerText')).to_have_text('146%')
        details(p, 'Beam')
        control('Reach', 3200)
        straight = shown()
        control('Aim', -45)
        turned = shown()
        assert turned != straight
        p.click('#drawingUndo')
        assert shown() == straight
        p.click('#drawingRedo')
        assert shown() == turned
        p.mouse.click(*centre(p.locator(LAMPS).nth(1)))
        expect(p.locator('#drawingAim')).to_have_value('-45')
        p.keyboard.press('Escape')
        # The other lamp has no settings of its own. When it goes, the ones of
        # its neighbour stay with their lamp.
        p.mouse.click(*centre(p.locator(LAMPS).nth(0)))
        expect(p.locator('#drawingLampReset')).to_be_disabled()
        p.click('#drawingRemove')
        p.mouse.click(*centre(p.locator(LAMPS)))
        expect(p.locator('#drawingPower')).to_have_value('146')
        expect(p.locator('#drawingAim')).to_have_value('-45')
        p.keyboard.press('Escape')
        # Adding a new lamp must not inherit the previous one's settings.
        p.mouse.click(*bare(p))
        expect(p.locator('#drawingLampReset')).to_be_disabled()
        model = json.loads(save(p, 'Facility')[1])['drawing']
        assert model['lightSettings'] == [
            dict(color='#5599ff', intensity=146, aimDeg=-45, reachMm=3200), None]
        assert b'#5599ff' in save(p, 'Svg')[1]
        p.click('#drawingPlace')
        p.click('#pointer')
        p.click('[data-sky=night]')
        expect(p.locator('#draw [fill="url(#lightPool5599ff)"]')).to_have_count(1)
        p.click('#save')
        svg = download('#svgOut')
        assert b'url(#lightPool5599ff)' in svg and b'id="lightPool5599ff"' in svg
        p.click('#save')
        snapshot = download('#jsonOut')
        assert json.loads(snapshot)['drawings']['drawing.1']['lightSettings'] == model['lightSettings']
        p.click('#blank')
        p.set_input_files('#sceneFile', dict(name='bulbs.json', mimeType='application/json', buffer=snapshot))
        expect(p.locator('#draw [fill="url(#lightPool5599ff)"]')).to_have_count(1)
        assert not errors, errors
        print('PASS', source, '· individual beam, presets, undo, removal, appended lamp, reloaded scene and SVG')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for name in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            url = name if name.startswith('http') else (ROOT / name).as_uri()
            check(b, url)
            touch(b, url)
            beam(b, url)
        b.close()
