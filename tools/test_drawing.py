"""Exercise local image tracing, placement and portable scene round trips in Chrome."""
import base64
import json
import struct
import sys
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
TITLE = '정류장 <b>1</b> & "A"'
TILE = '#tiles .tile[data-code^="drawing."]'


def illustration(page):
    # A transparent background, pitched roof and asymmetric window exercise
    # silhouette extraction and make a mirrored front easy to distinguish.
    data = page.evaluate("""() => {
        const canvas = document.createElement('canvas')
        canvas.width = 300
        canvas.height = 240
        const c = canvas.getContext('2d')
        c.fillStyle = '#317765'
        c.fill(new Path2D('M20 85 L115 15 L280 85 L280 220 L20 220 Z'))
        c.fillStyle = '#ffd064'
        c.fillRect(50, 105, 64, 68)
        c.fillStyle = '#193645'
        c.fillRect(175, 135, 50, 85)
        return canvas.toDataURL().split(',')[1]
    }""")
    return {'name': 'reference-only.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(data)}


def check_glb(data, original):
    magic, version, length, size, kind = struct.unpack_from('<4sIII4s', data)
    assert (magic, version, length, kind) == (b'glTF', 2, len(data), b'JSON')
    model = json.loads(data[20:20+size])
    assert model['meshes'][0]['primitives'] and original not in data
    assert data[24+size:28+size] == b'BIN\x00'
    # The generated front texture is a rasterization of the editable patches.
    # Only the synthetic 512² texture should travel with this textured model.
    image, = model['images']
    assert image['mimeType'] == 'image/png' and 'uri' not in image
    view = model['bufferViews'][image['bufferView']]
    assert 'uri' not in model['buffers'][view['buffer']]
    offset = 28+size+view.get('byteOffset', 0)
    png = data[offset:offset+view['byteLength']]
    assert png.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack_from('>II', png, 16) == (512, 512)


def check(browser, source):
    p = browser.new_page(viewport={'width': 1440, 'height': 940}, accept_downloads=True)
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(n, [x,y,z]) => {
            const point = new DOMPoint((x-y)*.8660254, (x+y)*.5-z).matrixTransform(n.getScreenCTM())
            return [point.x,point.y]
        }""", [x, y, z])

    def export(kind):
        p.click('#save')
        with p.expect_download() as download:
            p.click('#'+kind+'Out')
        return download.value.path().read_bytes()

    def load(data):
        p.set_input_files('#sceneFile', {
            'name': 'drawing.json', 'mimeType': 'application/json', 'buffer': data
        })

    def upload():
        p.click('#newDrawing')
        p.wait_for_selector('#drawingDialog[open]')
        fixture = illustration(p)
        p.set_input_files('#drawingFile', fixture)
        p.wait_for_selector('#drawingStage')
        p.wait_for_function("document.querySelectorAll('#drawingViews svg').length === 4")
        return fixture['buffer']

    def drag(start, end):
        p.mouse.move(*start)
        p.mouse.down()
        p.mouse.move(*end, steps=6)
        p.mouse.up()

    def check_stage():
        p.click('#newDrawing')
        p.click('#drawingSample')
        original = p.inner_html('#drawingViews')
        p.click('#drawingCrop')
        assert p.is_disabled('#drawingPlace')
        image = p.locator('#drawingStage > image').bounding_box()
        x, y, w, h = (image[k] for k in ('x', 'y', 'width', 'height'))
        drag([x+.12*w, y+.25*h], [x+.61*w, y+.84*h])
        assert p.is_enabled('#drawingPlace') and p.inner_html('#drawingViews') != original
        p.click('#drawingUndo')
        assert p.inner_html('#drawingViews') == original
        p.click('#drawingCrop')
        drag([x+.62*w, y+.36*h], [x+.81*w, y+.78*h])
        assert int(p.input_value('#drawingHeight')) > int(p.input_value('#drawingWidth'))
        p.click('#drawingUndo')
        p.click('#drawingRect')
        rectangle = p.inner_html('#drawingViews')
        handle = p.locator('#drawingStage [data-point="0"]').bounding_box()
        x, y = handle['x']+handle['width']/2, handle['y']+handle['height']/2
        drag([x, y], [x+55, y+36])
        assert p.inner_html('#drawingViews') != rectangle and p.is_enabled('#drawingDelete')
        p.click('#drawingUndo')
        assert p.inner_html('#drawingViews') == rectangle
        p.click('#drawingOptions summary')
        p.select_option('#drawingStretch','y')
        assert p.locator('#drawingStage [data-band]').count() == 2
        p.uncheck('#drawingDetails')
        p.click('#drawingPlace')
        p.click('#pickSettings')
        p.click('#rotate')
        if not p.is_visible('#lift'):
            p.click('#inspector .exactSize:has(#lift) > summary')
        p.fill('#lift', '150')
        p.locator('#lift').blur()
        p.click('#editDrawing')
        assert p.is_enabled('#drawingDetails') and not p.is_checked('#drawingDetails')
        p.click('#drawingOptions summary')
        p.check('#drawingDetails')
        p.click('#drawingPlace')
        assert p.input_value('#lift') == '150' and '90°' in p.inner_text('#inspector .row span')
        p.click('#pickSettings')
        p.click('#removeDrawing')
        assert not p.locator(TILE).count()
        p.click('#undo')
        assert p.locator(TILE).count() == 1
        p.click('#redo')
        assert not p.locator(TILE).count()
        p.click('#newDrawing')
        p.keyboard.press('Escape')
        p.wait_for_selector('#drawingDialog', state='hidden')

    try:
        p.goto((ROOT / source).as_uri())
        p.click('#blank')
        assert p.input_value('#snapStep') == '100'
        check_stage()
        original = upload()
        assert p.is_hidden('#drawingWidth')
        for axis in ('Width','Height','Depth'):
            field = '#drawing'+axis
            start = p.input_value(field)
            before = p.inner_html('#drawingViews')
            slider = p.locator(field+'Scale').bounding_box()
            line = slider['y'] + slider['height']/2
            drag([slider['x']+10,line], [slider['x']+slider['width']*.73,line])
            assert p.input_value(field) != start and int(p.input_value(field)) % 10 == 0
            assert p.inner_html('#drawingViews') != before
            p.keyboard.press('Control+z')
            assert p.input_value(field) == start and p.inner_html('#drawingViews') == before
        p.fill('#drawingName', TITLE)
        p.click('#drawingOptions summary')
        for field, value in [('Width', 347), ('Height', 257), ('Depth', 116)]:
            control = p.locator('#drawing'+field)
            control.fill(str(value))
            control.blur()
            assert float(control.input_value()) == round(value/10)*10, field
        p.select_option('#drawingStretch', 'x')
        for field, value in [('Lead', '70'), ('Tail', '60')]:
            p.fill('#drawing'+field, value)
            p.locator('#drawing'+field).blur()
        with p.expect_download() as download:
            p.click('#drawingGlb')
        check_glb(download.value.path().read_bytes(), original)
        with p.expect_download() as download:
            p.click('#drawingSvg')
        sheet = download.value.path().read_bytes()
        assert len(ElementTree.fromstring(sheet).findall('{http://www.w3.org/2000/svg}svg')) == 4
        assert b'<image' not in sheet and b'base64,' not in sheet
        with p.expect_download() as download:
            p.click('#drawingPlan')
        plan = download.value.path().read_bytes()
        labels = ' '.join(ElementTree.fromstring(plan).itertext())
        for label in (TITLE,'350 cm','260 cm','120 cm','220 cm','70 cm','60 cm'):
            assert label in labels, labels
        assert b'<image' not in plan and b'base64,' not in plan
        p.click('#drawingPlace')
        assert not p.is_visible('#drawingDialog')
        tile = p.locator(TILE)
        code = tile.get_attribute('data-code')
        assert TITLE in tile.text_content() and not tile.locator('b').count()
        p.mouse.click(*point(0, 0))
        p.click('#pointer')
        assert p.locator('#draw .unit').count() == 1

        drag(point(0, 0, 1300), point(900, 300, 1300))
        p.click('#toggleProperties')
        p.click('#rotate')
        top = p.locator('#highlight [data-axis="2"]').bounding_box()
        x, y = top['x']+top['width']/2, top['y']+top['height']/2
        dy = point(0, 0, 600)[1]-point(0, 0)[1]
        drag([x, y], [x, y+dy])
        raised = json.loads(export('json'))['objects'][0]
        assert raised['options']['heightMm'] == 3200 and raised['position'] == [900, 300, 0]
        p.click('#undo')
        p.mouse.click(*point(900, 300, 1300))
        width = p.locator('#inspector [data-dimension="widthMm"]')
        if not width.is_visible():
            p.click('#inspector .exactSize:has([data-dimension="widthMm"]) > summary')
        width.fill('4.2')
        width.blur()
        edited = json.loads(export('json'))['objects'][0]
        assert edited['code'] == code and edited['position'] == [900, 300, 0], edited
        assert edited['rotation'] == 90 and edited['options']['widthMm'] == 4200
        p.click('#undo')
        assert json.loads(export('json'))['objects'][0]['options']['widthMm'] == 3500
        p.click('#redo')
        projections = set()
        for angle in (135, 225, 315, 45):
            p.click('#chooseView')
            p.click(f'#paletteDirections [data-angle="{angle}"]')
            assert p.inner_text('#degrees') == str(angle)+'°'
            projections.add(p.inner_html('#draw .unit'))
        assert len(projections) == 4

        svg = export('svg')
        assert ElementTree.fromstring(svg).tag.endswith('svg')
        assert b'<image' not in svg and b'base64,' not in svg
        assert export('png').startswith(b'\x89PNG\r\n\x1a\n')
        raw = export('json')
        assert b'base64,' not in raw and b'reference-only.png' not in raw
        saved = json.loads(raw)
        assert saved['objects'] == [edited]
        model = saved['drawings'][code]
        assert model['nameKo'] == TITLE
        assert [model[k] for k in ('widthMm', 'heightMm', 'depthMm')] == [3500, 2600, 1200]
        assert len(model['profile']) >= 5 and model['details'], model
        band = model['stretch']
        assert (band['axis'], band['startMm'], band['endMm'], band['baseMm']) == ('x', 700, 2900, 3500)
        p.click('#blank')
        load(raw)
        p.wait_for_selector('#draw .unit')
        restored = json.loads(export('json'))
        assert restored['objects'] == saved['objects'] and restored['drawings'] == saved['drawings']
        assert TITLE in tile.text_content() and not tile.locator('b').count()

        # A failed load must leave the current geometry and placements intact.
        for field, value in [('profile', [[0,0], [1,1], [1,0], [0,1]]), ('color', '#ff00gg')]:
            invalid = json.loads(raw)
            invalid['drawings'][code][field] = value
            invalid['objects'][0]['position'][0] = 5200
            p.click('#pointer')
            hint = p.inner_text('#hint')
            load(json.dumps(invalid).encode('utf-8'))
            p.wait_for_function("prev => document.getElementById('hint').innerText !== prev", arg=hint)
            result = json.loads(export('json'))
            assert result['objects'] == saved['objects'] and result['drawings'] == saved['drawings']

        # Reopening and editing one copy must not rewrite its sibling.
        p.mouse.click(*point(*edited['position'][:2], 1300))
        p.click('#copy')
        pair = json.loads(export('json'))['objects']
        assert len(pair) == 2 and pair[0] == edited
        p.click('#editDrawing')
        assert p.input_value('#drawingHeight') == '260'
        assert p.input_value('#drawingWidth') == '420'
        p.click('#drawingOptions summary')
        p.fill('#drawingHeight', '330')
        p.locator('#drawingHeight').blur()
        p.click('#drawingPlace')
        changed = json.loads(export('json'))
        first, second = changed['objects']
        assert first == edited and changed['drawings'][code] == model
        assert second['instanceId'] == pair[1]['instanceId'] and second['options']['heightMm'] == 3300
        p.click('#undo')
        assert json.loads(export('json'))['objects'] == pair

        p.set_viewport_size({'width': 390, 'height': 844})
        upload()
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert p.locator('#drawingDialog').evaluate('d => d.scrollWidth <= d.clientWidth + 1')
        p.keyboard.press('Escape')
        assert not p.is_visible('#drawingDialog')
        assert not errors, errors
        print('PASS ·', source, '· image → 10 cm drawing, GLB, placement, four views, history, exports, validation, mobile')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        try:
            for entry in (['index.html'] if '--index' in sys.argv else ['index.html', 'Open-Urban-Atlas.html']):
                check(chrome, entry)
        finally:
            chrome.close()
