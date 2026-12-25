"""Check simultaneous bands, repeated windows and the exported texture in Chrome."""
import base64
import json
import struct
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

from studio import details, field, ready, save, step, views


ROOT = Path(__file__).resolve().parents[1]
PANE = 'fill="#286f86"'
MODEL = dict(nameKo='길모퉁이 상가', color='#edd5af', widthMm=4000, depthMm=2300, heightMm=4000,
             profile=[[0, 0], [1, 0], [1, 1], [0, 1]],
             details=[dict(x=.0, y=.0, w=1, h=.065, color='#744131'),
                      dict(x=.0, y=.91, w=1, h=.09, color='#997969'),
                      dict(x=.25, y=.71, w=.5, h=.04, color='#c0a183'),
                      dict(x=.28, y=.305, w=.44, h=.365, color='#fff7de'),
                      dict(x=.30, y=.325, w=.40, h=.325, color='#286f86'),
                      dict(x=.49, y=.325, w=.02, h=.325, color='#eee2bd'),
                      dict(x=.30, y=.40, w=.40, h=.025, color='#eee2bd'),
                      dict(x=.8, y=.52, w=.16, h=.48, color='#814b32'),
                      dict(x=.82, y=.56, w=.12, h=.26, color='#315969')],
             stretch=dict(axis='x', startMm=1000, endMm=3000, baseMm=4000))


def texture(page, data):
    size, = struct.unpack_from('<I', data, 12)
    asset = json.loads(data[20:20+size])
    view = asset['bufferViews'][asset['images'][0]['bufferView']]
    offset = 28 + size + view.get('byteOffset', 0)
    png = data[offset:offset+view['byteLength']]
    # Sample each pane plus the unpainted gap in front atlas coordinates.
    colors = page.evaluate("""async png=>{
      const img=new Image()
      img.src='data:image/png;base64,'+png
      await img.decode()
      const c=document.createElement('canvas')
      c.width=c.height=512
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0)
      return [2,4].flatMap(z=>[1.6,3.6,5.6,3].map(x=>
        Array.from(ctx.getImageData(4+504*x/8,4+496*z/6,1,1).data).slice(0,3)))
    }""", base64.b64encode(png).decode())
    assert colors == ([[40, 111, 134]]*3 + [[237, 213, 175]])*2, colors


def check(browser, source, width):
    p = browser.new_page(viewport=dict(width=width, height=844), has_touch=width < 720,
                         accept_downloads=True, offline=True, reduced_motion='reduce')
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda problem: errors.append(str(problem)))

    def reopen(raw):
        p.set_input_files('#sceneFile', dict(name='local.facility.json',
                          mimeType='application/json', buffer=raw))
        ready(p)

    def windows():
        """What can be touched on the stage: six windows and still one door."""
        step(p, 'light')
        expect(p.locator('#drawingStage .pane[aria-label$="창문"]')).to_have_count(6)
        expect(p.locator('#drawingStage .pane[aria-label="문"]')).to_have_count(1)

    try:
        p.goto((ROOT/source).as_uri())
        p.click('#blank')
        payload = dict(format='open-urban-atlas.facility', schemaVersion=1, drawing=MODEL)
        reopen(json.dumps(payload).encode())
        step(p, 'stretch')
        expect(p.locator('#drawingStage .ruler')).to_have_count(1)
        p.click('#drawingAxes [data-axis=y]')
        expect(p.locator('#drawingStage .ruler')).to_have_count(2)
        details(p, 'Zone')
        field(p, 'CrossLead', 1)
        field(p, 'CrossTail', 1)
        p.click('#drawingGrow [data-grow=repeat]')
        step(p, 'size')
        details(p, 'Exact')
        field(p, 'Width', 8)
        field(p, 'Height', 6)
        windows()
        assert ''.join(views(p)).count(PANE) == 12
        step(p, 'stretch')
        field(p, 'CrossLead', 1.1)
        step(p, 'size')
        expect(p.locator('#drawingHeight')).to_have_attribute('min', '2.2')
        p.click('#drawingUndo')
        step(p, 'stretch')
        expect(p.locator('#drawingCrossLead')).to_have_value('1')
        assert p.locator('#drawingDialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
        texture(p, save(p, 'Glb')[1])
        raw = save(p, 'Facility')[1]
        model = json.loads(raw)['drawing']
        assert model['stretch']['repeatDetails'] and model['crossStretch']['repeatDetails']
        assert model['details'] == MODEL['details']
        p.keyboard.press('Escape')
        reopen(raw)
        step(p, 'stretch')
        expect(p.locator('#drawingGrow [data-grow=repeat]')).to_have_attribute('aria-pressed', 'true')
        windows()
        if width >= 720:
            p.click('#drawingPlace')
            p.click('#pointer')
            expect(p.locator(f'#draw .unit [{PANE}]')).to_have_count(6)
            p.click('#save')
            with p.expect_download() as download:
                p.click('#jsonOut')
            scene = json.loads(download.value.path().read_bytes())
            assert list(scene['drawings'].values()) == [model]
        assert not errors, errors
        print('PASS', source, width, '· two stretch axes, repeated windows, GLB texture and file round trip')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as browser:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                for w in (1366, 320):
                    check(browser, entry, w)
