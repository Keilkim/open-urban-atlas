"""A shadow falls on every ground: forecourts, parking, paved yards, play mats and lawns, also on a raised lot."""
import json

from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, upload
from test_massing import pixels

# The sun behind the house throws its shadow over the forecourt, the sun in front of it away from there.
BEHIND, BEFORE = -60, 60
SCENE = """([empty,kind,front,z,view,sunY,shadow])=>{
  const L=AtlasLots,o=L.preset(kind,{frontage:front}),list=[]
  const put=(id,code,x,y,options={},high=0)=>{const r=Recipes.create(id,code,x,y,0,0,options);r.position[2]=high
    const {version,sha256}=ATLAS.items[code];list.push({...r,version,sha256})}
  if(z)put('lot','sidewalk.paving',0,0,{site:true,lengthMm:o.widthMm+8000,walkWidthMm:o.depthMm+2*(o.frontDepthMm||0)+8000,walkHeightMm:z,pavingGroup:'lot'})
  put('house',L.types[kind].code,0,0,o,z)
  if(kind==='retail'&&front==='none')put('lawn','landscape.grass',0,o.depthMm/2+2500)
  return {scene:{...empty,...AtlasInks.preset('diagram'),view,objects:list,environment:{time:0,sunX:0,sunY,shadow,lamps:0,windows:0,tint:26}},
    size:[o.widthMm,o.depthMm,o.frontDepthMm||0],
    // Soft floors under the swings and the slide: thin boxes on the ground.
    mats:L.isPublic(kind)?AtlasCivic.boxes(AtlasBuildings.spec(o)).filter(q=>q.z===0&&q.h<=60).map(q=>[q.x,q.y,q.w,q.d]):[]}
}"""


def shaded(v, empty, case, view, sun, places):
    """Which of the places are darker than without the shadows, in the same view."""
    p = v.page
    made = p.evaluate(SCENE, [empty, *case, view, sun, 60])
    upload(p, '#sceneFile', 'ground.json', json.dumps(made['scene']).encode())
    p.wait_for_selector('#draw>[data-id=house]', state='attached')
    p.wait_for_timeout(200)
    spots = v.spots([[*q, case[2]] for q in places(*made['size'], made['mats'])])
    # While a street is drawn on a map, houses grow pale and flat ground does not. A forecourt goes with its house.
    assert not p.locator('#draw [data-id=house][data-flat]').count()
    lit = pixels(p, spots)
    assert p.evaluate("()=>{const all=document.querySelectorAll('#draw [data-shadow]');all.forEach(q=>q.style.display='none');return all.length}")
    return [sum(b) - sum(a) > 30 for a, b in zip(lit, pixels(p, spots))]


def forecourt(w, d, f, mats):
    return [(w * x / 20, d / 2 + f * y / 8) for x in range(-6, 7) for y in range(1, 8)]


def lawn(w, d, f, mats):
    return [(x * 200, d / 2 + 2500 + y * 150) for x in range(-3, 4) for y in range(-3, 4)]


def mat(w, d, f, mats):
    """The side of a soft floor that is next to the house."""
    assert mats
    return [(x + a * u / 10, y - b / 2 + 150 + 100 * v) for x, y, a, b in mats for u in range(-4, 5) for v in range(4)]


# kind, frontage, height of the lot; where to look; from which sides the front is seen; the least share in the shadow.
# The shadow of a kindergarten ends on its play mats, and the slide hides a part of them.
CASES = [
    (('retail', 'parking', 0), forecourt, (45, 315), .75),
    (('officetel', 'garage', 0), forecourt, (45,), .75),
    (('apartment', 'parking', 0), forecourt, (45,), .75),
    (('retail', 'drive', 1500), forecourt, (45, 315), .75),
    (('post_office', 'yard', 0), forecourt, (45, 315), .75),
    (('community_center', 'parking', 1500), forecourt, (45,), .75),
    (('retail', 'none', 0), lawn, (45, 315), .75),
    (('kindergarten', 'none', 0), mat, (45, 315), .4),
]

if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        v = View(chrome, (ROOT / 'index.html').as_uri())
        v.page.click('#blank')
        empty, wrong = save(v.page), []
        for case, places, views, least in CASES:
            for view in views:
                dark = [sum(q) / len(q) for q in (shaded(v, empty, case, view, sun, places) for sun in (BEHIND, BEFORE))]
                print(case, places.__name__, view, 'in the shadow %.2f, in the sun %.2f' % tuple(dark), flush=True)
                # In the sun only the swings and the slide throw a little shadow.
                if dark[0] < least or dark[1] > (.1 if places is mat else 0):
                    wrong.append((case, view, dark))
        assert not wrong, wrong
        assert not v.errors, v.errors
        chrome.close()
        print('PASS · shadows fall on forecourts, parking, yards and lawns, level and raised, and nowhere in the sun')
