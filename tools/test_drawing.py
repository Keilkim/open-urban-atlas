"""Exercise local image tracing, placement and portable scene round trips in Chrome."""
import base64
import json
import struct
import sys
from pathlib import Path
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

from studio import centre, details, field, handle, model, picture, pull, save, step, views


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


def check_glb(data, original, texture_size=(512, 512), lit=False):
    magic, version, length, size, kind = struct.unpack_from('<4sIII4s', data)
    assert (magic, version, length, kind) == (b'glTF', 2, len(data), b'JSON')
    model = json.loads(data[20:20+size])
    assert model['meshes'][0]['primitives'] and original not in data
    assert data[24+size:28+size] == b'BIN\x00'
    # The generated texture is a rasterization of editable patches.
    # Additional faces use a 3 × 2 atlas of 512 px cells. Lit windows are a
    # second picture of the same size.
    assert len(model['images']) == (2 if lit else 1)
    assert ('emissiveTexture' in model['materials'][0]) == lit
    for image in model['images']:
        assert image['mimeType'] == 'image/png' and 'uri' not in image
        view = model['bufferViews'][image['bufferView']]
        assert 'uri' not in model['buffers'][view['buffer']]
        offset = 28+size+view.get('byteOffset', 0)
        png = data[offset:offset+view['byteLength']]
        assert png.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack_from('>II', png, 16) == texture_size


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
        picture(p, fixture)
        assert len(views(p)) == 4 and p.locator('#drawingTurn > svg > *').count()
        return fixture['buffer']

    def drag(start, end):
        p.mouse.move(*start)
        p.mouse.down()
        p.mouse.move(*end, steps=6)
        p.mouse.up()

    def check_stage():
        p.click('#newDrawing')
        p.click('#drawingSample')
        look = lambda: [model(p), *views(p)]
        original = look()
        # Another part of the picture is another building. One step brings it back.
        pull(p, 'edge', dx=-60, more='[data-i="1"]')
        narrow = look()
        assert narrow != original and p.is_enabled('#drawingPlace')
        assert narrow[0]['widthMm'] < original[0]['widthMm']
        p.click('#drawingUndo')
        assert look() == original
        pull(p, 'corner', 24, 60, '[data-i="0"]')
        assert look() != original
        p.click('#drawingUndo')
        assert look() == original
        # The outline is still there for those who need it.
        step(p, 'size')
        details(p, 'Exact')
        p.click('#drawingPoints')
        p.click('#drawingRect')
        rectangle = look()
        pull(p, 'point', 55, 36, '[data-i="0"]')
        assert look() != rectangle and p.is_enabled('#drawingDelete')
        p.click('#drawingDelete')
        assert len(model(p)['profile']) == 3
        p.click('#drawingUndo')
        p.click('#drawingUndo')
        assert look() == rectangle
        p.uncheck('#drawingDetails')
        # Upwards only: the two ends of the zone are the only edges to move.
        step(p, 'stretch')
        if p.get_attribute('#drawingAxes [data-axis=x]', 'aria-checked') == 'true':
            p.click('#drawingAxes [data-axis=x]')
        p.click('#drawingAxes [data-axis=y]')
        if not model(p).get('stretch'):
            p.click('#drawingAxes [data-axis=y]')
        assert p.locator('#drawingStage g[data-grab=zone]').count() == 2
        assert model(p)['stretch']['axis'] == 'y'
        p.click('#drawingPlace')
        # It stands in the scene at once, selected.
        assert p.locator('#draw .unit').count() == 1
        p.click('#toggleProperties')
        p.click('#rotate')
        if not p.is_visible('#lift'):
            p.click('#inspector .exactSize:has(#lift) > summary')
        p.fill('#lift', '15')
        p.locator('#lift').blur()
        p.click('#editDrawing')
        step(p, 'size')
        details(p, 'Exact')
        assert p.is_enabled('#drawingDetails') and not p.is_checked('#drawingDetails')
        p.check('#drawingDetails')
        p.click('#drawingPlace')
        placed, = json.loads(export('json'))['objects']
        assert placed['options']['liftMm'] == 150 and placed['rotation'] == 90
        # Without its building the card can go, and come back.
        p.click('#remove')
        p.locator(TILE).click()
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
        # Width and height at the edges of the picture, depth beside it. All of
        # them stay on the 10 cm grid and take one step to undo.
        step(p, 'size')
        assert p.locator('#drawingDialog input[type=range]:visible').count() == 1
        details(p, 'Exact')
        for axis in ('Width', 'Height', 'Depth'):
            control = '#drawing'+axis
            start, before = p.input_value(control), views(p)
            if axis == 'Depth':
                slider = p.locator('#drawingDeep').bounding_box()
                line = slider['y'] + slider['height']/2
                drag([slider['x']+10, line], [slider['x']+slider['width']*.55, line])
            else:
                pull(p, 'wide' if axis == 'Width' else 'high', *((-70, 0) if axis == 'Width' else (0, 60)))
            assert p.input_value(control) != start and round(float(p.input_value(control))*1000) % 100 == 0
            assert views(p) != before
            p.keyboard.press('Control+z')
            assert p.input_value(control) == start and views(p) == before
        p.fill('#drawingName', TITLE)
        for name, value in [('Width', 3.47), ('Height', 2.57), ('Depth', 1.16)]:
            assert float(field(p, name, value).input_value()) == round(value, 1), name
        step(p, 'stretch')
        for axis, on in (('x', 'true'), ('y', 'false')):
            if p.get_attribute(f'#drawingAxes [data-axis={axis}]', 'aria-checked') != on:
                p.click(f'#drawingAxes [data-axis={axis}]')
        details(p, 'Zone')
        for name, value in [('Lead', .7), ('Tail', .6)]:
            field(p, name, value)
        check_glb(save(p, 'Glb')[1], original, lit=True)
        sheet = save(p, 'Svg')[1]
        assert len(ElementTree.fromstring(sheet).findall('{http://www.w3.org/2000/svg}svg')) == 4
        assert b'<image' not in sheet and b'base64,' not in sheet
        plan = save(p, 'Plan')[1]
        labels = ' '.join(ElementTree.fromstring(plan).itertext())
        for label in (TITLE,'3.5 m','2.6 m','1.2 m','2.2 m','70 cm','60 cm'):
            assert label in labels, labels
        assert b'<image' not in plan and b'base64,' not in plan and b'var(' not in plan
        p.click('#drawingPlace')
        assert not p.is_visible('#drawingDialog')
        tile = p.locator(TILE)
        code = tile.get_attribute('data-code')
        assert TITLE in tile.text_content() and not tile.locator('b').count()
        assert p.locator('#draw .unit').count() == 1
        # In the middle of the view, on the grid.
        x0, y0, z0 = json.loads(export('json'))['objects'][0]['position']
        view, (sx, sy) = p.locator('#canvas').bounding_box(), point(x0, y0)
        assert x0 % 100 == y0 % 100 == z0 == 0
        assert abs(sx-view['x']-view['width']/2) < 12 and abs(sy-view['y']-view['height']/2) < 12

        drag(point(x0, y0, 1300), point(900, 300, 1300))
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
        drawing = saved['drawings'][code]
        assert drawing['nameKo'] == TITLE
        assert [drawing[k] for k in ('widthMm', 'heightMm', 'depthMm')] == [3500, 2600, 1200]
        assert len(drawing['profile']) >= 5 and drawing['details'], drawing
        band = drawing['stretch']
        assert (band['axis'], band['startMm'], band['endMm'], band['baseMm']) == ('x', 700, 2900, 3500)
        p.click('#blank')
        load(raw)
        p.wait_for_selector('#draw .unit')
        restored = json.loads(export('json'))
        assert restored['objects'] == saved['objects'] and restored['drawings'] == saved['drawings']
        assert TITLE in tile.text_content() and not tile.locator('b').count()

        # A failed load must leave the current geometry and placements intact.
        for key, value in [('profile', [[0,0], [1,1], [1,0], [0,1]]), ('color', '#ff00gg')]:
            invalid = json.loads(raw)
            invalid['drawings'][code][key] = value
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
        assert p.input_value('#drawingHeight') == '2.6'
        assert p.input_value('#drawingWidth') == '4.2'
        details(p, 'Exact')
        field(p, 'Height', 3.3)
        p.click('#drawingPlace')
        changed = json.loads(export('json'))
        first, second = changed['objects']
        assert first == edited and changed['drawings'][code] == drawing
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
        print('PASS ·', source, '· image → drawing on a 0.1 m grid, GLB, placement, four views, history, exports, validation, mobile')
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
