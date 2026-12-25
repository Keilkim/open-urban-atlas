"""Drag things about with an inexact hand. Whatever is let go finds its place.

First the cases a person runs into, one by one, then a long series of random drags.
Nothing may end up on ground of another kind, turn on its own, vanish or take more
than one undo step.
"""
import json
import math
import random
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ROAD, WALK, CROSSING, RAMP = 'road.straight', 'sidewalk.paving', 'crossing.assembly', 'curb.ramp'
CLEAR = """scene=>{
  // Ground of one kind that lies on ground of another, in square metres.
  const list=scene.objects.filter(o=>o.code==='road.straight'||o.code==='sidewalk.paving'),drawn=AtlasPlots.split(scene.objects)
  const parts=list.flatMap(o=>(drawn.get(o.instanceId)||[o]).map(p=>
    ({kind:o.code==='road.straight'?'road':o.options.site?'lot':'walk',along:o.rotation%180?1:0,box:AtlasConstraints.bounds(p)})))
  // A sidewalk runs the way its pieces follow each other.
  const walks=parts.filter(p=>p.kind==='walk')
  const run=({box},u)=>{
    let [lo,hi]=[box[u],box[u+2]]
    for(let more=true;more;){
      more=false
      for(const {box:b} of walks)if(Math.abs(b[1-u]-box[1-u])<2&&Math.abs(b[3-u]-box[3-u])<2&&b[u]<=hi+2&&b[u+2]>=lo-2&&(b[u]<lo||b[u+2]>hi)){
        lo=Math.min(lo,b[u]);hi=Math.max(hi,b[u+2]);more=true
      }
    }
    return hi-lo
  }
  for(const p of walks){const [x,y]=[run(p,0),run(p,1)];if(x!==y)p.along=x>y?0:1}
  const found={}
  parts.forEach((a,i)=>parts.slice(0,i).forEach(b=>{
    const kinds=[a.kind,b.kind],[p,q]=[a.box,b.box]
    // Streets cross, and a sidewalk that runs across one is drawn as two halves.
    if(kinds.includes('road')&&!kinds.includes('lot')&&a.along!==b.along)return
    const m=[0,1].map(i=>Math.max(0,Math.min(p[i+2],q[i+2])-Math.max(p[i],q[i])))
    if(m[0]*m[1]>5e4){const key=kinds.sort().join(' on ');found[key]=(found[key]||0)+m[0]*m[1]/1e6}
  }))
  return found
}"""


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    mouse, click = page.mouse, page.click
    page.goto((ROOT / 'index.html').as_uri(), timeout=40000)

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def export():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def objects():
        return export()['objects']

    def reopen(items):
        """Open a drawing of [code, x, y, rotation, options]."""
        made = page.evaluate("""items=>items.map(([code,x,y,rotation=0,options],i)=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create('t'+i,code,x,y,rotation,0,options),version,sha256}
        })""", items)
        click('#blank')
        empty = export()
        page.set_input_files('#sceneFile', dict(name='quarter.json', mimeType='application/json',
                                               buffer=json.dumps({**empty, 'objects': made}).encode()))
        page.wait_for_function('n=>document.querySelectorAll("#draw .unit").length>=n', arg=1)
        # All of it on the canvas, with some room around it.
        click('#fit')
        click('#decrease')
        opened = objects()
        assert len(opened) == len(items), page.inner_text('#hint')
        return opened

    def drag(start, end, steps=9):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=steps)
        mouse.up()

    def carry(item, to, z=0):
        """Take hold of a thing at its centre and let it go with that centre at `to`."""
        x, y, _ = item['position']
        page.keyboard.press('Escape')
        # A street or a sidewalk is chosen first. A drag without that turns to the view.
        mouse.click(*point(x, y, z))
        drag(point(x, y, z), point(*to, z))
        return objects()

    def undone(before):
        page.keyboard.press('Control+z')
        assert objects() == before, 'One undo step brings all of it back'

    def find(items, code, n=0):
        return [o for o in items if o['code'] == code][n]

    street = lambda x, y, rotation=0, repeat=5, width=7200: [ROAD, x, y, rotation, dict(repeat=repeat, roadWidthMm=width)]
    paving = lambda x, y, repeat, rotation=0: [WALK, x, y, rotation, dict(repeat=repeat, walkHeightMm=150)]
    lot = lambda x, y, repeat, group: [WALK, x, y, 0, dict(repeat=repeat, walkHeightMm=150, site=True, pavingGroup=group)]

    # A crossing that is let go in the open goes back to the nearest street, to
    # the one that is nearer to the hand if there are two, and takes its width.
    start = reopen([street(0, 0), street(0, 24000, 0, 5, 9600),
                    [CROSSING, 0, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]])
    for x, y, line, width in ((2000, 9000, 0, 7200), (-3000, 15500, 24000, 9600), (30000, 25000, 24000, 9600), (5000, -14000, 0, 7200)):
        now = find(carry(start[2], (x, y)), CROSSING)
        assert now['position'][1] == line and now['options']['roadWidthMm'] == width, [x, y, now]
        assert abs(now['position'][0] - min(x, 18000 - now['options']['widthMm'] / 2)) <= 60, [x, y, now]
        assert page.is_hidden('#obstacle')
        undone(start)
    # Two streets put end to end keep both of their crossings.
    start = reopen([street(-26000, 12000, 0, 3), [CROSSING, -17000, 12000, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)],
                    street(10800, 0, 0, 3), [CROSSING, 1900, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]])
    now = objects()
    mouse.click(*point(-31000, 12000))
    drag(point(-31000, 12000), point(-31000 + 26000 - 10800, 0))
    now = objects()
    assert now[0]['position'] == [-10800, 0, 0] and len(now) == 4 and now[2:] == start[2:], now
    assert now[1]['position'][1] == 0 and now[1]['position'][0] < -3500, now[1]
    undone(start)

    # A dropped kerb that is let go on the lot behind goes to the kerb in front of it.
    start = reopen([street(0, 0)] + [paving(0, y, 11) for y in (-5100, 5100)] +
                   [[RAMP, 0, 4650, 180, dict(widthMm=2400, walkHeightMm=150)]])
    for x, y, side in ((6000, 9500, 1), (-5000, -9000, -1), (3000, 300, 1)):
        now = find(carry(start[3], (x, y), 75), RAMP)
        assert now['position'][1] == side * 4650 and abs(now['position'][0] - x) <= 60, [x, y, now]
        undone(start)

    # A street that comes close to another one lies right beside it, wherever the
    # hand lets it go, and it never turns or lies on it.
    start = reopen([street(0, 0), street(0, 26000)])
    for y in (700, 2600, 4400, 6500, -900, -3800, -6800):
        there = carry(start[1], (0, y))
        assert there[0] == start[0] and there[1]['rotation'] == 0, there
        assert abs(there[1]['position'][1]) == 7200, [y, there[1]['position']]
        undone(start)
    # Over a lot it takes only the ground it covers, and goes on the way it ran.
    start = reopen([street(0, -20000)] + [lot(0, y, 6, 'yard') for y in range(-6000, 6001, 3000)])
    there = carry(start[0], (600, 300))
    assert there[0]['rotation'] == 0 and abs(there[0]['position'][1] - 300) < 700, there[0]
    assert not page.evaluate(CLEAR, dict(objects=there)), there
    undone(start)

    # Somebody drags things about at random in a small quarter.
    quarter = [street(0, 0, 0, 7), street(1500, 0, 90, 6)] + \
        [paving(x, y, n) for x, n in ((-13600, 7), (15100, 6)) for y in (-5100, 5100)] + \
        [lot(-13600, y, 5, 'west') for y in (8100, 11100, 14100, 17100)] + [lot(14600, y, 4, 'east') for y in (-8100, -11100, -14100)] + [
            ['building.villa', -13600, 12600, 180], ['building.house', 14600, -11600, 0], ['landscape.ginkgo', -9000, 5900],
            ['street_furniture.bench', 9200, 5700], ['vehicle.car', -12000, 1800], ['street_furniture.bin', 12500, -5600],
            [CROSSING, 12000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]]
    codes = page.evaluate('codes=>codes.filter(c=>!ATLAS.items[c])', [q[0] for q in quarter])
    assert not codes, codes
    state = reopen(quarter)
    assert not page.evaluate(CLEAR, dict(objects=state)), 'the quarter is tidy to begin with'
    same = lambda a, b: a['position'] == b['position'] and a['rotation'] == b['rotation']
    hand, moved, stayed = random.Random(25), 0, []
    for step in range(44):
        item = hand.choice(state)
        l, t, r, b = page.evaluate('o=>AtlasConstraints.bounds(o)', item)
        z = item['options'].get('walkHeightMm', 0) if item['code'] == WALK else 0
        x, y = l + (r - l) * hand.uniform(.3, .7), t + (b - t) * hand.uniform(.3, .7)
        start = point(x, y, z)
        by = [hand.uniform(-240, 240), hand.uniform(-160, 160)]
        if not (340 < start[0] < 1150 and 190 < start[1] < 820):
            click('#fit')
            click('#decrease')
            continue
        end = [min(1130, max(360, start[0] + by[0])), min(800, max(210, start[1] + by[1]))]
        page.keyboard.press('Escape')
        mouse.click(*start)
        drag(start, end)
        after = objects()
        assert page.is_hidden('#obstacle'), [step, item, page.inner_text('#obstacle')]
        found = page.evaluate(CLEAR, dict(objects=after))
        assert not found, [step, item, found]
        assert len({o['instanceId'] for o in after}) == len(after)
        was, now = ({o['instanceId']: o for o in q} for q in (state, after))
        kept = [i for i in was if i in now]
        # A car keeps to its lane, a bench faces the street, and the rest of a cut
        # sidewalk can be laid crosswise. Streets and houses never turn.
        turned = [was[i] for i in kept if was[i]['rotation'] != now[i]['rotation']]
        assert not any(o['code'] == ROAD or o['code'].startswith('building.') for o in turned), [step, item, turned]
        gone = [was[i] for i in was if i not in now]
        # What had to go is told, and a house or a street is never among it.
        assert not any(o['code'].startswith('building.') or o['code'] == ROAD for o in gone), [step, gone]
        small = [o for o in gone if o['code'] != WALK]
        assert not small or '지웠어요' in page.inner_text('#hint'), [step, small, page.inner_text('#hint')]
        if after == state:
            stayed.append(step)
        else:
            moved += 1
            if step % 3 == 0:
                undone(state)
                page.keyboard.press('Control+y')
                assert objects() == after
        state = after
    assert moved > 24 and len(stayed) <= 4, [moved, stayed]
    assert not errors, errors
    page.close()
    print(f'PASS {moved} random drags in a small quarter, crossings, dropped kerbs and streets that find their place')


if __name__ == '__main__':
    with sync_playwright() as api:
        chrome = api.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
