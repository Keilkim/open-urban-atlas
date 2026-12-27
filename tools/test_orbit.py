"""Turn the isometric camera without changing the map, placements or edit history."""
import json
from math import cos, dist, radians, sin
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
      for(let i=1;i<=24;i++){
        for(const grip of document.querySelectorAll('#highlight [data-grip]')){
          const {x,y,width,height}=grip.getBoundingClientRect()
          if(document.elementFromPoint(x+width/2,y+height/2)?.closest('[data-grip]')!==grip)
            result.push([degrees.textContent,grip.dataset.grip,grip.dataset.side])
        }
        viewHeading.value=15*i%360
        viewHeading.onchange()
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
    angle, dial, snap = p.locator('#degrees'), p.locator('#dial'), p.locator('#turnSnap')

    def number(view):
        """An exact heading, as somebody types it into the menu of the view."""
        if p.get_attribute('#chooseView', 'aria-expanded') != 'true':
            click('#chooseView')
        p.fill('#viewHeading', str(view))
        p.press('#viewHeading', 'Enter')
        p.keyboard.press('Escape')
        expect(angle).to_have_text(f'{view % 360}°')

    def reset():
        click('#chooseView')
        click('#resetView')
        expect(angle).to_have_text('45°')

    def tick(view):
        """A press beside a tick of the dial, at 80 % of its radius."""
        box = dial.bounding_box()
        r = box['width'] * .4
        at = box['x'] + box['width'] / 2 + r * sin(radians(view)), box['y'] + box['height'] / 2 - r * cos(radians(view))
        (p.touchscreen.tap if touch else p.mouse.click)(*at)
        expect(angle).to_have_text(f'{view}°')
        # The next press is a new one and not the second half of a double press.
        p.wait_for_timeout(420)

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
    # The four ticks and the way back, about the middle of the window.
    for view in (135, 225, 315, 45):
        tick(view)
    assert dist(camera(), original) < .001
    click('#increase')
    if not touch:
        click('#pan')
        p.mouse.move(800, 400)
        p.mouse.down()
        p.mouse.move(905, 461, steps=4)
        p.mouse.up()
    before = camera()
    number(60)
    assert abs(camera()[0] - before[0]) < 1e-7
    assert not p.locator('#paletteDirections [aria-pressed=true]').count()
    assert not p.locator('#dial .tick.here').count()
    click('#chooseView')
    click('#paletteDirections [data-angle="315"]')
    reset()
    assert dist(camera(), before) < .001 and p.is_disabled('#undo')
    if touch:
        # Two presses in a row are the first view again, from anywhere.
        number(200)
        box = dial.bounding_box()
        for _ in range(2):
            p.touchscreen.tap(box['x'] + box['width'] * .8, box['y'] + box['height'] * .8)
        expect(angle).to_have_text('45°')
        paving_grips(p, click)
        assert not errors, errors
        p.close()
        return

    # With 회전 스냅 the arrow keys go from one direction to the next, also from
    # a free angle. Without it they turn by five degrees.
    dial.focus()
    for key, view in (('ArrowRight', 135), ('ArrowRight', 225), ('ArrowLeft', 135), ('Home', 45)):
        p.keyboard.press(key)
        expect(angle).to_have_text(f'{view}°')
    number(60)
    dial.focus()
    p.keyboard.press('ArrowRight')
    expect(angle).to_have_text('135°')
    click('#turnSnap')
    expect(snap).to_have_attribute('aria-pressed', 'false')
    dial.focus()
    for view in (140, 145):
        p.keyboard.press('ArrowRight')
        expect(angle).to_have_text(f'{view}°')
    # The choice is kept on this device. Switching it on settles at once.
    assert p.evaluate("localStorage.getItem('atlas.turnSnap')") == 'off'
    click('#turnSnap')
    expect(angle).to_have_text('135°')
    assert p.evaluate("localStorage.getItem('atlas.turnSnap')") == 'on'
    dial.dblclick(position={'x': 36, 'y': 22})
    expect(angle).to_have_text('45°')
    # The text is rounded and there a moment before the view is.
    for _ in range(20):
        if dist(camera(), before) < .001:
            break
        p.wait_for_timeout(50)
    assert dist(camera(), before) < .001

    # Check the wrap, edge-on faces, changing depth and the four exact preset stops.
    number(60)
    assert p.evaluate("""()=>{
      const count=draw.childElementCount
      for(let i=1;i<=24;i++){
        const view=(45+15*i)%360
        const pressed=document.querySelector('#paletteDirections [aria-pressed=true]')
        const tick=document.querySelector('#dial .tick.here')
        if(degrees.textContent!==view+'°'||draw.childElementCount!==count||
           (view%90===45?Number(pressed?.dataset.angle)!==view||Number(tick?.dataset.tick)!==view:pressed||tick)||
           /NaN|Infinity|undefined/.test(canvas.innerHTML)||
           [...draw.querySelectorAll('use')].some(u=>!document.getElementById(u.getAttribute('href').slice(1))))return false
        if(i<24){viewHeading.value=(60+15*i)%360;viewHeading.onchange()}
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
    number(60)
    rect = crossing.bounding_box()
    assert dist([rect['x']+rect['width']/2,rect['y']+rect['height']/2],point(4800,1800,3)) < 1
    p.evaluate("pickAsset('vehicle.car')")
    p.mouse.click(*point(-8000,-3000))
    click('#pointer')
    saved = save(p)
    car, = [o for o in saved['objects'] if o['code']=='vehicle.car']
    assert dist(car['position'][:2], [-8000,-3000]) < 150
    assert saved['view'] == 45 and saved['viewOffsetDeg'] == 15
    number(75)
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
    reset()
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
        print('PASS · dial, keys, 회전 스냅, exact headings, four presets, pan and zoom, map projection, placement, undo, JSON, SVG and touch')
