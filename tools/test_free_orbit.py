"""Turn the view by hand: wheel button, right button and two fingers, with and without 회전 스냅."""
import json
from math import cos, dist, radians, sin
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, upload, download

ISO = 35.264
HOUSE = ['house', 'building.villa', -9000, 5000]


class View:
    def __init__(self, browser, url, touch=False, **options):
        self.page = p = browser.new_page(viewport=dict(width=390, height=844) if touch else dict(width=1320, height=860),
                                         is_mobile=touch, has_touch=touch, offline=url.startswith('file:'), **options)
        self.touch, self.errors = touch, []
        p.on('pageerror', lambda exc: self.errors.append(str(exc)))
        p.set_default_timeout(12000)
        p.goto(url)
        if touch:
            self.cdp = p.context.new_cdp_session(p)

    def camera(self):
        """Heading and tilt, to a tenth of a degree."""
        return self.page.evaluate("()=>[parseInt(document.getElementById('degrees').textContent),+AtlasBearing.pitch.toFixed(1)]")

    def zoom(self):
        return self.page.evaluate("()=>world.getScreenCTM().a")

    def rests(self, heading, pitch=ISO, by=.4):
        """The view has come to rest there."""
        expect(self.page.locator('#degrees')).to_have_text(f'{heading}°')
        self.page.wait_for_selector('#canvas:not(.orbiting)')
        assert abs(self.camera()[1] - pitch) < by, (self.camera(), pitch)

    def pixel(self, x, y, z=0):
        return self.spots([[x, y, z]])[0]

    def spots(self, places):
        """Where many places are seen, asked for at once: a round trip for each of thousands takes minutes."""
        return self.page.evaluate("""places=>{
          const B=AtlasBearing,turn=Number(document.getElementById('viewHeading').value)-45,seen=world.getScreenCTM()
          return places.map(([x,y,z])=>{
            const [a,b]=B.rot([x,y],turn),q=new DOMPoint(.8660254*(a-b),(a+b)/2*B.g-z*B.h).matrixTransform(seen)
            return [q.x,q.y]
          })
        }""", places)

    def plan(self, at):
        """The place on the ground under a pixel."""
        return self.page.evaluate("""([x,y])=>{
          const B=AtlasBearing,q=new DOMPoint(x,y).matrixTransform(world.getScreenCTM().inverse())
          const u=q.x/1.7320508,v=q.y/B.g
          return B.rot([v+u,v-u],45-Number(document.getElementById('viewHeading').value))
        }""", list(at))

    def turn(self, dx, dy=0, button='middle', at=(760, 520), release=True, cancel=False):
        """Press, leave the slack of 4 px and pull by exactly [dx,dy]."""
        mouse, side = self.page.mouse, 1 if dx >= 0 else -1
        mouse.move(*at)
        mouse.down(button=button)
        mouse.move(at[0] + 4 * side, at[1])
        mouse.move(at[0] + 4 * side + dx, at[1] + dy, steps=4)
        if cancel:
            self.page.keyboard.press('Escape')
        if release:
            mouse.up(button=button)

    def load(self, *list_, shapes=None, **values):
        """Objects as [id, code, x, y, options]."""
        data = self.page.evaluate("""([list,shapes,values])=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,
          objects:list.map(([id,code,x,y,options={}])=>{
            const {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,x,y,0,0,options),version,sha256}
          }),...(shapes?{mapShapes:shapes}:{}),...values})""", [list(list_), shapes, values])
        upload(self.page, '#sceneFile', 'camera.json', json.dumps(data).encode())
        self.page.wait_for_function("ids=>ids.every(id=>draw.querySelector('[data-id=\"'+id+'\"]'))",
                                    arg=[o[0] for o in list_] + ['mapshape/%d' % i for i in range(len(shapes or []))])
        self.rests(45)

    def lined(self, id, heights=()):
        """The outer lines of one thing: limbs with a line of their own, and at each height (mm) whether
        a line is met on the way to its middle from the left and from the right."""
        return self.page.evaluate("""([id,heights])=>{
          const use=draw.querySelector(`[data-id="${id}"] use`),part=document.getElementById(use.getAttribute('href').slice(1))
          const lines=[...part.querySelectorAll('path[data-stroke="outerStroke"]')],q=canvas.createSVGPoint()
          const met=(z,side)=>{
            for(let x=450;x>=20;x-=4){
              q.x=side*x;q.y=-z*AtlasBearing.h
              if(lines.some(line=>line.isPointInStroke(q)))return true
            }
            return false
          }
          return {limbs:part.querySelectorAll('polyline[data-stroke="outerStroke"]').length,sides:heights.map(z=>[met(z,-1),met(z,1)])}
        }""", [id, list(heights)])

    def sound(self):
        assert self.page.evaluate("""()=>!(/NaN|Infinity|undefined/.test(canvas.innerHTML))&&
          [...draw.querySelectorAll('use')].every(u=>document.getElementById(u.getAttribute('href').slice(1)))""")
        assert not self.errors, self.errors

    def close(self):
        self.sound()
        self.page.close()


def snapping(browser, url):
    """The hand turns freely. On release the view goes to the nearest of four directions, or it stays."""
    v = View(browser, url)
    p = v.page
    start = save(p)
    assert v.camera() == [45, 35.3]
    # 200 px are 72 degrees. The view follows at once and settles at 135° when the button is let go.
    v.turn(-200, release=False)
    expect(p.locator('#degrees')).to_have_text('117°')
    assert p.is_hidden('#turnNote')
    p.mouse.up(button='middle')
    v.rests(135)
    # The first time it says why, beside the switch, and only once.
    note = p.locator('#turnNote')
    expect(note).to_have_text('가까운 방향에 맞췄어요. 돌린 각도 그대로 두려면 ‘회전 스냅’을 끄세요.')
    assert note.is_visible()
    v.turn(210)
    v.rests(45)
    assert note.is_hidden(), 'the next press takes the sentence away'
    # The right button does the same. A tilt of a few degrees was not meant, a clear one stays.
    v.turn(-60, 20, 'right')
    v.rests(45)
    v.turn(-200, 60, 'right')
    v.rests(135, ISO + 60 * .24)
    v.turn(200, -60, 'right')
    v.rests(45)
    # Esc during the pull puts the view back, and the release after it does nothing.
    v.turn(-150, 90, cancel=True)
    v.rests(45)
    assert save(p) == start and p.is_disabled('#undo'), 'the view is no step of the history'

    # Without 회전 스냅 it stops where the hand lets go. What was pressed never moves.
    v.load(HOUSE, ['tree', 'landscape.tree', 0, -14000], ['road', 'road.straight', 0, -3000, dict(lengthMm=30000, roadWidthMm=7200)])
    start = save(p)
    p.click('#turnSnap')
    spot = (-2000, -3000)
    at = v.pixel(*spot)
    for dx, dy, heading, pitch in ((-100, 0, 81, ISO), (-50, 100, 99, ISO + 24), (250, -300, 9, 15), (-300, 400, 117, 80)):
        v.turn(dx, dy, 'right' if dy else 'middle', at)
        v.rests(heading, pitch)
        assert dist(v.pixel(*spot), at) < 1, (heading, v.pixel(*spot), at)
        v.sound()
    # On a house the wall that was pressed stays, not the street behind it.
    v.load(HOUSE, ['tree', 'landscape.tree', 0, -14000], ['swing', 'street_furniture.swing', 8000, -14000])
    start = save(p)
    at = v.pixel(-9000, 5000, 5000)
    behind = v.plan(at)
    v.turn(-100, at=at)
    v.rests(81)
    # Limbs drawn as thick lines get a wider line below them, limbs drawn as faces the line around the faces.
    assert v.lined('swing')['limbs'] >= 8, 'thick lines are lined at any angle'
    trunk = v.lined('tree', [1500, 1700, 1900])
    assert trunk['sides'] == [[True, True]] * 3, ('a trunk is lined on both sides at any angle', trunk)
    assert dist(v.pixel(-9000, 5000, 5000), at) < 40 < dist(v.pixel(*behind), at), (v.pixel(-9000, 5000, 5000), v.pixel(*behind), at)
    v.turn(-100, 7)
    v.rests(117, ISO + 7 * .24)
    # The switch is kept on this device, the view belongs to the file.
    moved = save(p)
    assert moved['objects'] == start['objects']
    assert [moved['view'], moved['viewOffsetDeg'], moved['pitchDeg']] == [135, -18, 37]
    p.reload()
    p.wait_for_selector('#dial .tick')
    assert p.get_attribute('#turnSnap', 'aria-pressed') == 'false'
    heading, pitch = v.camera()
    v.turn(-100)
    v.rests(heading + 36, pitch)
    # Switched on again it goes to the nearest direction at once.
    p.click('#turnSnap')
    v.rests((heading + 36) // 90 * 90 + 45, pitch)
    v.close()


# The picture of everything that stands or lies there, without its shadow.
SHOWN = """()=>{
  const r=[...draw.querySelectorAll('.unit')].flatMap(n=>[...n.querySelectorAll('path,use,polygon,rect')].filter(q=>!q.closest('[data-shadow],defs'))).map(n=>n.getBoundingClientRect()).filter(q=>q.width)
  const l=Math.min(...r.map(q=>q.left)),t=Math.min(...r.map(q=>q.top))
  return [l,t,Math.max(...r.map(q=>q.right))-l,Math.max(...r.map(q=>q.bottom))-t]
}"""
# Bare paper near the four corners of the window and in the middle of its left edge.
PAPER = """()=>{
  const b=canvas.getBoundingClientRect(),free=(x,y)=>document.elementsFromPoint(x,y)[0]===canvas
  return [[.05,.2],[.95,.45],[.05,.8],[.7,.85],[.05,.5]].flatMap(([u,v])=>{
    for(let d=0;d<120;d+=10)for(const [i,j] of [[d,0],[-d,0],[0,d],[0,-d]]){
      const x=b.x+b.width*u+i,y=b.y+b.height*v+j
      if(free(x,y)&&free(x-20,y)&&free(x+20,y))return [[x,y]]
    }
    return []
  })
}"""
# How much of each bar, of the light, of an open panel and of the notes lies over something drawn.
UNDER = """()=>{
  const paper=canvas.getBoundingClientRect(),out={}
  for(const name of ['.tools','.zoom','.footTools','#lightPanel','#environment','#inspector','#hint']){
    const n=document.querySelector(name)
    if(!n?.checkVisibility()||!n.offsetWidth)continue
    const b=n.getBoundingClientRect()
    let over=0
    for(let x=b.left+3;x<b.right;x+=8)for(let y=b.top+3;y<b.bottom;y+=8)
      over+=x>paper.left&&x<paper.right&&document.elementsFromPoint(x,y).some(q=>q.closest('#draw .unit'))
    if(over)out[name]=over
  }
  return out
}"""


def beside(browser, url):
    """A turn from the bare paper is one about the drawing. 전체 보기 shows all of it, clear of the bars."""
    v = View(browser, url)
    p = v.page
    rests = lambda: p.wait_for_selector('#canvas:not(.orbiting)')
    room = p.locator('#canvas').bounding_box()
    street = dict(lengthMm=60000, roadWidthMm=7200)
    for scene in ([['tower', 'landmark.lotte_world_tower', 0, 0]], [['road', 'road.straight', 0, 0, street], [*HOUSE[:2], 20000, 9000]]):
        v.load(*scene)
        p.click('#fit')
        first = p.evaluate(SHOWN)
        for n in range(4):
            for k in range(4):
                at = p.evaluate(PAPER)[n]
                v.turn(250 if at[0] < 700 else -250, at=at)
                rests()
                x, y, w, h = p.evaluate(SHOWN)
                wide = min(x + w, room['x'] + room['width']) - max(x, room['x'])
                high = min(y + h, room['y'] + room['height']) - max(y, room['y'])
                assert wide * high > .7 * w * h, (scene[0][0], n, k, at, (x, y, w, h))
            assert v.camera()[0] == 45 and dist(p.evaluate(SHOWN), first) < 3, (scene[0][0], n, p.evaluate(SHOWN), first)
    # A town that fills the window: whole and free in all four directions, with the panel of a house open as well.
    town = [['road%d' % i, 'road.straight', 0, i * 30000 - 30000, street] for i in range(3)]
    town += [['house%d%d' % (i, j), 'building.villa', i * 15000 - 30000, j * 30000 - 15000] for i in range(5) for j in range(2)]
    v.load(*town)
    for panel in (False, True):
        if panel:
            p.mouse.click(*v.pixel(0, -15000, 4000))
            if p.is_hidden('#inspector'):
                p.click('#toggleProperties')
        for heading in (45, 135, 225, 315):
            p.click('#chooseView')
            p.click(f'#paletteDirections [data-angle="{heading}"]')
            v.rests(heading)
            if p.is_visible('#paletteDirections'):
                p.click('#chooseView')
            p.click('#fit')
            p.wait_for_timeout(60)
            assert p.is_visible('#inspector') == panel
            assert p.evaluate(UNDER) == {}, (panel, heading, p.evaluate(UNDER))
            x, y, w, h = p.evaluate(SHOWN)
            assert x > room['x'] and y > room['y'] and x + w < room['x'] + room['width'] and y + h < room['y'] + room['height']
            assert max(w / room['width'], h / room['height']) > .55, 'and no smaller than it has to be'
    v.close()


def keeping(browser, url):
    """Turning changes neither the tool, nor the selection, nor what is about to be drawn."""
    v = View(browser, url)
    p = v.page
    v.load(HOUSE, ['road', 'road.straight', 0, -6000, dict(lengthMm=30000, roadWidthMm=7200)])
    start = save(p)
    # On top of the chosen street, which is neither moved nor let go.
    at = v.pixel(6000, -6000)
    p.mouse.click(*at)
    grips = p.locator('#highlight [data-grip]')
    count = grips.count()
    assert p.is_visible('#objectTools') and count
    v.turn(-200, at=at, release=False)
    assert not grips.first.is_visible() and not p.is_visible('#objectTools'), 'the frame waits until the view rests'
    p.mouse.up(button='middle')
    v.rests(135)
    assert p.is_visible('#objectTools') and grips.count() == count and grips.first.is_visible()
    assert p.get_attribute('#inspector', 'data-code') == 'road.straight'
    assert p.get_attribute('#canvas', 'data-tool') == 'pointer'
    # A short right click is still the way to the properties of what lies under it.
    p.keyboard.press('Escape')
    p.mouse.click(*v.pixel(-9000, 5000, 3000), button='right')
    expect(p.locator('#inspector')).to_be_visible()
    p.keyboard.press('Escape')
    # A house in the hand: its picture comes back under the pointer after the turn.
    p.evaluate("pickAsset('building.villa')")
    p.mouse.move(700, 560)
    p.wait_for_selector('#ghost *', state='attached')
    v.turn(-200, at=(700, 560))
    v.rests(225)
    assert p.get_attribute('#canvas', 'data-tool') == 'place'
    p.wait_for_selector('#ghost *', state='attached')
    # The drawing is pressed at a free angle just as well.
    p.click('#turnSnap')
    v.turn(55, 40, at=(700, 560))
    heading = v.camera()[0]
    assert heading % 90 != 45
    assert save(p)['objects'] == start['objects']
    # A short right click puts the tool away, a drag with it did not.
    p.mouse.click(700, 560, button='right')
    assert p.get_attribute('#canvas', 'data-tool') == 'pointer'
    # A stroke that is being drawn has the hand. The other buttons wait.
    p.evaluate("pickAsset('road.straight')")
    p.mouse.move(560, 640)
    p.mouse.down()
    p.mouse.move(640, 640, steps=3)
    p.mouse.down(button='middle')
    p.mouse.move(700, 640, steps=3)
    assert v.camera()[0] == heading
    p.mouse.up(button='middle')
    p.mouse.up()
    assert v.camera()[0] == heading
    v.close()


def catching(browser, url):
    """The movement to the nearest direction can be caught and turned on. Less motion means none."""
    v = View(browser, url)
    p = v.page
    p.clock.install()
    p.reload()
    p.wait_for_selector('#dial .tick')
    p.clock.pause_at(p.evaluate('Date.now()') + 1000)
    step = lambda ms: p.clock.run_for(ms)
    def pull(dx, press=True, release=True):
        if press:
            p.mouse.move(700, 520)
            p.mouse.down(button='middle')
            p.mouse.move(700 + (4 if dx > 0 else -4), 520)
        x = 700 + (4 if dx > 0 else -4)
        p.mouse.move(x + dx, 520)
        step(20)
        if release:
            p.mouse.up(button='middle')
    pull(-200)
    assert v.camera()[0] == 117
    step(60)
    halfway = v.camera()[0]
    assert 118 < halfway < 135, halfway
    # Caught: it waits under the hand, goes on from there and settles again.
    p.mouse.move(700, 520)
    p.mouse.down(button='middle')
    step(300)
    assert v.camera()[0] == halfway
    p.mouse.move(696, 520)
    p.mouse.move(696 - 100, 520)
    step(20)
    assert v.camera()[0] == halfway + 36
    p.mouse.up(button='middle')
    step(260)
    assert v.camera()[0] == 135
    # Any other press finds the view at its goal.
    pull(-200)
    step(60)
    p.mouse.click(1000, 300)
    assert v.camera()[0] == 225
    v.close()

    v = View(browser, url, reduced_motion='reduce')
    v.turn(-200, release=False)
    v.page.evaluate("""()=>{
      window.seen=new Set
      new MutationObserver(()=>seen.add(degrees.textContent)).observe(degrees,{childList:true,characterData:true,subtree:true})
    }""")
    v.page.mouse.up(button='middle')
    v.rests(135)
    assert v.page.evaluate('()=>[...seen]') == ['135°'], 'with less motion the view is there at once'
    v.close()


def numbers(browser, url):
    """Exact angles, a placement at a free angle, the file and the exported picture."""
    v = View(browser, url)
    p, click = v.page, v.page.click
    road = dict(kind='road', points=[[-16000, -6000], [16000, 6000]], widthMm=7200,
                walks={'left': dict(walkWidthMm=2000, walkHeightMm=150)},
                crossings=[dict(at=.65, widthMm=3000, assembly=True, signals=True)])
    v.load(shapes=[road], environment=p.evaluate('AtlasDaylight.presets.night'))
    click('#chooseView')
    for name, value in (('viewHeading', 67), ('viewPitch', 65)):
        p.fill('#' + name, str(value))
        p.press('#' + name, 'Enter')
    p.keyboard.press('Escape')
    # A typed number stands, whatever 회전 스냅 does to the hand.
    v.rests(67, 65)
    v.sound()
    saved = save(p)
    assert saved['view'] == 45 and saved['viewOffsetDeg'] == 22 and saved['pitchDeg'] == 65
    assert len(saved['objects']) == 1 and saved['objects'][0]['options']['mapPreset']
    p.evaluate("pickAsset('vehicle.car')")
    p.mouse.click(*v.pixel(-8000, -3000))
    click('#pointer')
    car, = [o for o in save(p)['objects'] if o['code'] == 'vehicle.car']
    assert abs(car['position'][0] + 8000) < 150 and abs(car['position'][1] + 3000) < 150, car
    # Switching 회전 스냅 off moves nothing, switching it on goes to the nearest direction.
    click('#turnSnap')
    v.rests(67, 65)
    click('#turnSnap')
    v.rests(45, 65)
    click('#turnSnap')
    v.turn(-38 / .36, -50, 'right')
    v.rests(83, 53)
    # The view is no step of the history.
    click('#undo')
    v.rests(83, 53)
    assert save(p)['objects'] == saved['objects']
    upload(p, '#sceneFile', 'camera-saved.json', json.dumps(saved).encode())
    v.rests(67, 65)
    assert save(p)['objects'] == saved['objects']
    click('#save')
    svg = ElementTree.fromstring(download(p, '#svgOut'))
    ids = {n.get('id') for n in svg.iter()}
    assert all(n.get('href')[1:] in ids for n in svg.iter() if n.get('href', '').startswith('#'))
    # Two presses on the dial are the first view again.
    p.locator('#dial').dblclick(position={'x': 36, 'y': 22})
    v.rests(45)
    assert 'pitchDeg' not in save(p)
    v.close()


def fingers(browser, url):
    """Two fingers: a pinch zooms, a clear twist turns, and both can happen at once."""
    v = View(browser, url, touch=True)
    p = v.page

    def touch(phase, *pts):
        v.cdp.send('Input.dispatchTouchEvent', dict(type='touch' + phase,
                   touchPoints=[dict(id=i + 1, x=x, y=y) for i, (x, y) in enumerate(pts)]))

    def twist(degrees, centre=(195, 330), radius=60, grow=1, steps=12):
        """Two fingers on a circle, half a turn apart."""
        for i in range(steps + 1):
            a, r = radians(degrees * i / steps), radius * (1 + (grow - 1) * i / steps)
            x, y = r * cos(a), r * sin(a)
            touch('Move' if i else 'Start', (centre[0] - x, centre[1] - y), (centre[0] + x, centre[1] + y))
            p.wait_for_timeout(16)
        touch('End')

    p.tap('#blank')
    first = v.zoom()
    # The wobble of a pinch does not turn the paper.
    twist(9, grow=1.5)
    v.rests(45)
    assert abs(v.zoom() / first - 1.5) < .03
    # The first 12 degrees tell a twist from a pinch. What follows turns the drawing with the fingers.
    twist(72, grow=1 / 1.5)
    v.rests(135)
    assert abs(v.zoom() / first - 1) < .03
    p.tap('#turnSnap')
    under = v.plan((195, 330))
    twist(-52)
    v.rests(95)
    assert dist(v.pixel(*under), (195, 330)) < 2
    # On a tower they hold the floor between them: it turns about itself and stays in the window.
    v.load(['tower', 'landmark.lotte_world_tower', 0, 0])
    p.tap('#fit')
    x, y, w, h = p.evaluate(SHOWN)
    for k in range(4):
        twist(102, centre=(x + w / 2, y + h * .45), radius=45)
        p.wait_for_selector('#canvas:not(.orbiting)')
        a, b, c, d = p.evaluate(SHOWN)
        assert abs(a + c / 2 - x - w / 2) < w * .25 and abs(b - y) < h * .12, (k, (x, y, w, h), (a, b, c, d))
    p.tap('#blank')
    v.rests(45)
    twist(62)
    v.rests(95)
    # One finger still pulls the paper.
    before = p.evaluate('()=>[world.getScreenCTM().e,world.getScreenCTM().f]')
    touch('Start', (135, 275))
    for i in range(1, 6):
        touch('Move', (135 + 12 * i, 275 + 8 * i))
    touch('End')
    p.wait_for_timeout(60)
    after = p.evaluate('()=>[world.getScreenCTM().e,world.getScreenCTM().f]')
    assert dist(after, (before[0] + 60, before[1] + 40)) < 1.5 and v.camera()[0] == 95
    # The menu with the exact numbers fits on the screen.
    p.tap('#chooseView')
    box = p.locator('#paletteDirections').bounding_box()
    assert box['x'] >= 0 and box['x'] + box['width'] <= 390 and box['y'] >= 0 and box['y'] + box['height'] <= 844
    p.tap('#resetView')
    v.rests(45)
    v.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        page = (ROOT / 'index.html').as_uri()
        for case in (snapping, beside, keeping, catching, numbers):
            case(chrome, page)
            print('ok', case.__doc__, flush=True)
        fingers(chrome, (ROOT / 'Open-Urban-Atlas.html').as_uri())
        chrome.close()
        print('PASS · wheel button, right button, 회전 스냅 on and off, beside the drawing, limits, Esc, catching, less motion, tools kept, numbers, file, SVG and two fingers')
