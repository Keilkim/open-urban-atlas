"""Trace four side images locally and exercise directional resizing after import."""
from pathlib import Path
import base64
import json
import sys

from playwright.sync_api import expect, sync_playwright
from test_drawing import check_glb


ROOT = Path(__file__).resolve().parents[1]


def sample(page, color):
    encoded = page.evaluate("""color => {
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=300;c.height=200
      ctx.fillStyle=color;ctx.fillRect(10,10,280,180)
      ctx.fillStyle='#ffff80'
      for(let y=20;y<170;y+=30)for(let x=20;x<260;x+=40)ctx.fillRect(x,y,20,16)
      return c.toDataURL().split(',')[1]
    }""", color)
    return dict(name='private-photo.png', mimeType='image/png', buffer=base64.b64decode(encoded))


def check(browser, source):
    p = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    p.set_default_timeout(7000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    click = p.click

    def download(button):
        with p.expect_download() as dl:
            click('#' + button)
        return dl.value.path().read_bytes()

    def scene():
        click('#save')
        return json.loads(download('jsonOut'))

    try:
        p.goto((ROOT / source).as_uri())
        click('#blank')
        click('#newDrawing')
        click('#drawingSample')
        click('#drawingRect')
        click('#drawingFaces summary')
        colors = dict(left='#973034', right='#364c99', back='#942d88', top='#547626')
        initial = p.inner_html('#drawingViews')
        for key, color in colors.items():
            p.set_input_files(f'[data-face-file="{key}"]', sample(p, color))
            expect(p.locator(f'[data-clear-face="{key}"]')).to_be_visible()
            assert color in p.inner_html('#drawingViews')
        painted = p.inner_html('#drawingViews')
        assert painted != initial
        click('[data-clear-face="left"]')
        assert colors['left'] not in p.inner_html('#drawingViews')
        click('#drawingUndo')
        assert painted == p.inner_html('#drawingViews')
        click('#drawingRedo')
        assert painted != p.inner_html('#drawingViews')
        click('#drawingUndo')
        click('#drawingOptions summary')
        p.select_option('#drawingStretch', 'x')
        p.select_option('#drawingExtend', 'left')
        click('#drawingUndo')
        assert p.input_value('#drawingExtend') == 'both'
        click('#drawingRedo')
        raw = download('drawingFacility')
        assert b'base64' not in raw and b'private-photo' not in raw
        drawing = json.loads(raw)['drawing']
        assert drawing['extend'] == 'left'
        for key, color in colors.items():
            face = drawing['faces'][key]
            assert face['color'] == color and len(face['details']) == 24
        svg = download('drawingSvg')
        assert b'<image' not in svg and all(c.encode() in svg for c in colors.values())
        check_glb(download('drawingGlb'), sample(p, colors['top'])['buffer'], (1536, 1024))
        p.keyboard.press('Escape')
        click('#newDrawing')
        click('#drawingAi > summary')
        # With a key the provider path comes first; pasting JSON stays one click away.
        if not p.locator('#drawingManual').evaluate('el => el.open'):
            click('#drawingManual > summary')
        expect(p.locator('#drawingAiJson')).to_be_visible()
        p.fill('#drawingAiJson', '{"format":"bad"}')
        click('#drawingReadAi')
        assert p.is_visible('#drawingError') and p.is_hidden('#drawingWork')
        p.fill('#drawingAiJson', '```json\n' + raw.decode() + '\n```')
        click('#drawingReadAi')
        assert p.input_value('#drawingExtend') == 'left' and p.inner_html('#drawingViews') == painted
        click('#drawingPlace')
        p.mouse.click(860, 486)
        click('#pointer')
        before = scene()
        item, = before['objects']
        assert before['drawings'][item['code']] == drawing
        face = p.locator('#draw .unit').bounding_box()
        p.mouse.click(face['x'] + face['width']/2, face['y'] + face['height']/2)
        if not p.is_visible('#editDrawing'):
            click('#toggleProperties')
        click('#rotate')
        click('#inspector .exactSize:has([data-dimension="widthMm"]) > summary')
        width = p.locator('#inspector [data-dimension="widthMm"]')
        width.fill(str(drawing['widthMm']/1000+1))
        width.blur()
        after = scene()
        changed, = after['objects']
        assert changed['options']['widthMm'] == drawing['widthMm']+1000
        x, y, z = item['position']
        assert changed['position'] == [x, y-500, z], changed
        assert p.locator('#highlight [data-grip="widthMm"]').count() == 1
        click('#blank')
        p.set_input_files('#sceneFile', dict(name='saved.json', mimeType='application/json',
                                              buffer=json.dumps(after).encode()))
        p.wait_for_selector('#draw .unit')
        assert scene()['drawings'] == after['drawings']
        assert not errors, errors
        print('PASS', source, '· local face images, undo, SVG, AI JSON validation, anchor, placement and scene')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as chrome:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(chrome, entry)
