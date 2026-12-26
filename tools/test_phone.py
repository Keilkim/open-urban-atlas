"""The editor in the hand, on phones and tablets: the panel takes the place of the
palette, so what is edited stays in view, and every main control has a name and
room for a finger."""
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BARS = '.topbar button:not(#traceBadge),.tools button,#dial,#environment,#closeLight,#noLight,#lightMore,.footTools button,.zoom button,#pickTools button,#objectTools button,#categories button,.find button,#tiles .tile,#tiles .siteCard'

# Visible controls, their size, what a finger hits in their middle and their name.
# A card further down the list is not in view yet.
CONTROLS = """selector=>[...document.querySelectorAll(selector)].flatMap(n=>{
  const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
  const list=n.closest('#tiles')?.getBoundingClientRect()
  if(!r.width||!r.height||getComputedStyle(n).visibility==='hidden'||x<0||x>innerWidth||y<0||y>innerHeight)return []
  if(list&&(x<list.left||x>list.right||y<list.top||y>list.bottom))return []
  const under=[...n.querySelectorAll('*')].map(k=>getComputedStyle(k,'::after').content).concat(getComputedStyle(n,'::after').content)
  const word=(n.innerText||'').trim()||(n.dataset.name&&under.some(c=>c.includes(n.dataset.name))?n.dataset.name:'')
  return [{name:n.id||n.dataset.shelf||n.dataset.code||n.className,word,label:n.getAttribute('aria-label')||'',
    w:Math.round(r.width*10)/10,h:Math.round(r.height*10)/10,left:r.left,right:r.right,hit:n.contains(document.elementFromPoint(x,y))}]
})"""

# Text that a reader sees: the size of every line with letters in it. The letters
# of a chart shrink with it. The drawing and the one letter on the dial do not count.
TEXT = """()=>[...document.querySelectorAll('body *')].flatMap(n=>{
  const chart=n.tagName==='text'&&!n.closest('#draw,#ghost,#tiles,#dial')&&n.getScreenCTM()
  if(!chart&&n.closest('svg,script,style,.srOnly,option,datalist'))return []
  const words=[...n.childNodes].filter(k=>k.nodeType===3&&k.data.trim()).map(k=>k.data.trim()).join(' ')
  const r=n.getBoundingClientRect(),s=getComputedStyle(n)
  const size=parseFloat(s.fontSize)*(chart?Math.hypot(chart.b,chart.d):1)
  if(!words||!size||r.width<2||r.height<2||s.visibility==='hidden'||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return []
  return [{words:words.slice(0,30),size}]
})"""

def patient(page):
    """Every tap has to arrive as a click. Chrome on Linux and Android swallows the one
    after a quick stroke, if it takes the stroke for a fling."""
    page.add_init_script("window.clicks=0;addEventListener('click',()=>clicks++,true)")
    tap = page.tap

    def wait(selector):
        count = page.evaluate('clicks')
        tap(selector)
        page.wait_for_function('n=>clicks>n', arg=count)
    page.tap = wait


# Parts of BARS that were looked at on some screen.
seen = set()


def check(browser, width, height):
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True,
                            reduced_motion='reduce')
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    patient(page)
    cdp = page.context.new_cdp_session(page)
    where, tablet = (width, height), width > 720 and height > 490

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def drag(*points):
        for index, (x, y) in enumerate(points):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if index else 'touchStart',
                                                  'touchPoints': [dict(x=x, y=y, id=1)]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    def box(selector):
        return page.locator(selector).first.bounding_box()

    def overlap(a, b):
        return max(0, min(a['x']+a['width'], b['x']+b['width'])-max(a['x'], b['x'])) * \
               max(0, min(a['y']+a['height'], b['y']+b['height'])-max(a['y'], b['y']))

    def readable(state):
        small = [t for t in page.evaluate(TEXT) if t['size'] < 12]
        assert not small, (where, state, small)

    def large(state):
        """Every main control fits a finger and says what it does. A screen of
        320 px has room for seven buttons of 33 px side by side. On a tablet
        the short names stand beside the icons, as in a wide window."""
        found = page.evaluate(CONTROLS, BARS)
        assert len(found) > 20, (where, state, len(found))
        seen.update(page.evaluate('parts=>parts.filter(part=>[...document.querySelectorAll(part)].some(n=>n.checkVisibility({visibilityProperty:true})))', BARS.split(',')))
        for c in found:
            assert c['hit'], (where, state, c)
            if tablet:
                assert c['h'] >= 40 and c['w'] >= 28, (where, state, c)
            else:
                assert min(c['w'], c['h']) >= (40 if width > 345 else 33), (where, state, c)
            assert c['word'] or c['label'], (where, state, c)
        names = {c['name']: c['word'] for c in found}
        assert names['pointer'] == '선택' and names['pan'] == '화면 이동' and names['paint'] == '채움과 선', names
        assert names['snap'] == '스냅', names
        assert tablet or names['gridBtn'] == '격자' and names['peekBtn'] == '비추기', names

    def grips():
        return page.evaluate("""()=>[...document.querySelectorAll('#highlight [data-grip]')].filter(n=>{
          const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
          return n.contains(hit)||hit?.closest('[data-grip]')
        }).length""")

    def middles():
        return page.evaluate("""()=>[...document.querySelectorAll('#highlight [data-grip] circle:first-of-type')].map(n=>{
          const r=n.getBoundingClientRect()
          return [r.x+r.width/2,r.y+r.height/2]
        })""")

    try:
        page.goto((ROOT / 'index.html').as_uri() + '?map')
        readable('example')
        page.tap('#blank')
        readable('empty')
        large('empty')

        # What the hand holds stands in words next to its settings.
        page.tap('#tiles [data-code="road.straight"]')
        assert page.inner_text('#pickName') == '차도 그리는 중 · 7.2 m'
        readable('armed')
        large('armed')
        reach = min(4000, page.evaluate('innerWidth')*9)
        drag(point(-reach, 0), point(0, 0), point(reach, 0))
        page.tap('#finishPick')
        assert page.is_hidden('#pickTools') and page.is_visible('#objectTools'), (where, page.inner_text('#hint'))
        large('selected')

        for kind in ('road', 'walk', 'home', 'bench'):
            if kind != 'road':
                page.tap('#blank')
                page.evaluate('c=>pickAsset(c)', {'walk': 'sidewalk.paving', 'home': 'building.villa',
                                                  'bench': 'street_furniture.bench'}[kind])
                # The settings of the tool in the hand take one line of the paper.
                assert box('#pickTools')['height'] <= 54, (where, kind, box('#pickTools'))
                page.touchscreen.tap(*point(0, 0))
                page.tap('#finishPick')
                if not page.is_visible('#objectTools'):
                    page.touchscreen.tap(*point(0, 0, 150 if kind == 'walk' else 0))
            before = grips()
            page.tap('#toggleProperties')
            panel, sheet = box('#inspector'), box('#highlight')
            # The sheet covers neither the paper nor anything that stands on it.
            assert overlap(panel, box('#canvas')) < 2 and overlap(panel, sheet) < 2, (where, kind, panel, sheet)
            assert grips() >= before and (kind == 'bench' or before), (where, kind, before, grips())
            # The sentence is whole or gone, and it hides no grip that it speaks of.
            # Only the smallest screen lacks the room for it beside a small walk
            # with its toolbar, and beside the grips of a house.
            hint = box('#hint')
            assert overlap(panel, hint) == 0, (where, kind)
            beneath = [g for g in middles() if hint['x'] < g[0] < hint['x']+hint['width'] and hint['y'] < g[1] < hint['y']+hint['height']]
            assert page.is_hidden('#hint') if beneath else page.is_visible('#hint') or (width, kind) == (320, 'walk'), (where, kind, beneath)
            assert not beneath or width == 320, (where, kind, beneath)
            assert page.is_hidden('#hint') or overlap(box('#objectTools'), hint) == 0, (where, kind)
            # Copying, deleting and leaving need no scrolling.
            for selector in ('#copy', '#remove', '#exitInspect'):
                b = box(selector)
                assert overlap(b, panel) >= b['width']*b['height']-1 and b['height'] >= 40 and b['width'] >= 40, (where, kind, b)
            readable(kind)
            page.tap('#exitInspect')
            assert page.is_hidden('#inspector') and page.is_visible('#tiles')
        page.tap('#toggleProperties')
        page.tap('#remove')
        assert page.locator('#draw .unit').count() == 0 and page.is_hidden('#inspector')
        page.tap('#undo')
        assert page.locator('#draw .unit').count() > 0

        # The menus are as readable as the drawing.
        for button in ('#more', '#chooseView', '#environment', '#save'):
            # On a tablet the light stands open from the start.
            if button != '#environment' or page.is_visible(button):
                page.tap(button)
            readable(button)
            if button in ('#more', '#chooseView'):
                # The whole menu lies on the paper. On a small screen it covers the next button until it is closed.
                menu = page.get_attribute(button, 'aria-controls')
                b, header = box('#' + menu), box('.topbar')
                assert button == '#more' or b['y'] >= header['y'] + header['height'] and b['x'] >= box('#canvas')['x'], (where, b)
                page.tap(button)
                assert page.is_hidden('#' + menu)
            if button == '#environment':
                large('light')
                page.tap('#lightMore')
                readable('all settings of the light')
                # The drawing stays in view beside it.
                assert overlap(box('#lightPanel'), box('#canvas')) < .4*box('#canvas')['width']*box('#canvas')['height'], where
                page.tap('#lightMore')
                page.tap('#closeLight')
            if button == '#save':
                page.tap('#saveMenu [data-close]')
        page.tap('#paint')
        readable('paint')
        # The chart of the two ways into a garage, its names side by side.
        page.tap('#exitInspect')
        page.tap('#blank')
        page.evaluate("pickAsset('building.villa')")
        page.tap('#pickSettings')
        page.tap('#frontExample')
        page.touchscreen.tap(*point(13200, -9000, 3000))
        if page.is_hidden('#inspector'):
            page.tap('#toggleProperties')
        page.tap('#reviewAccess')
        readable('chart')
        names = page.locator('.sectionChart text').evaluate_all('all=>all.map(n=>{const r=n.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})')
        assert len(names) == 14 and not any(a[0] < b[2] and b[0] < a[2] and a[1] < b[3]-2 and b[1] < a[3]-2
                                            for i, a in enumerate(names) for b in names[:i]), (where, names)
        page.tap('#sectionView [data-close]')
        assert not errors, errors
        print('PASS', width, height, 'panel in the place of the palette, reachable actions, names, finger sizes, text of 12 px and more')
    finally:
        page.close()


# What is too small for a fingertip in the topmost dialog or in a list of controls.
# A line with a box to tick counts as a whole, a slider by its height.
TINY = """selector=>[...(selector?document:[...document.querySelectorAll('dialog[open]')].at(-1)).querySelectorAll(selector||'button,select,summary,input,label:has(>input[type=checkbox])')].flatMap(n=>{
  if(!n.checkVisibility({visibilityProperty:true})||n.disabled||n.matches('[type=checkbox],[type=radio]')&&n.closest('label'))return []
  const r=n.getBoundingClientRect(),least=n.type==='range'?28:40
  return !r.width||Math.min(r.width,r.height)>=least-.5?[]:[[n.id||n.innerText||n.className,Math.round(r.width),Math.round(r.height)]]
})"""


def fingertip(browser, width, height):
    """A grip is taken from beside it, no sentence lies on one, and the controls
    of panels and dialogs are as large as those of the bars."""
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True, is_mobile=True,
                            reduced_motion='reduce')
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    patient(page)
    cdp = page.context.new_cdp_session(page)
    where = (width, height)

    def drag(*points):
        for index, (x, y) in enumerate(points):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove' if index else 'touchStart',
                                                  'touchPoints': [dict(x=x, y=y, id=1)]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        page.wait_for_timeout(60)

    def grips():
        return {(g[0], g[1]): g[2:] for g in page.evaluate("""()=>[...document.querySelectorAll('#highlight [data-grip]')].map(n=>{
          const r=n.querySelector('circle').getBoundingClientRect()
          return [n.dataset.grip,n.dataset.side,r.x+r.width/2,r.y+r.height/2]
        })""")}

    def measure():
        return page.evaluate("()=>[...document.querySelectorAll('#inspector :is(input[type=number],select)')].map(n=>n.value).join()")

    try:
        page.goto((ROOT / 'index.html').as_uri() + '?map')
        page.tap('#blank')
        page.evaluate("pickAsset('building.villa')")
        box = page.locator('#canvas').bounding_box()
        page.touchscreen.tap(box['x']+box['width']*.45, box['y']+box['height']*.5)
        page.tap('#finishPick')
        if page.is_hidden('#inspector'):
            page.tap('#toggleProperties')
        for name, side in list(grips()):
            # From the side that faces away from the other end, so nothing else is nearer.
            before, at = measure(), grips()[name, side]
            other = grips().get((name, '1' if side == '-1' else '-1'), [at[0], at[1]+50])
            away = [a-b for a, b in zip(at, other)]
            long = sum(v*v for v in away)**.5
            away = [v/long for v in away]
            start = [a+17*v for a, v in zip(at, away)]
            drag(start, [a+20*v for a, v in zip(start, away)], [a+48*v for a, v in zip(start, away)])
            assert measure() != before, (where, name, side, before)
            page.tap('#undo')
            assert measure() == before, (where, name, side)
            hint = page.evaluate("()=>{const n=document.querySelector('#hint');return n.checkVisibility({visibilityProperty:true})?n.getBoundingClientRect().toJSON():null}")
            assert not hint or not (hint['left'] < at[0]+9 and hint['right'] > at[0]-9 and hint['top'] < at[1]+9 and hint['bottom'] > at[1]-9), (where, name, side, hint)
        page.evaluate("()=>document.querySelectorAll('#inspector details').forEach(n=>n.open=true)")
        small = page.evaluate(TINY, '#inspector :is(button,select,summary,input,label:has(>input[type=checkbox]))')
        assert not small, (where, 'properties', small)
        page.tap('#exitInspect')
        page.tap('#paint')
        small = page.evaluate(TINY, '#inspector :is(button,select,summary,input)')
        assert not small, (where, 'paint', small)
        page.tap('#exitInspect')

        page.tap('#save')
        assert not page.evaluate(TINY, ''), (where, 'save', page.evaluate(TINY, ''))
        page.tap('#saveMenu [data-close]')
        if page.is_hidden('#help'):
            page.tap('#more')
        page.tap('#help')
        assert not page.evaluate(TINY, ''), (where, 'help', page.evaluate(TINY, ''))
        page.tap('#helpMenu [data-close]')
        page.tap('#quickMap')
        assert not page.evaluate(TINY, ''), (where, 'map', page.evaluate(TINY, ''))
        page.tap('#mapApply')
        page.wait_for_function("()=>!document.querySelector('dialog[open]')")
        if width <= 935:
            # The buttons of the map wait in a menu. The source stays in view.
            assert page.is_visible('#mapMenuButton') and page.is_hidden('#mapMenu') and page.is_visible('#mapCredit'), where
            page.tap('#mapMenuButton')
            small = page.evaluate(TINY, '#mapMenu button')
            assert page.is_visible('#mapRoadView') and not small, (where, small)
            # A press beside the menu only closes it.
            chosen = page.locator('#highlight *').count()
            page.touchscreen.tap(box['x']+box['width']*.4, box['y']+box['height']*.55)
            assert page.is_hidden('#mapMenu') and page.locator('#highlight *').count() == chosen, where
            page.tap('#mapMenuButton')
            page.tap('#mapRoadView')
            assert page.is_hidden('#mapMenu') and page.get_attribute('#mapRoadView', 'aria-pressed') == 'true', where
            page.tap('#mapMenuButton')
            page.tap('#mapRoadView')
        else:
            assert page.is_hidden('#mapMenuButton') and page.is_visible('#mapRoadView') and page.is_visible('#mapCredit'), where
        # The properties of a house on the map.
        house = page.evaluate("""()=>[...document.querySelectorAll('#draw .mapUnit[data-kind=building]')].map(n=>n.getBoundingClientRect())
          .map(r=>[r.x+r.width/2,r.y+r.height/2]).find(p=>document.elementFromPoint(...p)?.closest('.mapUnit[data-kind=building]'))""")
        page.touchscreen.tap(*house)
        if page.is_hidden('#inspector'):
            page.tap('#toggleProperties')
        small = page.evaluate(TINY, '#inspector :is(button,select,summary,input,label:has(>input[type=checkbox]))')
        assert not small and page.is_visible('#mapMore'), (where, 'house', small)
        page.tap('#exitInspect')
        # Between the bars the lower left of the paper belongs to the drawing.
        free = page.evaluate("""()=>{
          const c=document.querySelector('#canvas'),b=c.getBoundingClientRect()
          let free=0,all=0
          for(let y=b.top+b.height/2;y<b.bottom-60;y+=8)for(let x=b.left+8;x<b.left+b.width/2;x+=8){all++;free+=c.contains(document.elementFromPoint(x,y))}
          return free/all
        }""")
        assert free > .8, (where, free)
        page.evaluate("pickAsset('road.straight')")
        assert page.is_visible('#mapCredit'), where

        # The bar for a part of a street, and the four steps of 내 건물.
        page.evaluate("()=>document.querySelector('#blank').click()")
        page.evaluate("pickAsset('road.straight')")
        x, y = box['x']+box['width']*.45, box['y']+box['height']*.5
        drag((x-80, y-46), (x, y), (x+80, y+46))
        page.tap('#finishPick')
        if page.is_hidden('#inspector'):
            page.tap('#toggleProperties')
        page.tap('#sectionStart')
        small = page.evaluate(TINY, '#sectionTools button')
        assert page.is_visible('#sectionTools') and not small, (where, small)
        page.tap('#sectionCancel')
        page.tap('#newDrawing')
        page.locator('#drawingDialog .studioSamples button').first.tap()
        page.wait_for_function("()=>document.querySelector('#drawingSteps [data-done]')||document.querySelectorAll('#drawingSteps button:enabled').length>1")
        small = page.evaluate(TINY, '#drawingSteps button')
        assert not small, (where, 'steps', small)
        assert not errors, errors
        print('PASS', width, height, 'grips from beside them, no sentence on a grip, controls for fingers in panels and dialogs, the map in a menu')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        for size in ((390, 844), (360, 740), (320, 568), (844, 390), (768, 1024), (1024, 768)):
            check(chrome, *size)
        for size in ((390, 844), (820, 1180), (1180, 820)):
            fingertip(chrome, *size)
        # A part that got another name would leave the check without a word.
        assert seen == set(BARS.split(',')), set(BARS.split(',')) - seen
        chrome.close()
