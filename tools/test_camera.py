"""Look around, pick and drag like someone in a hurry: nothing moves, turns or lets go by itself."""
import json
from math import cos, dist, hypot, pi, sin
from pathlib import Path
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# [id, code, x, y, options]: a bench stands right behind the villa, the tree clear of the light in its corner.
STREET = [
    ['road', 'road.straight', 0, 0, dict(lengthMm=30000, roadWidthMm=7200)],
    ['villa', 'building.villa', -2000, -14000, {}],
    ['bench', 'street_furniture.bench', -8300, -20300, {}],
    ['tree', 'landscape.tree', 9000, -14000, {}],
    ['car', 'vehicle.car', 6000, 1700, {}],
]
# Two streets that share a corner, and a house on each side of them.
PLAN = [
    dict(kind='road', points=[[-24000, 3000], [0, 0]], widthMm=6000),
    dict(kind='road', points=[[0, 0], [9000, 21000]], widthMm=6000),
    dict(kind='building', points=[[-16000, -14000], [-6000, -15000], [-5000, -7000], [-15000, -6000]],
         style='retail', floors=3),
    dict(kind='building', points=[[14000, -9000], [16500, -9300], [16800, -6800], [14300, -6500]],
         style='retail', floors=1),
]
BRUSHES = [
    'landscape.tree', 'vehicle.car', 'building.villa', 'street_furniture.streetlight', 'road.straight',
    'sidewalk.paving', 'crossing.assembly', 'crossing.zebra', 'road.intersection.four_way',
    'landscape.tree_grate',
]


class Editor:
    def __init__(self, browser, source, touch=False):
        size = dict(width=390, height=844) if touch else dict(width=1366, height=850)
        self.page = page = browser.new_page(viewport=size, has_touch=touch, is_mobile=touch,
                                            offline=True, accept_downloads=True)
        page.set_default_timeout(8000)
        self.touch, self.errors = touch, []
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.goto((ROOT / source).as_uri(), timeout=35000)
        if touch:
            self.cdp = page.context.new_cdp_session(page)

    def load(self, objects=(), shapes=None):
        self.page.evaluate('()=>blank.click()')
        data = self.page.evaluate('''([list,shapes])=>{
          const objects=list.map(([id,code,x,y,options])=>{
            const {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,x,y,0,0,options),version,sha256}
          })
          return {...ATLAS.scene,...AtlasInks.preset('diagram'),sceneId:'SC-LOCAL',view:45,objects,...(shapes?{mapShapes:shapes}:{})}
        }''', [list(objects), shapes])
        self.page.set_input_files('#sceneFile', dict(name='test.json', mimeType='application/json',
                                                     buffer=json.dumps(data).encode()))
        self.page.wait_for_selector('#draw .unit, #draw .mapUnit', state='attached')
        self.page.wait_for_timeout(150)

    def save(self):
        self.press('#save')
        with self.page.expect_download() as result:
            self.press('#jsonOut')
        data = json.loads(result.value.path().read_bytes())
        return self.page.evaluate('data=>AtlasScene.decode(data).mapShapes', data) or data['objects']

    def places(self):
        return {o['instanceId']: (o['position'], o['rotation']) for o in self.save()}

    def press(self, selector):
        (self.page.tap if self.touch else self.page.click)(selector)

    def point(self, x, y, z=0):
        return tuple(self.page.locator('#world').evaluate('''(world,[x,y,z])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const p=new DOMPoint((a-b)*.8660254,(a+b)/2-z).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }''', [x, y, z]))

    def camera(self):
        return self.page.locator('#world').evaluate('n=>{const m=n.getScreenCTM();return [m.a,m.e,m.f]}')

    def chosen(self):
        """What the bar beside the selection belongs to."""
        if not self.page.is_visible('#objectTools'):
            return None
        return self.page.evaluate("()=>objectTools.classList.contains('mapSelection')?'map':inspector.dataset.editing")

    def hint(self):
        return self.page.inner_text('#hint')

    def middle(self, selector):
        b = self.page.locator(selector).first.bounding_box()
        return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

    def paper(self):
        """A spot with nothing on it, clear of the bars."""
        return self.page.evaluate('''()=>{
          const {left,top,width,height}=canvas.getBoundingClientRect(),near=[0,1,2,3,4,5,6,7].map(i=>[Math.cos(i*.785)*40,Math.sin(i*.785)*40])
          for(let y=top+height*.8;y>top+90;y-=12)for(let x=left+width*.2;x<left+width*.8;x+=12)
            if([[0,0],...near].every(([u,v])=>document.elementFromPoint(x+u,y+v)===canvas))return [x,y]
        }''')

    def fingers(self, phase, *points, at=None):
        self.cdp.send('Input.dispatchTouchEvent', {'type': 'touch' + phase, 'touchPoints': [
            dict(x=x, y=y, id=i + 1) for i, (x, y) in enumerate(points)], **({'timestamp': at} if at else {})})

    def click(self, at):
        if self.touch:
            self.page.touchscreen.tap(*at)
        else:
            self.page.mouse.click(*at)
        self.page.wait_for_timeout(60)

    def move(self, at):
        self.fingers('Move', at) if self.touch else self.page.mouse.move(*at)

    def lift(self):
        self.fingers('End') if self.touch else self.page.mouse.up()
        self.page.wait_for_timeout(80)

    def drag(self, start, by, button='left', steps=8, release=True, hold=None):
        path = [(start[0] + by[0] * i / steps, start[1] + by[1] * i / steps) for i in range(steps + 1)]
        if self.touch:
            self.fingers('Start', path[0])
            for q in path[1:]:
                self.fingers('Move', q)
                self.page.wait_for_timeout(8)
            if release:
                self.fingers('End')
        else:
            mouse = self.page.mouse
            if hold:
                self.page.keyboard.down(hold)
            mouse.move(*path[0])
            mouse.down(button=button)
            for q in path[1:]:
                mouse.move(*q)
            if release:
                mouse.up(button=button)
            if hold:
                self.page.keyboard.up(hold)
        self.page.wait_for_timeout(80)

    def pans(self, start, by=(60, 35), **options):
        """The view goes along with the hand, and nothing in the drawing changes."""
        before, scene, chosen = self.camera(), self.save(), self.chosen()
        self.drag(start, by, **options)
        after = self.camera()
        assert after[0] == before[0] and dist((after[1] - before[1], after[2] - before[2]), by) < 1.5, (start, before, after)
        assert self.save() == scene and self.chosen() == chosen, (start, chosen, self.chosen())
        self.drag(after and (start[0] + by[0], start[1] + by[1]), (-by[0], -by[1]), **options)

    def turns(self, start, by, to, button='middle'):
        """The view turns to one of the four directions, and nothing in the drawing changes."""
        scene, chosen = self.save(), self.chosen()
        self.drag(start, by, button=button)
        self.page.wait_for_function("to=>degrees.textContent===to&&!canvas.classList.contains('orbiting')", arg=f'{to}°')
        assert self.save() == scene and self.chosen() == chosen, (start, chosen, self.chosen())

    def face(self, view):
        """A direction from the menu beside the zoom."""
        self.press('#chooseView')
        self.press(f'#paletteDirections [data-angle="{view}"]')
        assert self.page.inner_text('#degrees') == f'{view}°' and self.page.is_hidden('#paletteDirections')

    def arm(self, code):
        self.page.evaluate('code=>pickAsset(code)', code)
        self.page.wait_for_timeout(50)

    def armed(self):
        return self.page.get_attribute('#canvas', 'data-tool') == 'place'

    def close(self):
        assert not self.errors, self.errors
        self.page.close()


def looking(e):
    """Wheel, trackpad, Space, wheel button and the hand: always the view, never the selection."""
    page, mouse, key = e.page, e.page.mouse, e.page.keyboard
    e.load(STREET)
    start, tree = e.places(), e.point(9000, -14000, 2500)
    for selected in (False, True):
        if selected:
            e.click(tree)
            assert e.chosen() == 'tree'
        mouse.move(700, 420)
        a, x, y = e.camera()
        for _ in range(20):
            mouse.wheel(0, 10)
        for _ in range(20):
            mouse.wheel(-8, 0)
        page.wait_for_timeout(60)
        b = e.camera()
        assert b[0] == a and dist((b[1] - x, b[2] - y), (160, -200)) < 1.5, 'Two fingers slide the paper'
        for dy, larger in ((-120, True), (120, False), (120, False), (-120, True)):
            before = e.camera()[0]
            page.wait_for_timeout(200)
            mouse.wheel(0, dy)
            page.wait_for_timeout(40)
            assert (e.camera()[0] > before) == larger, 'A wheel still zooms'
        a, x, y = e.camera()
        key.down('Control')
        for _ in range(10):
            mouse.wheel(0, -5)
        key.up('Control')
        page.wait_for_timeout(40)
        k, u, v = e.camera()
        assert 1.5 < k / a < 1.8, (k, a)
        assert dist(((700 - x) / a * k + u, (420 - y) / a * k + v), (700, 420)) < 1, 'A pinch keeps the place under it'
        # Safari sends the same pinch as a gesture.
        page.evaluate('''([clientX,clientY])=>{
          for(const [type,scale] of [['gesturestart',1],['gesturechange',.9],['gesturechange',.5],['gestureend',.5]])
            canvas.dispatchEvent(Object.assign(new Event(type,{bubbles:true,cancelable:true}),{scale,clientX,clientY}))
        }''', [700, 420])
        m, s, t = e.camera()
        assert abs(m / k - .5) < .001, (m, k)
        assert dist(((700 - u) / k * m + s, (420 - v) / k * m + t), (700, 420)) < 1
        page.click('#fit')
        # The wheel button turns the view and with Shift it pulls the paper, also on top of something.
        e.pans(tree, button='middle', hold='Shift')
        e.turns(tree, (-200, 0), 135)
        e.turns(e.point(9000, -14000, 2500), (200, 0), 45)
        page.click('#fit')
        key.down('Space')
        for at in (tree, e.point(-9000, 0), e.middle('.tools')):
            mouse.move(*at)
            page.wait_for_timeout(30)
            if at == tree:
                assert page.evaluate('([x,y])=>getComputedStyle(document.elementFromPoint(x,y)).cursor', list(at)) == 'grab'
            before = e.camera()
            e.drag(at, (50, 80))
            after = e.camera()
            assert dist((after[1] - before[1], after[2] - before[2]), (50, 80)) < 1.5, at
            e.drag((at[0] + 50, at[1] + 80), (-50, -80))
        key.up('Space')
        e.pans(e.paper())
        page.click('#pan')
        e.pans(tree)
        assert e.chosen() == ('tree' if selected else None)
        page.click('#pointer')
        e.face(135)
        e.face(45)
        assert e.chosen() == ('tree' if selected else None)
        # The right button turns the view by hand too, 기본 시점 puts it straight again.
        e.turns(tree, (-200, 10), 135, button='right')
        assert e.places() == start
        page.click('#chooseView')
        page.click('#resetView')
        assert page.inner_text('#degrees') == '45°' and e.chosen() == ('tree' if selected else None)
        page.click('#fit')
    # Only the release of a click on bare paper lets go, not the press.
    empty = e.paper()
    mouse.move(*empty)
    mouse.down()
    assert e.chosen() == 'tree'
    mouse.move(empty[0] + 3, empty[1] + 1)
    mouse.up()
    assert e.chosen() is None
    # Keys keep working after a button of the bars was clicked.
    page.click('#gridBtn')
    page.click('#gridBtn')
    a, x, y = e.camera()
    key.press('ArrowRight')
    key.press('+')
    b = e.camera()
    assert b[0] > a and b[1:] != [x, y]
    # 회전 leaves the focus on the button before it. Space is still the hand.
    page.click('#fit')
    e.click(tree)
    page.click('#gridBtn')
    page.click('#gridBtn')
    page.click('#turnObject')
    turned, angle = e.places(), page.inner_text('#degrees')
    before = e.camera()
    key.down('Space')
    e.drag(tree, (40, 30))
    key.up('Space')
    assert dist(e.camera()[1:], (before[1] + 40, before[2] + 30)) < 1.5
    assert e.places() == turned and e.chosen() == 'tree' and page.inner_text('#degrees') == angle


def picking(e):
    """The ground is held down, loose things are not, and the selection is what a drag moves."""
    page, key = e.page, e.page.keyboard
    e.load(STREET)
    start = e.places()
    street = e.point(-9000, 0)
    e.pans(street)
    e.click(street)
    assert e.chosen() == 'road'
    e.drag(street, (45, 26))
    moved = e.places()
    assert moved['road'] != start['road'] and moved['car'] != start['car'], 'Traffic goes along'
    assert all(moved[i] == start[i] for i in ('villa', 'bench', 'tree'))
    key.press('Control+z')
    assert e.places() == start and e.chosen() == 'road', 'Undo keeps the selection'
    key.press('Control+Shift+z')
    assert e.places() == moved and e.chosen() == 'road'
    key.press('Control+z')
    # What stands on the chosen street still goes on its own.
    e.drag(e.point(6000, 1700, 700), (-50, -29))
    after = e.places()
    assert [i for i in start if after[i] != start[i]] == ['car'] and e.chosen() == 'car', after
    key.press('Control+z')
    page.click('#pointer')
    assert e.chosen() is None
    for name, at in (('tree', e.point(9000, -14000, 2500)), ('car', e.point(6000, 1700, 700))):
        e.drag(at, (-50, 30))
        after = e.places()
        assert [i for i in start if after[i] != start[i]] == [name] and e.chosen() == name
        key.press('Control+z')
        page.click('#pointer')
    # The bench is hidden by the villa. Selected, it still is what moves.
    bench = e.point(-8300, -20300, 300)
    e.click(bench)
    assert e.chosen() == 'villa', 'A click takes what lies in front'
    page.mouse.move(*bench)
    key.down('Shift')
    page.mouse.click(*bench)
    key.up('Shift')
    assert e.chosen() == 'bench'
    e.drag(bench, (-60, 34))
    after = e.places()
    assert [i for i in start if after[i] != start[i]] == ['bench'], after
    key.press('Control+z')
    e.click(bench)
    assert e.chosen() == 'villa'
    # The gaps between the bars of a fence belong to the fence.
    e.load([['fence', 'street_furniture.fence', 0, 0, {}]])
    gap = page.evaluate('''()=>{
      const all=[...document.querySelectorAll('#draw [data-id=fence]')].map(n=>n.getBoundingClientRect())
      const on=(x,y)=>!!document.elementFromPoint(x,y)?.closest('[data-id=fence]')
      const l=Math.min(...all.map(b=>b.left)),t=Math.min(...all.map(b=>b.top)),r=Math.max(...all.map(b=>b.right)),b=Math.max(...all.map(b=>b.bottom))
      for(let x=l;x<r;x++)for(let y=t;y<b;y++)if(!on(x,y)&&on(x-5,y)&&on(x+5,y))return [x,y]
    }''')
    e.click(gap)
    assert e.chosen() == 'fence', gap


def turning(e, codes):
    """Four presses on one spot of the screen are one full turn."""
    page = e.page
    for code in codes:
        e.load([['it', code, 0, 0, {}]])
        spot = page.evaluate('''()=>{
          let best
          for(const n of document.querySelectorAll('#draw [data-id=it]')){
            const b=n.getBoundingClientRect()
            for(let i=1;i<16;i++)for(let j=1;j<16;j++){
              const x=b.left+b.width*i/16,y=b.top+b.height*j/16,d=Math.hypot(i-8,j-8)
              if((!best||d<best[2])&&document.elementFromPoint(x,y)?.closest('[data-id=it]'))best=[x,y,d]
            }
          }
          return best.slice(0,2)
        }''')
        e.click(spot)
        assert e.chosen() == 'it', code
        first, camera, button = e.save(), e.camera(), e.middle('#turnObject')
        for turn in (90, 180, 270, 0):
            hit = page.evaluate('p=>document.elementFromPoint(...p)?.closest("button")?.id', list(button))
            assert hit == 'turnObject', (code, turn, hit)
            e.click(button)
            assert e.chosen() == 'it' and e.camera() == camera, (code, turn)
            assert e.save()[0]['rotation'] == turn, (code, turn)
        assert e.save()[0]['position'] == first[0]['position'], code
        page.keyboard.press('Control+z')
        assert e.chosen() == 'it' and e.save()[0]['rotation'] == 270


def drawing(e):
    """Bars only float above the paper, and a brush outlasts a mistake."""
    page = e.page
    c = page.locator('#canvas').bounding_box()
    mid = c['x'] + c['width'] / 2, c['y'] + c['height'] / 2 + 30
    bars = ['.tools', '.zoom', '.canvasNotes'] + (['#environment'] if e.touch else ['#lightPanel', '.footTools'])
    for bar in bars:
        page.evaluate('()=>blank.click()')
        e.arm('road.straight')
        # Along a street direction, so that it stays straight, from bare paper towards the bar.
        end = e.middle(bar)
        start = next(at for far in (300, 200, 160) for u in (.866, -.866) for v in (.5, -.5)
                     for at in [(end[0] + far * u, end[1] + far * v)]
                     if page.evaluate('([x,y])=>[[0,0],[30,0],[-30,0],[0,30],[0,-30]].every(([a,b])=>document.elementFromPoint(x+a,y+b)===canvas)', list(at)))
        e.drag(start, (end[0] - start[0], end[1] - start[1]), release=False)
        page.wait_for_selector(bar + '.glass')
        e.lift()
        assert not page.locator('.glass').count()
        # The asphalt lies under the hand, with the bar standing on top of it.
        under = page.evaluate('''p=>document.elementsFromPoint(...p).some(n=>n.closest('#draw .unit'))''', list(end))
        assert under and e.save() and e.armed(), (bar, e.hint())
    # A brush at the edge of the window pulls the paper along, and only there.
    page.evaluate('()=>blank.click()')
    e.arm('road.straight')
    far = c['x'] + c['width'] - 4 - mid[0]
    e.drag(mid, (far, far * .577), release=False)
    still = e.camera()
    page.wait_for_timeout(250)
    assert dist(e.camera()[1:], still[1:]) > 30
    e.move(mid)
    page.wait_for_timeout(120)
    still = e.camera()
    page.wait_for_timeout(250)
    assert e.camera() == still, 'The paper stops as soon as the hand comes back'
    e.lift()
    assert e.save() and e.armed() and e.camera() == still
    # A stroke that ends on the list is drawn up to the edge of the paper, whatever draws it.
    box = page.locator('#library').bounding_box()
    for code, brush in (('road.straight', ''), ('sidewalk.paving', ''), ('sidewalk.paving', 'site'), ('building.villa', '')):
        for over in (4, 60):
            page.evaluate('()=>blank.click()')
            page.evaluate("()=>document.querySelector('#tiles [data-brush=site]').click()") if brush else e.arm(code)
            end = (box['x'] + 60, box['y'] + over) if e.touch else (box['x'] + box['width'] - over, mid[1] + 40)
            e.drag(mid, (end[0] - mid[0], end[1] - mid[1]), release=False)
            page.wait_for_timeout(60)
            assert '취소' not in page.inner_text('#readout'), (code, over)
            e.lift()
            assert e.save() and e.armed(), (code, over, e.hint())
            page.evaluate('()=>undo.click()')
            assert e.save() == [], (code, over)
    if not e.touch:
        several(e, mid)
    angle = page.inner_text('#degrees')
    # Where no bar is, a stroke starts: also right beside the light in its corner.
    light = page.locator('#environment' if e.touch else '#lightPanel').bounding_box()
    for beside in (3, 12, 26):
        page.evaluate('()=>blank.click()')
        e.arm('road.straight')
        e.drag((light['x'] - beside, light['y'] + 20), (-170, -98))
        assert e.save() and page.inner_text('#degrees') == angle, beside
    # A press beside a tick of the dial turns the view, once, and the brush stays in the hand.
    b = page.locator('#dial').bounding_box()
    for u, v, to in ((.8, .8, '135°'), (.8, .2, angle)):
        e.click((b['x'] + b['width'] * u, b['y'] + b['height'] * v))
        page.wait_for_function('to=>degrees.textContent===to', arg=to)
        assert e.armed()
        page.wait_for_timeout(420)
    for code in BRUSHES:
        page.evaluate('()=>blank.click()')
        if code.startswith('crossing.'):
            e.arm('road.straight')
            e.drag((mid[0] - 90, mid[1] - 52), (180, 104))
        elif code.startswith('landscape.tree_'):
            e.arm('landscape.tree')
            e.click(mid)
        e.arm(code)
        before = e.save()
        e.click(mid)
        assert e.save() != before, code
        e.press('#undo')
        assert e.save() == before and e.armed(), (code, 'leaves the hand after undo')
        assert '계속할 수 있어요' in e.hint(), (code, e.hint())
        e.click(mid)
        assert e.save() != before, (code, 'again')


def several(e, mid):
    """A second mouse button during a stroke, a move or a turn changes nothing, whichever is let go first."""
    page, mouse = e.page, e.page.mouse

    def pull(other, first, button='left'):
        """From the middle to a place 200 px away, with another button in between."""
        mouse.move(*mid)
        mouse.down(button=button)
        mouse.move(mid[0] + 60, mid[1] + 35, steps=3)
        if other:
            mouse.down(button=other)
        mouse.move(mid[0] + 120, mid[1] + 69, steps=3)
        if other and not first:
            mouse.up(button=other)
            page.wait_for_timeout(30)
        mouse.move(mid[0] + 200, mid[1] + 115, steps=3)
        mouse.up(button=button)
        if other and first:
            page.wait_for_timeout(30)
            mouse.move(mid[0] + 40, mid[1] - 90, steps=2)
            mouse.up(button=other)
        page.wait_for_timeout(60)

    def drawn():
        return [[o[k] for k in ('code', 'position', 'rotation')] + [o['options'].get('lengthMm')] for o in e.save()]

    others = [(b, first) for b in ('middle', 'right') for first in (False, True)]
    for code in ('road.straight', 'sidewalk.paving'):
        results = []
        for other in [(None, False)] + others:
            page.evaluate('()=>blank.click()')
            e.arm(code)
            pull(*other)
            results.append(drawn())
            assert e.armed() and page.inner_text('#degrees') == '45°', (code, other)
        assert results[0] and all(r == results[0] for r in results), (code, results)
    # The same for something that is carried, and one step back takes it home.
    page.evaluate('()=>blank.click()')
    e.arm('landscape.tree')
    e.click(mid)
    page.evaluate('()=>finishPick.click()')
    home, ends = e.places(), []
    for other in [(None, False)] + others:
        pull(*other)
        ends.append(e.places())
        page.evaluate('()=>undo.click()')
        assert e.places() == home, other
    assert ends[0] != home and all(r == ends[0] for r in ends), ends
    # The left button joins a turn of the view.
    page.click('#turnSnap')
    seen = []
    for other in ((None, False), ('left', False), ('left', True)):
        page.click('#chooseView')
        page.click('#resetView') if page.is_enabled('#resetView') else page.click('#chooseView')
        pull(*other, button='right')
        seen.append(page.inner_text('#degrees'))
        assert e.places() == home and page.is_hidden('#inspector'), other
    assert len(set(seen)) == 1 and seen[0] != '45°', seen
    # A new page starts with the first view, as straight as it was.
    page.evaluate('()=>blank.click()')
    assert page.inner_text('#degrees') == '45°' and page.is_disabled('#resetView')
    page.click('#turnSnap')
    # Looking through the shelves lets go of nothing but the brush.
    e.arm('landscape.tree')
    e.click(mid)
    page.evaluate('()=>finishPick.click()')
    e.click(mid)
    chosen = e.chosen()
    for shelf in ('road', 'building', 'all'):
        page.click(f'#categories [data-shelf="{shelf}"]')
        assert chosen and e.chosen() == chosen, shelf
    e.arm('landscape.tree')
    page.click('#categories [data-shelf="road"]')
    assert not e.armed()
    page.click('#categories [data-shelf="all"]')


def maps(e):
    """An imported plan stays put until a shape of it has been chosen."""
    page, key = e.page, e.page.keyboard
    e.load(shapes=PLAN)
    start = e.save()
    house, street = e.point(-10500, -10500, 3000), e.point(-14000, 1750)
    for at in (house, street):
        e.pans(at, (40, 24))
        assert e.chosen() is None
    for at, linked in ((house, 0), (street, 1)):
        e.click(at)
        assert e.chosen() == 'map'
        e.drag(at, (30, 18))
        moved = e.save()
        changed = [i for i, s in enumerate(start) if s['points'] != moved[i]['points']]
        assert len(changed) == 1 + linked, changed
        assert ('이어진 차도 1개도 함께 움직였어요.' in e.hint()) == bool(linked), e.hint()
        page.evaluate('()=>undo.click()')
        assert e.save() == start and e.chosen() == 'map', 'Undo keeps a chosen shape'
        page.evaluate('()=>redo.click()')
        assert e.save() == moved and e.chosen() == 'map'
        page.evaluate('()=>undo.click()')
        if not e.touch:
            e.drag(at, (30, 18), release=False)
            key.press('Escape')
            page.mouse.up()
            assert e.save() == start and e.chosen() == 'map', 'Esc takes back the drag, not the choice'
        page.evaluate('()=>pointer.click()')
        assert e.chosen() is None
    # A house that ends up on a street is let be, but not without a word.
    e.click(house)
    on = e.point(-14000, 1750, 3000)
    e.drag(house, (on[0] - house[0], on[1] - house[1]))
    assert e.save() != start and '건물 1동이 새로 길과 겹쳐요.' in e.hint(), e.hint()
    page.evaluate('()=>undo.click()')
    assert e.save() == start
    page.evaluate('()=>pointer.click()')
    if e.touch:
        # A little house below its own handles: its middle still moves it.
        small = e.point(15400, -7900, 1500)
        e.click(small)
        assert e.chosen() == 'map'
        e.drag(small, (30, 18))
        before, after = start[3]['points'], e.save()[3]['points']
        shift = {(b[0] - a[0], b[1] - a[1]) for a, b in zip(before, after)}
        assert len(shift) == 1 and shift != {(0, 0)}, shift


def fingers(e):
    """On a phone a bar is never far from the second finger."""
    page = e.page
    e.load(STREET)
    start, zoom = e.places(), lambda: e.camera()[0]
    villa, street = e.point(-2000, -14000, 6000), e.point(-9000, 0)
    for at in (villa, street, e.point(9000, -14000, 2500)):
        e.pans(at, (36, 24))
    e.click(villa)
    assert e.chosen() == 'villa'
    e.drag(villa, (30, 17))
    assert [i for i, p in e.places().items() if p != start[i]] == ['villa']
    page.evaluate('()=>undo.click()')
    assert e.places() == start and e.chosen() == 'villa'

    def pinch(a, b, hold=30):
        """Both fingers go 40 px towards each other. Returns the zoom that asks for."""
        far = dist(a, b)
        u, v = (b[0] - a[0]) / far, (b[1] - a[1]) / far
        # The time between the two fingers counts. It is told to the browser, so that a busy computer cannot stretch it.
        down = time.time()
        e.fingers('Start', a, at=down)
        page.wait_for_timeout(hold)
        e.fingers('Start', a, b, at=down + hold / 1000)
        for i in range(1, 9):
            e.fingers('Move', (a[0] + u * 5 * i, a[1] + v * 5 * i), (b[0] - u * 5 * i, b[1] - v * 5 * i),
                      at=down + (hold + 8 * i) / 1000)
            page.wait_for_timeout(8)
        e.fingers('End', at=down + (hold + 80) / 1000)
        page.wait_for_timeout(80)
        return (far - 80) / far

    # `selected` is what would be dragged if the pinch were missed.
    for selected in ('villa', None):
        if not selected:
            page.evaluate('()=>pointer.click()')
        for bar in ('#dial', '#environment', '.tools', '.zoom', '.footTools', '#library', '#undo'):
            page.evaluate('()=>fit.click()')
            villa, before = e.point(-2000, -14000, 6000), zoom()
            wanted = pinch(villa, e.middle(bar))
            assert abs(zoom() / before - max(.3, wanted)) < .04, (selected, bar, zoom() / before, wanted)
            assert e.places() == start and e.chosen() == selected, (selected, bar)
    # The first finger may be the one that hits a button, which must not go off.
    page.evaluate('()=>fit.click()')
    angle = page.inner_text('#degrees')
    for bar in ('#undo', '#increase', '#dial', '#environment', '#tiles button'):
        page.evaluate('()=>fit.click()')
        before = zoom()
        wanted = pinch(e.middle(bar), e.point(-9000, 0))
        page.wait_for_timeout(450)
        assert abs(zoom() / before - max(.3, wanted)) < .04, bar
        assert e.places() == start and not e.armed() and page.inner_text('#degrees') == angle, bar
    # Spreading two fingers on the palette does not blow up the page.
    b = page.locator('#library').bounding_box()
    y = b['y'] + b['height'] - 50
    e.fingers('Start', (150, y), (240, y))
    for i in range(1, 9):
        e.fingers('Move', (150 - i * 8, y), (240 + i * 8, y))
        page.wait_for_timeout(8)
    e.fingers('End')
    page.wait_for_timeout(200)
    assert page.evaluate('()=>visualViewport.scale') == 1
    # A pinch in the middle of a stroke ends the stroke where it was and keeps the brush.
    page.evaluate('()=>blank.click()')
    e.arm('road.straight')
    c = page.locator('#canvas').bounding_box()
    at = c['x'] + 90, c['y'] + 190
    e.drag(at, (60, 36), release=False)
    at = at[0] + 60, at[1] + 36
    low = e.middle('#library')
    e.fingers('Start', at, low)
    for i in range(1, 9):
        e.fingers('Move', at, (low[0], low[1] - 5 * i))
        page.wait_for_timeout(8)
    e.fingers('End')
    page.wait_for_timeout(80)
    assert len(e.save()) == 1 and e.armed()
    page.evaluate('()=>undo.click()')
    assert e.save() == [] and e.armed()
    e.drag((c['x'] + 90, c['y'] + 190), (170, 98))
    assert len(e.save()) == 1


def check(browser, source, touch=False):
    e = Editor(browser, source, touch)
    if touch:
        fingers(e)
        turning(e, ['building.villa', 'street_furniture.streetlight'])
    else:
        looking(e)
        picking(e)
        turning(e, ['building.villa', 'street_furniture.streetlight', 'street_furniture.shade', 'building.commercial'])
    drawing(e)
    maps(e)
    e.close()
    print('PASS', source, '· phone' if touch else '· desktop',
          '· panning, picking, dragging, strokes under bars, turning in place, undo and maps')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            for source in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(browser, source)
            check(browser, 'index.html', touch=True)
        finally:
            browser.close()
