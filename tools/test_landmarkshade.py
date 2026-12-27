"""Landmarks take and give shade on walls and roofs: on the screen, by hand, at night and in every file."""
import io
import json
from xml.etree import ElementTree

from PIL import Image
from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, upload
from test_wallshade import SHADE, dark, file

SCENE = """([empty,code,near,ink,view,light])=>{
  const list=[],put=(id,code,x,y,options={})=>{const {version,sha256}=ATLAS.items[code];list.push({...Recipes.create(id,code,x,y,0,0,options),version,sha256})}
  const [w,,h]=ATLAS.items[code].design.dimensions
  put('mark',code,0,0)
  if(near)put('high',AtlasLots.types.office.code,-w/2-9000,0,AtlasLots.preset('office',{frontage:'none',widthMm:12000,depthMm:16000,floors:Math.min(20,Math.max(9,Math.round(h/6000)))}))
  return {...empty,...AtlasInks.preset(ink),view,objects:list,environment:{time:0,sunX:-60,sunY:-15,shadow:60,lamps:0,windows:0,tint:26,...light}}
}"""


def load(p, empty, code, near=True, ink='diagram', view=45, **light):
    upload(p, '#sceneFile', 'mark.json', json.dumps(p.evaluate(SCENE, [empty, code, near, ink, view, light])).encode())
    p.wait_for_selector('#draw>[data-id=mark]', state='attached')
    p.wait_for_timeout(200)


if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        v = View(chrome, (ROOT / 'index.html').as_uri())
        p = v.page
        p.click('#blank')
        empty = save(p)
        codes = p.evaluate("()=>Object.keys(ATLAS.items).filter(c=>c.startsWith('landmark.'))")
        assert len(codes) == 9, codes
        for i, code in enumerate(codes):
            # Seen from the side of the house, where its shadow meets the wall.
            view = (225, 315)[i % 2]
            load(p, empty, code, near=False, view=view)
            alone = p.evaluate(SHADE, 'mark')
            load(p, empty, code, view=view)
            beside = p.evaluate(SHADE, 'mark')
            print(code, 'shade alone', sum(len(q[1]) for q in alone or []), 'beside a house', sum(len(q[1]) for q in beside or []), flush=True)
            assert beside and beside != alone, code + ' takes no shade from the next house'
        # The low roof of the trade tower lies in the shadow of the house beside it, and in the sun without it.
        code = 'landmark.trade_tower'
        spots = [(-29000, y, 12000) for y in (3500, 5000, 6500)]
        for ink in ('diagram', 'original', 'mono'):
            load(p, empty, code, ink=ink, view=315)
            found = dark(v, spots)
            load(p, empty, code, near=False, ink=ink, view=315)
            alone = dark(v, spots)
            print(ink, 'low roof beside the house', found, 'alone', alone, flush=True)
            assert min(found) > 60 and max(alone) == 0, (ink, found, alone)
        # By hand: the shade follows while the high house moves, and comes back with undo.
        code = 'landmark.gwanghwamun'
        w, d, h = p.evaluate("c=>ATLAS.items[c].design.dimensions", code)
        load(p, empty, code)
        before, high = p.evaluate(SHADE, 'mark'), v.pixel(-w / 2 - 9000, 8000, 12000)
        p.mouse.move(*high)
        p.mouse.down()
        p.mouse.move(high[0] - 40, high[1] - 10, steps=4)
        p.mouse.move(high[0] - 260, high[1] - 130, steps=8)
        held = p.evaluate(SHADE, 'mark')
        assert held != before, 'the shade stays behind while the house is in the hand'
        p.mouse.up()
        p.wait_for_timeout(300)
        assert p.evaluate(SHADE, 'mark') != before
        p.keyboard.press('ControlOrMeta+z')
        p.wait_for_timeout(400)
        assert p.evaluate(SHADE, 'mark') == before, 'undo does not bring the shade back'
        # A press on the shaded roof is a press on the landmark.
        at = v.pixel(0, d * .2, h * .8)
        assert p.evaluate("([x,y])=>document.elementFromPoint(x,y).closest('.unit')?.dataset.id", at) == 'mark'
        p.mouse.click(*at)
        p.wait_for_function("c=>document.querySelector('#inspector')?.dataset.code===c", arg=code)
        p.keyboard.press('Escape')
        # The other way round: the landmark shades the house behind it, on the ground and up its walls.
        load(p, empty, code, sunX=60, sunY=15)
        lit = p.evaluate(SHADE, 'high')
        load(p, empty, code, sunX=-60, sunY=-15)
        assert p.evaluate(SHADE, 'high') != lit
        # Files: the drawing itself, the picture, and a saved scene that knows nothing of it.
        svg = ElementTree.fromstring(file(p, '#svgOut'))
        shades = [q for q in svg.iter() if q.get('class') == 'wallshade']
        assert len(shades) == 2 and all(len(q) for q in shades), len(shades)
        shaded = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
        assert 'wallshade' not in json.dumps(save(p))
        # Weaker at night, and without shadows there is none.
        load(p, empty, code, time=100, lamps=92, windows=88)
        assert max(q[0] for q in p.evaluate(SHADE, 'mark')) < max(q[0] for q in before) * .5
        load(p, empty, code, shadow=0)
        assert not p.locator('#draw .wallshade').count()
        plain = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
        assert sum(shaded.histogram()[:190]) > sum(plain.histogram()[:190]), 'the picture has no shade'
        assert not v.errors, v.errors
        chrome.close()
        print('PASS · nine landmarks take and give shade on walls and roofs, by hand, at night and in files')
