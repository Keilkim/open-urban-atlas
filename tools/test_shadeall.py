"""Whatever stands takes the shadow of the house beside it: every item of the shelves, mountains, high lots,
footbridges, river walls. On the screen, while the view turns, by hand, at night and in every file."""
import io
import json
from xml.etree import ElementTree

from PIL import Image
from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, upload
from test_massing import pixels
from test_wallshade import file

HEAD = """([empty,q])=>{
  const list=[],put=(id,code,x,y,r=0,options={},z=0)=>{const {version,sha256}=ATLAS.items[code],o={...Recipes.create(id,code,x,y,r,0,options),version,sha256};if(z)o.position=[x,y,z];list.push(o);return o}
  const office=(id,x,y,w,d,floors)=>q.houses!==false&&put(id,AtlasLots.types.office.code,x,y,0,AtlasLots.preset('office',{frontage:'none',widthMm:w,depthMm:d,floors}))
"""
TAIL = """
  return {...empty,...AtlasInks.preset(q.ink||'diagram'),view:q.view||45,objects:list,environment:{time:0,sunX:-60,sunY:-8,shadow:60,lamps:0,windows:0,tint:26,...q.light}}
}"""
# Everything of the shelves that is higher than a step, in rows behind a long high house.
SHELF = HEAD + """
  for(const i of [-1,0,1])office('high'+(i+1),-20000,i*36000,16000,36000,24)
  const own=c=>/^(road|sidewalk|curb|crossing|drainage|micro_detail|landmark|kit|water)\\./.test(c)||c==='landscape.mountain'
  const all=Object.entries(ATLAS.items).filter(([c,i])=>!own(c)&&i.views&&i.design.dimensions[2]>300&&(i.design.dimensions[0]>7800)===q.large)
  let x=0,y=-25000,deep=0
  for(const [code,item] of all){
    const [w,d]=item.design.dimensions,long=Math.max(w,1200)+900,side=Math.max(d,1200)+900
    if(y+side>25000){y=-25000;x+=deep+400;deep=0}
    put(code.replace(/[._]/g,'-'),code,x+long/2-6000,y+side/2,0)
    y+=side;deep=Math.max(deep,long)
  }
""" + TAIL
# The other things that stand: a hill, a high lot with a tree and a person, a footbridge, a river with its walls,
# a person on a bench, a sign on the back of a house and an open ground floor.
PLACE = HEAD + """
  office('high',-30000,-14000,12000,20000,16)
  office('high2',-30000,24000,12000,16000,7)
  put('hill','landscape.mountain',-9000,-20000,0,{widthMm:24000,depthMm:18000})
  put('lot','sidewalk.paving',-8000,2000).options={site:true,walkHeightMm:3000,lengthMm:12000,walkWidthMm:12000}
  put('kerb','sidewalk.paving',-8000,-5500,0,{repeat:4})
  put('tree','landscape.zelkova',-10000,2000,0,{},3000)
  put('walker','people.walking',-4000,-2600,0,{},3000)
  put('river',AtlasStreams.code,0,30000,0,{widthMm:24000,depthMm:16000})
  put('bridge',AtlasOverpass.code,14000,-6000,0,{})
  put('car','vehicle.car',14000,-3000,90)
  for(let i=0;i<(q.many||0);i++)put('far'+i,'street_furniture.bollard',30000+i%20*600,40000+Math.floor(i/20)*600)
""" + TAIL
# How much of the picture of a thing its shade fills, by the boxes round both.
FILLED = """()=>Object.fromEntries([...draw.querySelectorAll(':scope>.unit')].map(n=>{
  const shade=n.querySelector('.wallshade'),use=n.querySelector('use')
  if(!use)return [n.dataset.id,null]
  const a=use.getBBox(),b=shade?.getBBox(),d=shade?[...shade.children].map(q=>q.getAttribute('d')).join(''):''
  return [n.dataset.id,[b?Math.min(1,b.width/a.width)*Math.min(1,b.height/a.height):0,d.length]]
}))"""


# Places of the window where a thing is seen, inside its shade and beside it.
SPOTS = """id=>{
  // The pieces of a hill, a river or a bridge are drawings of their own.
  const out=[[],[]],all=[...draw.querySelectorAll(':scope>[data-id="'+id+'"]')],paths=all.flatMap(n=>[...n.querySelectorAll('.wallshade path')]).map(p=>[p,p.getScreenCTM().inverse()])
  for(const n of all){
    if(!n.querySelector('.wallshade'))continue
    const b=n.getBoundingClientRect()
    for(let i=1;i<24;i++)for(let j=1;j<24;j++){
      const x=b.x+b.width*i/24,y=b.y+b.height*j/24
      if(document.elementFromPoint(x,y)?.closest('#draw>[data-id]')!==n)continue
      const near=[[0,0],[3,0],[-3,0],[0,3],[0,-3]].map(([u,v])=>paths.some(([p,m])=>p.isPointInFill(new DOMPoint(x+u,y+v).matrixTransform(m))))
      if(near.every(q=>q===near[0]))out[near[0]?0:1].push([x,y])
    }
  }
  return out
}"""
STANDING = ('hill', 'lot', 'river', 'bridge', 'car', 'walker')
ALL = "()=>Object.fromEntries([...new Set([...draw.querySelectorAll(':scope>[data-id]')].map(n=>n.dataset.id))].map(id=>[id,[...draw.querySelectorAll(':scope>[data-id=\"'+id+'\"] .wallshade path')].map(q=>q.getAttribute('d')).join()]))"
TOGGLE = "off=>document.querySelectorAll('#draw .wallshade').forEach(q=>q.style.display=off?'none':'')"


def load(p, empty, make, wait, **q):
    upload(p, '#sceneFile', 'shade.json', json.dumps(p.evaluate(make, [empty, q])).encode())
    p.wait_for_selector(f'#draw>[data-id="{wait}"]', state='attached')
    p.wait_for_timeout(250)


def change(p, spots):
    """How much darker places of the window are with the shade than without it."""
    seen = pixels(p, spots)
    p.evaluate(TOGGLE, True)
    bare = pixels(p, spots)
    p.evaluate(TOGGLE, False)
    return [sum(b) - sum(a) for a, b in zip(seen, bare)]


def shelves(chrome):
    """Everything of the shelves behind a row of high houses lies in their shadow, seen from the front and the back."""
    v = View(chrome, (ROOT / 'index.html').as_uri())
    p = v.page
    p.click('#blank')
    empty, count = save(p), 0
    for large, view in ((False, 45), (False, 225), (True, 45), (True, 135)):
        load(p, empty, SHELF, 'building-office' if large else 'vehicle-car', large=large, view=view)
        found = {k: q for k, q in p.evaluate(FILLED).items() if not k.startswith('high') and k != 'utility-wire'}
        poor = {k: q for k, q in found.items() if not q or q[0] < .7}
        print('shelf', 'large' if large else 'small', view, len(found), 'things, least filled', min(q[0] for q in found.values()), flush=True)
        assert len(found) >= (9 if large else 70), len(found)
        assert not poor, (view, poor)
        v.sound()
        count += len(found) if view == 45 else 0
    assert not v.errors, v.errors
    p.close()
    return count


def places(chrome):
    v = View(chrome, (ROOT / 'index.html').as_uri())
    p = v.page
    p.click('#blank')
    empty = save(p)
    # Without the houses nothing is shaded but what lies behind another thing of its own.
    load(p, empty, PLACE, 'hill', houses=False, view=135)
    alone = p.evaluate(ALL)
    assert not alone['hill'], alone['hill']
    for ink in ('diagram', 'original', 'mono'):
        load(p, empty, PLACE, 'high', ink=ink, view=135)
        p.keyboard.press('0')
        p.wait_for_timeout(350)
        v.sound()
        shade = p.evaluate(ALL)
        for id in STANDING:
            assert shade[id] and shade[id] != alone[id], (ink, id, 'takes no shade from the houses')
            if id == 'walker':  # a few pixels wide in this picture
                continue
            inside, beside = p.evaluate(SPOTS, id)
            dim, plain = change(p, inside), change(p, beside)
            print(ink, id, 'in the shade', len(dim), 'places, middle', sorted(dim)[len(dim) // 2] if dim else None, '· beside it', len(plain), max(plain, default=0), flush=True)
            assert len(dim) > 3 and sorted(dim)[len(dim) // 2] > 40, (ink, id, dim)
            # Between the bars of a rail the shade of what stands behind it is seen.
            assert sum(n > 6 for n in plain) <= len(plain) * .02, (ink, id, plain)
    # By hand: the shade on the hill, the lot and the bridge follows the house, and comes back with undo.
    load(p, empty, PLACE, 'high', view=135)
    p.keyboard.press('0')
    p.wait_for_timeout(350)
    before, high = p.evaluate(ALL), v.pixel(-24000, -14000, 30000)
    assert p.evaluate("([x,y])=>document.elementFromPoint(x,y).closest('.unit')?.dataset.id", high) == 'high'
    p.mouse.move(*high)
    p.mouse.down()
    p.mouse.move(high[0] - 30, high[1] + 10, steps=4)
    p.mouse.move(high[0] - 170, high[1] + 60, steps=8)
    held = p.evaluate(ALL)
    assert held['hill'] != before['hill'], 'the shade stays behind while the house is in the hand'
    p.mouse.up()
    p.wait_for_timeout(300)
    assert p.evaluate(ALL)['hill'] == held['hill']
    p.keyboard.press('ControlOrMeta+z')
    p.wait_for_timeout(400)
    assert p.evaluate(ALL) == before, 'undo does not bring the shade back'
    # A press on the shade is a press on the thing below it.
    for id in ('hill', 'lot', 'car'):
        spot = p.evaluate(SPOTS, id)[0]
        p.mouse.click(*spot[len(spot) // 2])
        p.wait_for_function("id=>draw.querySelector('.unit.selected')?.dataset.id===id||document.querySelector('#inspector')?.dataset.code===(id==='hill'?'landscape.mountain':id==='car'?'vehicle.car':'sidewalk.paving')", arg=id)
        p.keyboard.press('Escape')
    # Files: the drawing itself, the picture, and a saved scene that knows nothing of it.
    svg = ElementTree.fromstring(file(p, '#svgOut'))
    drawn = sum(q.get('class') == 'wallshade' and len(q) > 0 for q in svg.iter())
    assert drawn == p.evaluate("()=>[...draw.querySelectorAll('.wallshade')].filter(n=>n.children.length).length"), drawn
    shaded = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
    assert 'wallshade' not in json.dumps(save(p))
    # Weaker at night, and without shadows there is none.
    strength = "()=>Math.max(0,...[...draw.querySelectorAll('.wallshade path')].map(q=>+q.getAttribute('opacity')))"
    day = p.evaluate(strength)
    load(p, empty, PLACE, 'high', view=135, light=dict(time=100, lamps=92, windows=88))
    assert 0 < p.evaluate(strength) < day * .5
    load(p, empty, PLACE, 'high', view=135, light=dict(shadow=0))
    assert not p.locator('#draw .wallshade').count()
    plain = Image.open(io.BytesIO(file(p, '#pngOut'))).convert('L')
    assert sum(shaded.histogram()[:190]) > sum(plain.histogram()[:190]), 'the picture has no shade'
    # A large scene is drawn with simple shapes while the view turns. They lie in the same shade.
    held = {}
    for shadow in (60, 0):
        load(p, empty, PLACE, 'high', view=135, many=260, light=dict(shadow=shadow))
        p.keyboard.press('0')
        p.wait_for_timeout(350)
        v.turn(-60, 0, 'right', (690, 420), release=False)
        p.wait_for_timeout(150)
        assert p.evaluate("()=>!document.getElementById('masses').hidden"), 'the scene is not large enough for the simple shapes'
        spots = v.spots([(x, -13000, 2500) for x in range(-18000, 1, 3000)] + [(x, -4000, z) for x in (-12000, -6000) for z in (800, 1700)] + [(14000 + x, -3000, 1500) for x in (-300, 300)])
        held[shadow] = pixels(p, spots)
        p.mouse.up(button='right')
        v.rests(int(p.evaluate("()=>document.getElementById('viewHeading').value")))
    dim = [sum(b) - sum(a) for a, b in zip(held[60], held[0])]
    print('while turning: hill', dim[:7], 'lot', dim[7:11], 'car', dim[11:], flush=True)
    assert sorted(dim[:7])[3] > 100 and min(dim[7:]) > 40, dim
    assert not v.errors, v.errors
    p.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        count = shelves(chrome)
        places(chrome)
        chrome.close()
        print(f'PASS · {count} things of the shelves, mountains, high lots, river walls and footbridges take shade, by hand, at night, in files and while turning')
