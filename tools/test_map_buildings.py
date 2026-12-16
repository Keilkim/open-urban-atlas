"""Check angled catalogue buildings, attached signs and compound fixtures in Chrome."""
import json
from math import cos, radians, sin
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, download, upload


def run(browser, url):
    page = browser.new_page(viewport=dict(width=1440, height=960), offline=url.startswith('file:'))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(8000)
    page.goto(url)
    click = page.click

    def scene(kind):
        return page.evaluate("""type=>{
          const code=AtlasLots.types[type].code,{version,sha256}=ATLAS.items[code]
          const options={...AtlasLots.preset(type),mapAngleDeg:22.63}
          const item={...Recipes.create('building',code,100,100,0,0,options),version,sha256}
          return {...ATLAS.scene,...AtlasInks.preset('diagram'),mapSource:'OpenStreetMap',view:45,objects:[item],
            mapShapes:[{kind:'road',points:[[-20000,23000],[9000,35000]],widthMm:6000}]}
        }""", kind)

    def load(doc):
        click('#blank')
        upload(page, '#sceneFile', 'test.json', json.dumps(doc).encode())
        page.wait_for_selector('#draw .unit[data-id="building"]')

    def point(x, y, z):
        # Project a known local contact without borrowing the editor's transform.
        angle = radians(22.63)
        u = x*cos(angle) - y*sin(angle) + 100
        v = x*sin(angle) + y*cos(angle) + 100
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const pt=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(node.getScreenCTM())
          return [pt.x,pt.y]
        }""", [u, v, z])

    def native():
        return [o for o in save(page)['objects'] if 'mapPreset' not in o['options']]

    def export(view):
        click('#save')
        svg = ElementTree.fromstring(download(page, '#svgOut'))
        ids = {'#' + el.attrib['id'] for el in svg.iter() if 'id' in el.attrib}
        assert all(el.attrib['href'] in ids for el in svg.iter() if 'href' in el.attrib)
        assert any(f'{view + 22}_63' in ref for ref in ids)

    try:
        load(scene('complex'))
        page.mouse.click(*point(-13500, -2880, 15500))
        click('#editCompound')
        for _ in range(4):
            click('#compoundView')
            assert page.locator('#compoundMap [data-code] use').count() > 0
        page.fill('#compoundFloors', '16')
        page.press('#compoundFloors', 'Enter')
        click('#compoundApply')
        options = native()[0]['options']
        assert options['mapAngleDeg'] == 22.63
        assert options['compound']['blocks'][0]['floors'] == 16
        click('[data-quick-sky=night]')
        for view in (135, 225, 315, 45):
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{view}"]')
            export(view)

        load(scene('retail'))
        page.evaluate("pickAsset('signage.store')")
        page.mouse.click(*point(0, 3000, 3200))
        click('#pointer')
        out = native()
        assert len(out) == 2 and out[-1]['code'] == 'signage.store', out
        sign = out[-1]['options']
        assert sign['mapAngleDeg'] == 22.63
        assert sign['mount']['id'] == 'building' and sign['mount']['face'] == 0
        export(45)
        load(save(page))
        assert native() == out
        assert not errors, errors
        print('PASS · angled compound editing, 4 night exports and storefront sign round trip')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as chrome:
            run(chrome, (ROOT / 'index.html').as_uri())
