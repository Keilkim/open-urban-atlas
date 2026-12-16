"""Check repeated drawing exports against the editor's original SVG layers."""
import base64
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def export(kind):
        page.click('#save')
        with page.expect_download() as output:
            page.click('#' + kind + 'Out')
        return output.value.path().read_bytes()

    try:
        page.goto((ROOT / entry).as_uri())
        kiosk = json.loads((ROOT / 'scenes/kiosk.json').read_bytes())['drawings']['drawing.1']
        scene = page.evaluate("""model=>{
            const stock=(id,code,x,y)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y),version,sha256}
            }
            const sizes=AtlasDrawing.sizes(model)
            const place=(id,x,y)=>Recipes.create(id,'drawing.1',x,y,0,0,sizes)
            const ink={fill:'#ab3854',outerWidth:60,innerStroke:'#335599'}
            const objects=[
                stock('ground','sidewalk.paving',0,0),
                stock('stop','transit.bus_stop.shelter',0,0),
                stock('rider','people.standing',500,100),
                place('a',-2400,-1300),
                {...place('b',-1600,750),code:'drawing.2'},
                {...place('c',1550,-1700),ink},
                {...place('d',2450,-800),ink},
                {...place('turned',3400,1200),rotation:90},
                {...place('wide',-3200,-3000),options:{...sizes,widthMm:4900}}
            ]
            const drawings={'drawing.1':model,'drawing.2':{...model,nameKo:'같은 도면'}}
            return {...ATLAS.scene,...AtlasInks.preset('original'),objects,drawings,view:45}
        }""", kiosk)
        page.set_input_files('#sceneFile', {
            'name': 'reuse.json', 'mimeType': 'application/json', 'buffer': json.dumps(scene).encode()
        })
        page.wait_for_selector('#draw [data-id="rider"]')
        for view in (45, 135, 225, 315):
            assert page.inner_text('#degrees') == f'{view}°'
            live = page.inner_html('#draw')
            svg = export('svg').decode()
            png = export('png')
            assert page.inner_html('#draw') == live
            root = ET.fromstring(svg)
            defs, = root.findall('./{*}defs')
            ids = {n.get('id') for n in defs.iter()}
            assert all(n.get('href')[1:] in ids for n in root.findall('.//{*}use'))
            units = root.findall('./{*}g[@class="unit"]')
            assert [u.attrib for u in units] == [u.attrib for u in ET.fromstring('<svg>'+live+'</svg>') if u.get('class') == 'unit']
            order = [u.get('data-id') for u in units]
            assert [k for k in order if k in ('stop', 'rider')] == ['stop', 'rider', 'stop']
            refs = {u.get('data-id'): u[0].get('href') for u in units}
            assert refs['a'] and refs['a'] == refs['b']
            assert refs['c'] and refs['c'] == refs['d'] and refs['a'] != refs['c']
            assert refs['wide'] is None and refs['turned'] is None
            # Reuse the original placements to render the unshared baseline.
            # Compare full-resolution RGBA in Chrome, including all overlapping layers.
            hashes = page.evaluate("""async ([svg,png])=>{
                const inline=svg.slice(0,svg.lastIndexOf('</defs>')+7)+document.getElementById('draw').innerHTML+'</svg>'
                async function raster(url){
                    const img=new Image()
                    img.src=url
                    await img.decode()
                    const c=document.createElement('canvas')
                    c.width=img.width;c.height=img.height
                    const ctx=c.getContext('2d')
                    ctx.drawImage(img,0,0)
                    const pixels=ctx.getImageData(0,0,c.width,c.height).data
                    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))].join()
                }
                const url=text=>URL.createObjectURL(new Blob([text],{type:'image/svg+xml'}))
                const before=url(inline),after=url(svg)
                try{return [await raster(before),await raster(after),await raster('data:image/png;base64,'+png)]}
                finally{URL.revokeObjectURL(before);URL.revokeObjectURL(after)}
            }""", [svg, base64.b64encode(png).decode()])
            assert len(set(hashes)) == 1, (view, hashes)
            page.click('#chooseView')
            page.click(f'#paletteDirections [data-angle="{(view + 90) % 360}"]')
        assert not errors, errors
        print('PASS ·', entry, '· four views, custom ink, dimensions, passenger order, identical SVG and PNG pixels')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        # Compare exact RGBA values with one rasterizer across all canvases.
        # The editor and the inline reference must use the same backend.
        args = [] if '--browser-defaults' in sys.argv else ['--disable-accelerated-2d-canvas']
        chrome = pw.chromium.launch(channel='chrome', headless=True, args=args)
        try:
            check(chrome, 'index.html')
            if '--index' not in sys.argv:
                check(chrome, 'Open-Urban-Atlas.html')
        finally:
            chrome.close()
