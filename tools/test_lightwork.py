"""What a step of the hand costs in the page: a thing that comes to the front does not take everything else out of the
drawing, and nothing is measured for a bar that is not there. What is seen is the drawing of a freshly opened file."""
import json
import sys

from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, upload

LOTS = [[f'lot{i}', 'sidewalk.paving', i % 4 * 16000, i // 4 * 14000, 0,
         dict(site=True, pavingGroup=f'g{i}', lengthMm=12000, walkWidthMm=9000, walkHeightMm=1000 + i % 3 * 1000)] for i in range(12)]
HOUSES = [[f'villa{i}', 'building.villa', i % 4 * 16000 - 1000, i // 4 * 14000, 1000 + i % 3 * 1000,
           dict(buildingType='piloti', widthMm=9000, depthMm=7000, floors=3)] for i in range(12)]
TREES = [[f'tree{i}', 'landscape.zelkova', i % 8 * 8000, i // 8 * 14000 + 7000, 0, {}] for i in range(24)]
CAR = ['car', 'vehicle.car', -14000, -14000, 0, {}]
WATCH = """()=>{
  window.moved=[];window.measured=0
  new MutationObserver(list=>{for(const m of list)for(const n of m.addedNodes)if(n.dataset?.id)moved.push(n.dataset.id)}).observe(draw,{childList:true,subtree:true})
  const hint=document.getElementById('hint'),own=hint.getBoundingClientRect
  hint.getBoundingClientRect=()=>{measured++;return own.call(hint)}
}"""
# Of every part its owner, what it shows and where, from the back to the front, and all shadows.
SEEN = """()=>[...draw.querySelectorAll('[data-id]')].filter(n=>n.dataset.id!=='car').map(n=>n.dataset.id+' '+n.getAttribute('transform')+' '+n.innerHTML.length).concat(
  [...draw.querySelectorAll('[data-cast],.shadow,[class*=cast]')].map(n=>n.innerHTML))"""


def check(browser, url):
    v = View(browser, url)
    p, rows = v.page, LOTS + HOUSES + TREES + [CAR]
    data = p.evaluate("""rows=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,objects:rows.map(([id,code,x,y,z,options])=>{
      const {version,sha256}=ATLAS.items[code]
      return {...Recipes.create(id,code,x,y,0,z,options),version,sha256}
    })})""", rows)
    upload(p, '#sceneFile', 'work.json', json.dumps(data).encode())
    p.wait_for_selector('#draw [data-id=car]')
    v.rests(45)
    p.click('#fit')
    at = p.evaluate("()=>{const r=draw.querySelector('[data-id=car]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    p.mouse.move(*at)
    p.mouse.down()
    p.mouse.move(at[0], at[1] + 6)
    p.wait_for_function("()=>document.querySelector('.manipulating')")
    p.evaluate(WATCH)
    # From behind everything to the front of it and back again.
    end = v.pixel(52000, 40000)
    most = []
    for k in (.35, .7, 1, .6, .2, 1):
        p.evaluate('()=>{moved.length=0}')
        p.mouse.move(at[0] + (end[0] - at[0]) * k, at[1] + (end[1] - at[1]) * k)
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        most.append(p.evaluate("()=>moved.filter(id=>id!=='car').length"))
    assert max(most) <= 4, most
    assert p.evaluate('()=>measured') == 0
    p.mouse.up()
    p.wait_for_function("()=>!document.querySelector('.manipulating')")
    assert p.evaluate('()=>measured') > 0
    car = next(o for o in save(p)['objects'] if o['instanceId'] == 'car')
    assert car['position'][1] > 20000, car
    p.keyboard.press('Escape')
    order, seen = [p.evaluate(f) for f in ("()=>[...draw.querySelectorAll('[data-id]')].map(n=>n.dataset.id)", SEEN)]
    again = save(p)
    upload(p, '#sceneFile', 'other.json', json.dumps({**again, 'objects': again['objects'][:1]}).encode())
    p.wait_for_function("()=>!draw.querySelector('[data-id=car]')")
    upload(p, '#sceneFile', 'again.json', json.dumps(again).encode())
    p.wait_for_selector('#draw [data-id=car]')
    assert [p.evaluate(f) for f in ("()=>[...draw.querySelectorAll('[data-id]')].map(n=>n.dataset.id)", SEEN)] == [order, seen]
    v.sound()
    p.close()
    print('PASS', url.split('/')[-1], 'a step moves', max(most), 'other parts at most, nothing measured for a hidden bar, drawing of a fresh file')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for path in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, path if path.startswith('http') else (ROOT / path).as_uri())
        chrome.close()
