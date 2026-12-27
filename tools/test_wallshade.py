"""A tall house shades the walls and the roof of the next one: on the screen, by hand, at night and in every file."""
import io
import json
from xml.etree import ElementTree

from PIL import Image
from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, download, upload
from test_massing import pixels

SCENE = """([empty,at,ink,view,light])=>{
  const list=[],put=(id,code,x,y,options={})=>{const {version,sha256}=ATLAS.items[code];list.push({...Recipes.create(id,code,x,y,0,0,options),version,sha256})}
  const house=(id,kind,x,y,q)=>put(id,AtlasLots.types[kind].code,x,y,AtlasLots.preset(kind,{frontage:'none',...q}))
  house('low','retail',0,0,{widthMm:14000,depthMm:9000,floors:2})
  if(at!==null)house('high','office',at,0,{widthMm:12000,depthMm:12000,floors:9})
  return {...empty,...AtlasInks.preset(ink),view,objects:list,environment:{time:0,sunX:-60,sunY:-25,shadow:60,lamps:0,windows:0,tint:26,...light}}
}"""
SHADE = "id=>{const n=document.querySelector('#draw>[data-id=\"'+id+'\"]>.wallshade');return n&&[...n.children].map(q=>[+q.getAttribute('opacity'),q.getAttribute('d')])}"


def load(p, empty, at=-14500, ink='diagram', view=45, **light):
    upload(p, '#sceneFile', 'wall.json', json.dumps(p.evaluate(SCENE, [empty, at, ink, view, light])).encode())
    p.wait_for_selector('#draw>[data-id=low]', state='attached')
    p.wait_for_timeout(200)


def file(p, kind):
    if not p.locator(kind).is_visible():
        p.click('#save')
    return download(p, kind)


def dark(v, places):
    """How much darker places on the building are with the shade than without it."""
    p, spots = v.page, v.spots(places)
    seen = pixels(p, spots)
    p.evaluate("()=>document.querySelectorAll('#draw .wallshade').forEach(q=>q.style.display='none')")
    bare = pixels(p, spots)
    p.evaluate("()=>document.querySelectorAll('#draw .wallshade').forEach(q=>q.style.display='')")
    return [sum(b) - sum(a) for a, b in zip(seen, bare)]


if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        v = View(chrome, (ROOT / 'index.html').as_uri())
        p = v.page
        p.click('#blank')
        empty = save(p)
        # The roof of the low house next to the high one, and its far end in the sun.
        roof = p.evaluate("()=>AtlasBuildings.height(AtlasLots.preset('retail',{widthMm:14000,depthMm:9000,floors:2}))")
        near, far = [(x, y, roof) for x in (-6500, -5800) for y in (-1500, 0, 1500)], (6500, -4000, roof)
        for ink in ('diagram', 'original', 'mono'):
            for view in (45, 135):
                load(p, empty, ink=ink, view=view)
                found = dark(v, near)
                print(ink, view, 'roof beside the high house', found, flush=True)
                assert min(found) > 60, (ink, view, found)
                load(p, empty, at=None, ink=ink, view=view)
                alone = dark(v, near)
                assert max(alone) == 0, (ink, view, alone)
        # By hand: the shade follows while the high house moves, and comes back with undo.
        load(p, empty)
        before, high = p.evaluate(SHADE, 'low'), v.pixel(-14500, 6000, 9000)
        p.mouse.move(*high)
        p.mouse.down()
        p.mouse.move(high[0] - 40, high[1] - 10, steps=4)
        p.mouse.move(high[0] - 330, high[1] - 200, steps=8)
        held = p.evaluate(SHADE, 'low')
        assert held != before, 'the shade stays behind while the house is in the hand'
        p.mouse.up()
        p.wait_for_timeout(300)
        away = p.evaluate(SHADE, 'low')
        assert away != before
        p.keyboard.press('ControlOrMeta+z')
        p.wait_for_timeout(400)
        assert p.evaluate(SHADE, 'low') == before, 'undo does not bring the shade back'
        # A press on a shaded wall is a press on the house.
        p.mouse.click(*v.pixel(-6200, 0, roof))
        p.wait_for_function("()=>document.querySelector('#inspector')?.dataset.code==='building.commercial'")
        assert p.evaluate("([x,y])=>document.elementFromPoint(x,y).closest('.unit')?.dataset.id", v.pixel(-6200, 0, roof)) == 'low'
        p.keyboard.press('Escape')
        # Files: the drawing itself, the picture, and a saved scene that knows nothing of it.
        svg = ElementTree.fromstring(file(p, '#svgOut'))
        shades = [q for q in svg.iter() if q.get('class') == 'wallshade']
        assert len(shades) == 2 and all(len(q) for q in shades), len(shades)
        assert not any(q.tag.endswith(('mask', 'clipPath')) for s in shades for q in s.iter())
        shaded = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
        assert 'wallshade' not in json.dumps(save(p))
        # Lit windows shine through at night, and without shadows there is none.
        load(p, empty, time=100, lamps=92, windows=88, shadow=60)
        night = p.evaluate(SHADE, 'low')
        assert max(q[0] for q in night) < max(q[0] for q in before) * .5, (night[0][0], before[0][0])
        load(p, empty, shadow=0)
        assert not p.locator('#draw .wallshade').count()
        plain = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
        assert sum(shaded.histogram()[:190]) > sum(plain.histogram()[:190]), 'the picture has no shade'
        assert not v.errors, v.errors
        chrome.close()
        print('PASS · walls and roofs take the shadow of the next house, by hand, at night and in files')
