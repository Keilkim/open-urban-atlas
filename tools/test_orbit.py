"""Turn the isometric camera without changing the map, placements or edit history."""
import json
import re
from math import dist
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, download, upload


def paving_grips(p, click):
    # At 0° and 180° the width grip used to sit under the orange grip.
    # A quarter turn later the same thing happened to the length grip.
    data = p.evaluate("""()=>{
      const code='sidewalk.paving',{version,sha256}=ATLAS.items[code]
      const tile=Recipes.create('tile',code,0,0,0,0,{walkWidthMm:1800,walkHeightMm:150})
      return {...ATLAS.scene,view:45,viewOffsetDeg:-45,objects:[{...tile,version,sha256}]}
    }""")
    upload(p, '#sceneFile', 'tile.json', json.dumps(data).encode())
    click('#draw [data-id="tile"]')
    expect(p.locator('#highlight [data-grip]')).to_have_count(5)
    hidden = p.evaluate("""()=>{
      const result=[]
      for(let i=0;i<24;i++){
        for(const grip of document.querySelectorAll('#highlight [data-grip]')){
          const {x,y,width,height}=grip.getBoundingClientRect()
          if(document.elementFromPoint(x+width/2,y+height/2)?.closest('[data-grip]')!==grip)
            result.push([degrees.textContent,grip.dataset.grip,grip.dataset.side])
        }
        document.querySelector('.orbitRight button:last-child').click()
      }
      return result
    }""")
    assert not hidden, hidden


def check(browser, name, touch=False):
    size = dict(width=390, height=844) if touch else dict(width=1330, height=820)
    p = browser.new_page(viewport=size, is_mobile=touch, has_touch=touch, offline=True)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(8000)
    p.goto((ROOT / name).as_uri())
    click = p.tap if touch else p.click
    left_up, left_down = '.orbitLeft button:first-child', '.orbitLeft button:last-child'
    right_up, right_down = '.orbitRight button:first-child', '.orbitRight button:last-child'
    angle = p.locator('#degrees')

    def camera():
        return p.locator('#world').evaluate('''world=>{
          const m=world.getScreenCTM()
          return [m.a,m.e,m.f]
        }''')

    def point(x, y, z=0):
        return p.locator('#world').evaluate('''(world,[x,y,z])=>{
          const [a,b]=AtlasBearing.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const pt=new DOMPoint((a-b)*.8660254,(a+b)*.5-z).matrixTransform(world.getScreenCTM())
          return [pt.x,pt.y]
        }''', [x,y,z])

    original = camera()
    assert p.is_hidden('#resetView') and p.is_disabled('#undo')
    for button, view in [(left_up,60), (right_down,75), (left_down,60), (right_up,45)]:
        click(button)
        expect(angle).to_have_text(f'{view}°')
    assert dist(camera(), original) < .001
    click('#increase')
    if not touch:
        click('#pan')
        p.mouse.move(800, 400)
        p.mouse.down()
        p.mouse.move(905, 461, steps=4)
        p.mouse.up()
    before = camera()
    click(right_up)
    assert abs(camera()[0] - before[0]) < 1e-7
    assert not p.locator('#paletteDirections [aria-pressed=true]').count()
    click('#chooseView')
    click('#paletteDirections [data-angle="315"]')
    click('#resetView')
    expect(angle).to_have_text('45°')
    assert dist(camera(), before) < .001 and p.is_disabled('#undo')
    if touch:
        paving_grips(p, click)
        assert not errors, errors
        p.close()
        return

    click(right_down, modifiers=['Shift'])
    expect(angle).to_have_text('135°')
    click('#resetView')
    # A long press repeats while held. Its final click must not turn once more.
    p.locator(left_up).hover()
    p.mouse.down()
    expect(angle).not_to_have_text(re.compile('^(45|60)°$'))
    p.mouse.up()
    after_release = angle.text_content()
    p.wait_for_timeout(250)
    expect(angle).to_have_text(after_release)
    click('#resetView')

    # Check the wrap, edge-on faces, changing depth and the four exact preset stops.
    p.focus(left_up)
    p.keyboard.press('Enter')
    expect(angle).to_have_text('60°')
    assert p.evaluate("""()=>{
      const count=draw.childElementCount
      for(let i=1;i<=24;i++){
        const view=(45+15*i)%360
        const pressed=document.querySelector('#paletteDirections [aria-pressed=true]')
        if(degrees.textContent!==view+'°'||draw.childElementCount!==count||
           (view%90===45?Number(pressed?.dataset.angle)!==view:pressed)||
           /NaN|Infinity|undefined/.test(canvas.innerHTML)||
           [...draw.querySelectorAll('use')].some(u=>!document.getElementById(u.getAttribute('href').slice(1))))return false
        if(i<24)document.querySelector('.orbitRight button:last-child').click()
      }
      return true
    }""")
    assert dist(camera(), before) < .001

    walk = dict(walkWidthMm=3000, walkHeightMm=150)
    road = dict(kind='road', points=[[-16000,-6000],[16000,6000]], widthMm=7200,
                walks=dict(left=walk, right=walk), crossings=[dict(at=.65,widthMm=3000,assembly=True,signals=True)])
    data = p.evaluate("""road=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,
      objects:[],mapShapes:[road],environment:AtlasDaylight.presets.night})""", road)
    upload(p, '#sceneFile', 'orbit.json', json.dumps(data).encode())
    crossing = p.locator('#draw [data-map-crossing] path[fill="transparent"]').first
    expect(crossing).to_be_attached()
    click('#gridBtn')
    click(left_up)
    rect = crossing.bounding_box()
    assert dist([rect['x']+rect['width']/2,rect['y']+rect['height']/2],point(4800,1800,3)) < 1
    p.evaluate("pickAsset('vehicle.car')")
    p.mouse.click(*point(-8000,-3000))
    click('#pointer')
    saved = save(p)
    car, = [o for o in saved['objects'] if o['code']=='vehicle.car']
    assert dist(car['position'][:2], [-8000,-3000]) < 150
    assert saved['view'] == 45 and saved['viewOffsetDeg'] == 15
    click(right_down)
    click('#undo')
    expect(angle).to_have_text('75°')
    expect(p.locator('#draw .unit')).to_have_count(0)
    click('#redo')
    assert save(p)['objects'] == saved['objects']
    upload(p, '#sceneFile', 'turned.json', json.dumps(saved).encode())
    expect(angle).to_have_text('60°')
    assert save(p)['objects'] == saved['objects']
    click('#save')
    svg = ElementTree.fromstring(download(p, '#svgOut'))
    ids = {n.get('id') for n in svg.iter()}
    refs = {n.get('href')[1:] for n in svg.iter() if n.get('href','').startswith('#')}
    assert refs and refs <= ids
    click('#resetView')
    restored = save(p)
    assert restored['view'] == 45 and 'viewOffsetDeg' not in restored
    paving_grips(p, click)
    assert not errors, errors
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        check(chrome, 'index.html')
        check(chrome, 'Open-Urban-Atlas.html', touch=True)
        chrome.close()
        print('PASS · orbit, four presets, pan and zoom, map projection, placement, undo, JSON, SVG and touch')
