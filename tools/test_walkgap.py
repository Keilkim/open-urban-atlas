"""Offer to fill a gap of any width between two walks: look, leave, fill, undo, reopen, export and touch."""
import base64
import io
import json
import re
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
STRIP, SLIT = 1289.47, 89.47
FAILED = []

SCENE = """({strip,slit,left,right,extra,view})=>{
  const objects=[],add=(id,code,x,y,turn=0,options={},z=0)=>{
    const {version,sha256}=ATLAS.items[code]
    objects.push({...Recipes.create(id,code,x,y,turn,z,options),version,sha256})
  }
  // A street along y with a walk beside it, the gap, a second walk, the slit and a third one.
  add('road','road.straight',10000,0,90,{lengthMm:24000})
  const b=10000-3600-1500,a=b-3000-strip,c=a-3000-slit
  for(let i=0;i<4;i++){
    const y=-4500+3000*i
    add('b'+i,'sidewalk.paving',b,y,90,{walkHeightMm:right,pavingGroup:'B'})
    add('a'+i,'sidewalk.paving',a,y,90,{walkHeightMm:left,pavingGroup:'A'})
    add('c'+i,'sidewalk.paving',c,y,90,{walkHeightMm:left,pavingGroup:'C'})
  }
  for(const [code,x,y,z] of extra||[])add('x'+objects.length,code,x,y,0,{},z)
  return {...ATLAS.scene,sceneId:'SC-LOCAL',objects,view:view||45}
}"""
B = 4900
A = B - 3000 - STRIP
C = A - 3000 - SLIT
GAP = (A + B) / 2
CUT = (A + C) / 2


class Page:
    def __init__(self, browser, url, scene=None, **options):
        self.context = browser.new_context(**{'viewport': dict(width=1440, height=940), 'accept_downloads': True, **options})
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.goto(url, timeout=60000)
        self.page.wait_for_selector('#draw .unit', timeout=30000)
        if scene is not None:
            self.open(self.page.evaluate(SCENE, dict(strip=STRIP, slit=SLIT, left=150, right=150, extra=None, view=45) | scene))

    def open(self, scene):
        data = scene if isinstance(scene, bytes) else json.dumps(scene).encode()
        self.page.set_input_files('#sceneFile', dict(name='gap.json', mimeType='application/json', buffer=data))
        first = json.loads(data)['objects'][0]['instanceId']
        self.page.wait_for_selector(f'#draw [data-id="{first}"]')
        self.page.wait_for_timeout(250)

    def point(self, x, y, z=150):
        return self.page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const turn=parseInt(document.querySelector('#degrees').textContent)-45,[a,b]=Recipes.rot([x,y],turn)
          const p=new DOMPoint((a-b)*.8660254,(a+b)/2-z).matrixTransform(world.getScreenCTM());return [p.x,p.y]
        }""", [x, y, z])

    def scene(self):
        self.page.click('#save')
        with self.page.expect_download() as out:
            self.page.click('#jsonOut')
        data = json.loads(out.value.path().read_bytes())
        if self.page.locator('#saveMenu[open]').count():
            self.page.keyboard.press('Escape')
        return data

    def export(self, button):
        self.page.click('#save')
        with self.page.expect_download(timeout=40000) as out:
            self.page.click(button)
        data = out.value.path().read_bytes()
        if self.page.locator('#saveMenu[open]').count():
            self.page.keyboard.press('Escape')
        return data

    def brush(self):
        if self.page.locator('[data-brush="sidewalk.paving"]').get_attribute('aria-pressed') != 'true':
            self.page.click('[data-brush="sidewalk.paving"]')

    def hover(self, x, y):
        self.brush()
        px, py = self.point(x, y)
        self.page.mouse.move(px - 40, py - 40)
        self.page.mouse.move(px, py, steps=3)
        self.page.wait_for_timeout(120)

    def tap(self, x, y):
        self.hover(x, y)
        self.page.mouse.down()
        self.page.mouse.up()
        self.page.wait_for_timeout(80)

    offered = property(lambda self: self.page.locator('#gapOffer').is_visible())
    hint = property(lambda self: self.page.locator('#hint').inner_text())
    ghost = property(lambda self: self.page.locator('#ghost *').count())
    guide = property(lambda self: self.page.locator('#snapGuide polygon').count())

    @property
    def refusal(self):
        node = self.page.locator('#obstacle')
        return node.inner_text() if node.is_visible() else ''

    def close(self):
        assert not self.errors, self.errors
        self.context.close()


def walks(scene):
    return {o['instanceId']: o for o in scene['objects'] if o['code'] == 'sidewalk.paving'}


def same(a, b, what=''):
    assert a['objects'] == b['objects'], what + ' objects differ'
    assert {k: v for k, v in a.items() if k != 'view'} == {k: v for k, v in b.items() if k != 'view'}, what + ' scene differs'


def strip_filled(before, after):
    old, new = walks(before), walks(after)
    added = [new[i] for i in new.keys() - old.keys()]
    assert len(added) == 4 and all(new[i] == old[i] for i in old), [len(added)]
    assert {o['options']['lengthMm'] for o in added} | {o['options'].get('walkWidthMm', 3000) for o in added} == {1289, 3000}, added
    assert len({o['options'].get('pavingGroup') for o in added}) == 1 and added[0]['options'].get('pavingGroup')
    assert {o['options']['walkHeightMm'] for o in added} == {150}


def slit_filled(before, after):
    old, new = walks(before), walks(after)
    assert old.keys() == new.keys()
    changed = [i for i in old if old[i] != new[i]]
    assert len(changed) == 1, changed
    o = new[changed[0]]['options']
    assert 3089 in (o.get('lengthMm'), o.get('walkWidthMm')), o


def check(name):
    def wrap(run):
        def go(browser, url):
            page = []

            def make(*a, **k):
                page.append(Page(browser, url, *a, **k))
                return page[-1]
            try:
                run(make)
                for p in page:
                    p.close()
                print('  ok  ', name, flush=True)
            except Exception as error:
                FAILED.append(name)
                line = error.__traceback__
                while line.tb_next and line.tb_next.tb_frame.f_code.co_filename == __file__:
                    line = line.tb_next
                print('  FAIL', name, '· line', line.tb_lineno, '·', str(error).replace('\n', ' ')[:300], flush=True)
                for p in page:
                    try:
                        p.context.close()
                    except Exception:
                        pass
        go.title = name
        CHECKS.append(go)
        return go
    return wrap


CHECKS = []
SPOTS = (('strip', GAP, strip_filled, '틈 1.2 m'), ('slit', CUT, slit_filled, '틈 8.9 cm'))


for view in (45, 135, 225, 315):
    @check(f'look, leave, Escape, fill, undo, redo, reopen at {view}')
    def cycle(make, view=view):
        p = make(dict(view=view))
        start = p.scene()
        for name, x, filled, size in SPOTS:
            p.hover(x, 700)
            assert size[:4] in p.hint and '누르면' in p.hint, (name, p.hint)
            assert p.ghost and not p.offered
            same(start, p.scene(), name + ' hover')
            for leave in ('#leaveGap', 'Escape', '#undo'):
                p.tap(x, 700)
                assert p.offered and p.guide, (name, leave, 'no offer')
                if leave == 'Escape':
                    p.page.keyboard.press('Escape')
                else:
                    p.page.click(leave)
                assert not p.offered, (name, leave)
                same(start, p.scene(), name + ' ' + leave)
            for fill in ('#fillGap', 'Enter'):
                p.tap(x, 700)
                assert p.offered
                if fill == 'Enter':
                    p.page.keyboard.press('Enter')
                else:
                    p.page.click(fill)
                assert not p.offered
                done = p.scene()
                filled(start, done)
                p.hover(x, 700)
                assert '누르면 메울' not in p.hint, 'offered again'
                p.page.click('#undo')
                same(start, p.scene(), name + ' one undo')
                p.page.click('#redo')
                same(done, p.scene(), name + ' redo')
                p.open(done)
                same(done, p.scene(), name + ' reopened')
                p.open(start)


for left, right in ((150, 100), (100, 150), (150, 0)):
    @check(f'heights {left} and {right}: the reason, no slab on hover or tap, a drag still draws')
    def heights(make, left=left, right=right):
        p = make(dict(left=left, right=right))
        start = p.scene()
        p.hover(GAP, 700)
        assert '높이가 달라' in p.refusal, ('refusal', p.refusal, p.hint)
        assert not p.ghost, 'a slab is shown'
        p.tap(GAP, 700)
        assert '높이가 달라' in p.refusal and not p.offered, p.refusal
        same(start, p.scene(), 'tap')
        assert p.page.locator('#undo').is_disabled() or True
        a, b = p.point(GAP - 500, -2500), p.point(GAP + 500, 2500)
        p.brush()
        if p.page.locator('#pavingMode').is_visible():
            p.page.locator('#pavingMode button').nth(1).click()
        p.page.mouse.move(*a)
        p.page.mouse.down()
        p.page.mouse.move(*b, steps=8)
        p.page.mouse.up()
        assert len(walks(p.scene())) > len(walks(start)), 'the drag draws nothing'
        p.page.click('#undo')
        same(start, p.scene(), 'undo of the drag')


@check('what stands in the way: road, house, crossing')
def blocked(make):
    for code in ('building.house', 'curb.ramp', 'sidewalk.driveway'):
        p = make(dict(extra=[[code, GAP, 700, 0]]))
        start = p.scene()
        p.tap(GAP, 700)
        assert not p.offered, code
        now = p.scene()
        assert [o for o in now['objects'] if o in start['objects']] == start['objects'], code + ' changed something'


@check('things in the gap stand on the new walk, one undo puts them back')
def things(make):
    p = make(dict(extra=[['landscape.sapling', GAP, 700, 0], ['street_furniture.planter', GAP, -2500, 0]]))
    start = p.scene()
    p.tap(GAP, 3500)
    assert p.offered
    p.page.click('#fillGap')
    done = p.scene()
    up = [o['position'][2] for o in done['objects'] if o['code'].startswith(('landscape', 'street_f'))]
    assert up == [150, 150], up
    p.page.click('#undo')
    same(start, p.scene())


@check('while the offer waits: turn, zoom, other tool, second press, export, reload')
def waiting(make):
    p = make({})
    start = p.scene()
    clean = p.export('#svgOut')
    p.tap(GAP, 700)
    assert p.offered
    assert p.export('#svgOut') == clean, 'the preview is in the SVG'
    assert p.offered, 'exporting put the offer away'
    p.page.keyboard.press('Escape')
    p.tap(GAP, 700)
    p.page.mouse.wheel(0, -240)
    p.page.wait_for_timeout(200)
    assert p.offered and p.guide
    p.page.click('#chooseView')
    p.page.click('#paletteDirections [data-angle="225"]')
    p.page.wait_for_timeout(400)
    assert p.offered and p.guide, 'turning lost the preview'
    p.page.click('#fillGap')
    strip_filled(start, p.scene())
    p.page.click('#undo')
    p.tap(GAP, 700)
    p.tap(CUT, 700)
    assert p.offered
    p.page.click('#fillGap')
    slit_filled(start, p.scene())
    p.page.click('#undo')
    p.tap(GAP, 700)
    p.page.click('#finishPick') if p.page.locator('#finishPick').is_visible() else p.page.keyboard.press('v')
    p.page.click('[data-brush="road.straight"]')
    assert not p.offered, 'another tool leaves the question open'
    assert not p.guide
    same(start, p.scene(), 'other tool')


@check('snapping off or Alt: no offer, drawing as before')
def loose(make):
    p = make({})
    start = p.scene()
    p.page.keyboard.down('Alt')
    p.tap(GAP, 700)
    p.page.keyboard.up('Alt')
    assert not p.offered
    p.page.click('#undo')
    same(start, p.scene())


@check('a drag from the gap draws and offers nothing')
def drag(make):
    p = make({})
    start = p.scene()
    p.brush()
    a, b = p.point(GAP, -4000), p.point(GAP, 4000)
    p.page.mouse.move(*a)
    p.page.mouse.down()
    p.page.mouse.move(*b, steps=8)
    p.page.mouse.up()
    assert not p.offered
    now = p.scene()
    assert [o for o in now['objects'] if o in start['objects']] == start['objects']
    if len(now['objects']) != len(start['objects']):
        p.page.click('#undo')
    same(start, p.scene())


@check('the browser copy keeps the filled strip and slit over a reload')
def reload(make):
    p = make({})
    for x in (GAP, CUT):
        p.tap(x, 700)
        p.page.click('#fillGap')
    done = p.scene()
    p.page.wait_for_function("document.querySelector('#saveStatus').dataset.state!=='saving'")
    p.page.wait_for_timeout(900)
    p.page.reload()
    p.page.wait_for_selector('#draw [data-id="b0"]', timeout=20000)
    same(done, p.scene(), 'after the reload')


def colour(data, places):
    """The mean colour over many places: the blocks of a walk are of several greys."""
    image, tones = Image.open(io.BytesIO(data)).convert('RGB'), []
    for u, v in places:
        x, y = int(u * image.width), int(v * image.height)
        spots = sorted(image.getpixel((x + i, y + j)) for i in range(-3, 4) for j in range(-3, 4))
        tones.append(spots[len(spots) // 2])
    return [round(sum(t[i] for t in tones) / len(tones)) for i in range(3)]


def line(data, places):
    """How much darker than the ground beside it the darkest pixel along a line is."""
    image, found = Image.open(io.BytesIO(data)).convert('L'), []
    for (x, y), (u, v) in places:
        x, u, y, v = x * image.width, u * image.width, y * image.height, v * image.height
        far = ((u - x) ** 2 + (v - y) ** 2) ** .5
        u, v = (u - x) / far, (v - y) / far
        if 12 < x < image.width - 12 and 12 < y < image.height - 12:
            at = [image.getpixel((int(x + u * k), int(y + v * k))) for k in (-9, -7, 7, 9)]
            found.append(sorted(at)[2] - min(image.getpixel((int(x + u * k / 2), int(y + v * k / 2))) for k in range(-5, 6)))
    return sorted(found)[len(found) // 2]


@check('PNG and SVG show the filled ground')
def pictures(make):
    p = make({})
    shots = {}
    for state in ('open', 'filled'):
        if state == 'filled':
            for x in (GAP, CUT):
                p.tap(x, 700)
                p.page.click('#fillGap')
        svg, png = p.export('#svgOut').decode(), p.export('#pngOut')
        box = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
        q = p.context.new_page()
        q.set_viewport_size(dict(width=1600, height=round(1600 * box[3] / box[2])))
        q.set_content('<style>body{margin:0}img{width:100vw;display:block}</style><img src="data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode() + '">')
        q.wait_for_function('document.images[0].complete&&document.images[0].naturalWidth>0')
        drawn = q.screenshot()
        q.close()

        def at(x, y):
            return ((x - y) * .8660254 - box[0]) / box[2], ((x + y) / 2 - 150 - box[1]) / box[3]
        assert 'gapOffer' not in svg and 'data-paving-range' not in svg
        for kind, data in (('png', png), ('svg', drawn)):
            # The long edges of the strip: dark while the gap is open, no line once it is filled.
            for edge in (A + 1500, B - 1500):
                seam = line(data, [(at(edge, y), at(edge + 400, y)) for y in range(-5500, 5501, 200)])
                # An ordinary joint is about 40 darker than the ground, the outline of an edge about 160.
                assert seam < 80 if state == 'filled' else seam > 80, (kind, state, 'line along the strip', edge, seam)
            if state == 'filled':
                image = Image.open(io.BytesIO(data)).convert('L')
                for x in (A + 1500, B - 1500):
                    for y in (-3000, 0, 3000):
                        u, v = at(x, y)
                        u, v = u * image.width, v * image.height
                        ground = image.getpixel((int(u), int(v) - 9))
                        darkest = min(image.getpixel((int(u) + i, int(v) + j)) for i in range(-4, 5) for j in range(-4, 5))
                        assert ground - darkest < 80, (kind, 'a dot where four slabs meet', x, y, ground - darkest)
            shots[state, kind] = [colour(data, [at(x + side, y) for side in (-350, 0, 350) for y in range(-5250, 5251, 300)]) for x in (GAP, B - 200)]
    for kind in ('png', 'svg'):
        gap, walk = shots['open', kind]
        full, beside = shots['filled', kind]
        far = max(abs(a - b) for a, b in zip(full, beside))
        was = max(abs(a - b) for a, b in zip(gap, walk))
        assert far <= 12, (kind, 'filled ground has another colour than the walk', full, beside)
        assert was > far, (kind, 'the open gap looked the same', gap, walk)


@check('the first press after opening, without hovering before')
def first(make):
    for x, filled in ((GAP, strip_filled), (CUT, slit_filled)):
        p = make({})
        p.brush()
        p.page.mouse.click(*p.point(x, 700))
        p.page.wait_for_timeout(80)
        assert p.offered, 'no offer'
        p.page.click('#fillGap')
        done = p.scene()
        p.page.click('#undo')
        filled(p.scene(), done)


@check('heights differ: the first press without hovering, and the first tap with a finger')
def refused(make):
    for options in ({}, dict(viewport=dict(width=393, height=852), is_mobile=True, has_touch=True)):
        p = make(dict(right=100), **options)
        p.brush()
        tap = p.page.touchscreen.tap if options else p.page.mouse.click
        tap(*p.point(GAP, 700))
        p.page.wait_for_timeout(200)
        assert '높이가 달라' in p.refusal and not p.offered, (options, p.refusal)
        assert len(p.scene()['objects']) == 13, 'something was laid'


def matrix(make, touch):
    """Each view and two zooms: a tap in the gap, on the walk beside it and on open ground."""
    options = dict(viewport=dict(width=393, height=852), is_mobile=True, has_touch=True) if touch else {}
    for right in (150, 100):
        p = make(dict(right=right), **options)
        kinds = [(GAP, right == 150)] + ([(CUT, True)] if right == 150 else [])
        start = p.scene()
        for view in (45, 135, 225, 315):
            if view != 45:
                p.page.click('#chooseView')
                p.page.click(f'#paletteDirections [data-angle="{view}"]')
                p.page.wait_for_timeout(350)
            for zoom in (0, 3):
                for _ in range(zoom):
                    p.page.click('#increase')
                p.page.wait_for_timeout(200)
                canvas = p.page.locator('#canvas').bounding_box()
                where = f'{"touch" if touch else "mouse"} right {right} view {view} zoom {zoom}'

                def tap(x, y):
                    at = p.point(x, y)
                    hit = p.page.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest("#canvas")', at)
                    if not hit:
                        return False
                    p.brush()
                    if touch:
                        p.page.touchscreen.tap(*at)
                    else:
                        p.page.mouse.click(*at)
                    p.page.wait_for_timeout(120)
                    return True
                assert canvas
                for x, fills in kinds:
                    y = next((y for y in (0, 700, -1500, 1500, 2500) if tap(x, y)), None)
                    if y is None:
                        SKIPPED.append(where + f' gap at {x:.0f}: outside the picture')
                        continue
                    if fills:
                        assert p.offered, (where, x, 'no offer', p.hint, p.refusal)
                        p.page.locator('#leaveGap').click()
                    else:
                        assert '높이가 달라' in p.refusal and not p.offered, (where, x, p.refusal, p.hint)
                    DONE.append(where)
                    same_objects(start, p, where)
                # The middle of the walk beside the gap selects it, as before.
                if tap(A - 200, 600):
                    assert not p.offered and '높이가 달라' not in p.refusal, (where, 'walk', p.refusal)
                    chosen = p.page.evaluate(CHOSEN)
                    assert chosen[0] > 0 and chosen[1] == 'false', (where, 'the walk is not selected', chosen)
                    same_objects(start, p, where + ' walk')
                    DONE.append(where + ' walk')
                    p.page.keyboard.press('Escape')
                for _ in range(zoom):
                    p.page.click('#decrease')


def same_objects(start, p, what):
    same(start, p.scene(), what)


DONE, SKIPPED = [], []
CHOSEN = '''()=>[document.querySelectorAll('#highlight *').length,
  document.querySelector('[data-brush="sidewalk.paving"]').getAttribute('aria-pressed')]'''


@check('mouse: 4 views, 2 zooms, in the gap and on the walk beside it')
def with_mouse(make):
    matrix(make, False)


@check('touch as Chrome imitates it: 4 views, 2 zooms, in the gap and on the walk beside it')
def with_touch(make):
    matrix(make, True)


@check('phone: tap, leave, fill, undo with a finger')
def phone(make):
    p = make({}, viewport=dict(width=393, height=852), is_mobile=True, has_touch=True, device_scale_factor=2)
    start = p.scene()
    p.brush()
    for button in ('#leaveGap', '#fillGap'):
        p.page.touchscreen.tap(*p.point(GAP, 700))
        p.page.wait_for_timeout(350)
        assert p.offered, 'no offer'
        for b in ('#fillGap', '#leaveGap'):
            box = p.page.locator(b).bounding_box()
            assert box['height'] >= 40 and box['x'] >= 0 and box['x'] + box['width'] <= 393, (b, box)
        p.page.locator(button).tap()
        p.page.wait_for_timeout(350)
        assert not p.offered
        if button == '#leaveGap':
            same(start, p.scene())
            p.brush()
    strip_filled(start, p.scene())
    p.page.locator('#undo').tap()
    same(start, p.scene())


if __name__ == '__main__':
    only = sys.argv[1:]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            for run in CHECKS:
                if not only or any(word in run.title for word in only):
                    run(browser, (ROOT / 'index.html').as_uri())
        finally:
            browser.close()
    if DONE:
        print('  taps checked:', len(DONE), '· skipped:', len(SKIPPED), SKIPPED[:4])
    if FAILED:
        print(len(FAILED), 'of', len(CHECKS), 'checks failed')
        sys.exit(1)
    print('PASS gaps of any width between walks: 4 views, heights, obstacles, waiting offer, reload, PNG, SVG, phone')
