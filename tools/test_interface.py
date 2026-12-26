"""Check adaptive toolbars, keyboard use, filtering and mobile menus in local Chrome."""
from pathlib import Path
from xml.etree import ElementTree
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, name):
    page = browser.new_page(viewport={'width': 1440, 'height': 920}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / name).as_uri())
    click = page.click
    logo = page.get_by_role('img', name='OUA · Open Urban Atlas')
    assert page.locator('#blank').evaluate("e=>getComputedStyle(e).animationName==='none'")
    page.keyboard.press('/')
    assert page.evaluate("document.activeElement.id") == 'query'
    page.fill('#query', 'no-such-atlas-entry')
    click('#clearSearch')
    approved = page.evaluate('Object.keys(AtlasApproved).length')
    cards = page.locator('#tiles .tile')
    assert cards.count() == 7 + approved
    assert page.locator('#tiles button').evaluate_all(
        'els=>els.slice(0,3).map(el=>el.dataset.brush)') == ['road.straight','sidewalk.paving','site']
    assert not page.locator('#tiles [data-code^="curb."]').count()
    page.fill('#query', '연석')
    assert page.locator('#tiles [data-code^="curb."]').evaluate_all(
        'els=>els.map(el=>el.dataset.code)') == ['curb.ramp']
    page.fill('#query', '곡선 차도')
    assert page.locator('#tiles [data-code="road.straight"]').count() == 1
    assert not page.locator('#tiles [data-code="road.curve"]').count()
    page.fill('#query', '')
    assert not page.locator('#tiles [data-code="road.curve"]').count()
    page.focus('#canvas')
    assert page.is_hidden('#filters') and not page.locator('#categoryButton,#category').count()
    assert page.get_attribute('[data-shelf=all]', 'aria-pressed') == 'true'
    page.keyboard.press('/')
    page.keyboard.press('Escape')
    assert page.evaluate("document.activeElement.id") == 'canvas'
    # A press on a different control must be delivered once, even with a list open.
    assert page.is_hidden('#paletteDirections') and page.is_visible('#chooseView')
    assert page.locator('#prev,#next').count() == 0
    click('#filterToggle')
    click('#motionFilterButton')
    assert page.is_visible('#choiceList [data-value="dynamic"]')
    click('#used')
    assert page.is_hidden('#choiceList') and page.get_attribute('#used','aria-pressed') == 'true'
    click('#used')
    page.focus('[data-shelf=transit]')
    page.keyboard.press('Enter')
    assert page.is_hidden('#filters') and page.get_attribute('#canvas','data-tool') == 'pointer'
    assert page.get_attribute('[data-shelf=transit]', 'aria-pressed') == 'true'
    for code in ('transit.subway_entrance','vehicle.bus','kit.metro'):
        assert page.locator(f'#tiles [data-code="{code}"]').count() == 1, code
    assert not page.locator('#tiles [data-code="road.straight"]').count()
    page.fill('#query','no-match')
    click('#clearSearch')
    assert page.get_attribute('[data-shelf=all]', 'aria-pressed') == 'true'
    click('#filterToggle')
    click('#motionFilterButton')
    page.keyboard.press('End')
    assert page.evaluate("document.getElementById(motionFilterButton.getAttribute('aria-activedescendant')).dataset.value") == 'fixed'
    page.keyboard.press('Escape')
    assert page.input_value('#motionFilter') == '' and page.is_hidden('#choiceList')
    click('#motionFilterButton')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.inner_text('#motionFilterButton') == '조절형'
    click('#motionFilterButton')
    click('#choiceList [data-value=""]')
    click('#snapStepButton')
    click('#chooseView')
    assert page.is_hidden('#choiceList') and page.is_visible('#paletteDirections')
    click('[data-shelf=road]')
    assert page.is_hidden('#paletteDirections') and page.is_hidden('#filters')
    click('#streetTools [data-brush="road.straight"]')
    assert page.is_hidden('#choiceList') and page.is_checked('#autoFace')
    assert page.inner_text('#poseAngle') == '방향 자동'
    assert page.is_hidden('#rotate')
    click('#pickSettings')
    click('#rotate')
    assert not page.is_checked('#autoFace') and '90°' in page.inner_text('#poseAngle')
    assert page.inner_text('#degrees') == '45°'
    click('#autoFace')
    assert page.inner_text('#poseAngle') == '방향 자동'
    page.evaluate("pickAsset('transit.subway_entrance')")
    assert page.inner_text('#poseAngle') == '방향 자동'
    click('#snap')
    assert page.inner_text('#poseAngle') == '배치 방향 0°'
    click('#snap')
    assert page.inner_text('#poseAngle') == '방향 자동'
    click('#filterToggle')
    click('#motionFilterButton')
    click('#pan')
    assert page.get_attribute('#pan','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    click('#pointer')
    page.keyboard.press('r')
    assert page.inner_text('#degrees') == '45°'
    click('[data-shelf=all]')
    for width, height in ((1440,900),(1081,720),(1021,720),(851,750),(768,720),(721,560),
                          (640,375),(590,390),(568,320),(480,740),(390,844),(361,740),(320,568)):
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('''() => ["more","filterToggle"].every(id=>{
          const toggle=document.getElementById(id)
          return document.getElementById(toggle.getAttribute('aria-controls')).hidden
        })''')
        bounds = page.evaluate('''()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect()
          return [document.documentElement.scrollWidth, box('.tools').right - box('#canvas').right,
            box('.footTools').right - box('.zoom').left, box('#save').right,
            box('[data-shelf=kits]').right - box('#library').right, box('#canvas').height]
        }''')
        assert (bounds[0] <= width and max(bounds[1:3]) <= 0 and bounds[3] <= width
                and bounds[4] <= 0 and bounds[5] > 160), (width, bounds)
        assert logo.is_visible() and logo.locator('svg').is_visible(), width
        assert logo.locator('.letters').is_visible() == (width > 540), width
        assert page.evaluate("""()=>{
          const note=document.getElementById('exampleNote').getBoundingClientRect()
          const apart=(a,b)=>a.bottom<=b.top || b.bottom<=a.top || a.left>=b.right || a.right<=b.left
          // The light is a card on a large screen and a round button on a small one.
          const light=[...document.querySelectorAll('#lightPanel,#environment')].map(n=>n.getBoundingClientRect()).filter(b=>b.width)
          const bars=[...document.querySelectorAll('.zoom,.footTools')].map(n=>n.getBoundingClientRect()).concat(light)
          const paper=document.getElementById('canvas').getBoundingClientRect()
          return note.width>0 && light.length===1 && bars.every(b=>apart(note,b))
            && bars.slice(0,2).concat(document.querySelector('.tools').getBoundingClientRect()).every(b=>apart(b,light[0]))
            && light[0].right<=paper.right && light[0].top>=paper.top && light[0].bottom<=paper.bottom
            && [...document.querySelectorAll('#categories svg path')].every(p=>
              getComputedStyle(p).fill==='none' && getComputedStyle(p).stroke===getComputedStyle(p.closest('button')).color)
        }"""), width
        # The menu of the view opens upwards. All of it lies on the paper, and nothing in it must be scrolled.
        click('#chooseView')
        assert page.evaluate("""()=>{
          const menu=document.getElementById('paletteDirections'),b=menu.getBoundingClientRect()
          const p=document.getElementById('canvas').getBoundingClientRect()
          return b.left>=p.left && b.top>=p.top && b.right<=p.right && b.bottom<=p.bottom && menu.scrollHeight<=menu.clientHeight
        }"""), (width, 'the menu of the view')
        click('#chooseView')
    click('#more')
    click('#help')
    assert page.is_visible('#helpMenu') and not page.is_visible('#secondary')
    click('[data-help="helpSave"]')
    assert page.evaluate("""()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      return box('#helpMenu [data-close]').top>=0 &&
        box('.helpToc').bottom<=box('#helpSave').top && box('#helpSave').bottom<=innerHeight
    }""")
    page.keyboard.press('Escape')
    click('#more')
    page.keyboard.press('Escape')
    assert page.evaluate('document.activeElement.id') == 'more'
    click('#chooseView')
    click('#paletteDirections [data-angle="315"]')
    assert page.inner_text('#degrees') == '315°' and not page.is_visible('#paletteDirections')
    click('#filterToggle')
    click('#motionFilterButton')
    page.keyboard.press('Escape')
    assert page.is_visible('#filters') and page.is_hidden('#choiceList')
    click('#motionFilterButton')
    click('#choiceList [data-value="dynamic"]')
    assert cards.count() == 38 + approved
    for code in ['road.island', 'street_furniture.construction_fence', 'building.construction']:
        assert page.locator(f'#tiles .tile[data-code="{code}"]').count() == 1
    assert cards.evaluate_all('els=>els.every(el=>AtlasPalette.dynamic(el.dataset.code))')
    click('#filterToggle')
    assert page.is_hidden('#filters') and page.get_attribute('#filterToggle','aria-label') == '필터 적용 중'
    page.set_viewport_size({'width':1250,'height':850})
    assert page.is_hidden('#filters')
    click('#filterToggle')
    assert page.input_value('#motionFilter') == 'dynamic'
    assert page.get_attribute('#paletteDirections [aria-pressed=true]','data-angle') == '315'
    assert not errors, errors
    print('PASS ·',name,'· single-click menus, filter keys, automatic placement, camera and 13 viewport sizes')
    page.close()


# Every row that shares a line: how far apart its parts are, and whether the
# first one starts at the left edge and the last one ends at the right edge.
# The close button of the heading reaches over it by the 6 px of air around its cross.
ROWS = """()=>[...document.querySelectorAll('#inspector .row,#networkDetail .row')].filter(row=>row.getClientRects().length).map(row=>{
  const box=n=>{const r=document.createRange();r.selectNodeContents(n);return (n.nodeType===1?n:r).getBoundingClientRect()}
  const parts=[...row.childNodes].filter(n=>n.nodeType===1||n.textContent.trim()).map(box).filter(b=>b.width).sort((a,b)=>a.left-b.left)
  const {left,right}=row.getBoundingClientRect()
  return {text:row.textContent.trim().slice(0,24),gaps:parts.slice(1).map((b,i)=>b.left-parts[i].right),left:parts[0].left-left,right:right-parts.at(-1).right+(row.matches('.panelHead')?6:0)}
}).filter(row=>row.gaps.length)"""


def rows(browser, name):
    """Labels stand left, controls right, and no label touches its control."""
    page = browser.new_page(viewport={'width': 1366, 'height': 850}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    page.goto((ROOT / name).as_uri())
    count = 0

    def check_rows(what):
        nonlocal count
        found = page.evaluate(ROWS)
        assert found, what
        for row in found:
            assert min(row['gaps']) >= 4 and abs(row['left']) < 2 and abs(row['right']) < 2, (what, row)
        count += len(found)

    page.click('#blank')
    for code in ('road.straight', 'sidewalk.paving', 'building.commercial', 'building.villa', 'crossing.zebra',
                 'road.intersection.four_way', 'landscape.sapling', 'vehicle.bicycle', 'transit.subway_entrance'):
        page.evaluate('c=>pickAsset(c)', code)
        page.click('#pickSettings')
        for box in page.locator('#inspector details').all():
            box.evaluate('n=>n.open=true')
        check_rows(code)
    page.keyboard.press('Escape')
    page.click('#paint')
    check_rows('styles')
    page.click('#more')
    page.click('#analyze')
    check_rows('network')
    page.close()
    print('PASS ·', name, '·', count, 'property rows, labels left, controls right')


# How a button is filled and framed. The colour of a transition in progress is
# not a state, so the page is opened with reduced motion.
LOOK = """n=>{const s=getComputedStyle(n);return [s.backgroundColor,s.color,s.borderTopColor,s.boxShadow].join(' ')}"""


def states(browser, name):
    """The tool in the hand, what is switched on, what is open and what a click
    does look different, and the paper is framed for the keyboard only."""
    page = browser.new_page(viewport={'width': 1366, 'height': 850}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    page.goto((ROOT / name).as_uri())
    page.click('#blank')
    look = lambda selector: page.locator(selector).first.evaluate(LOOK)

    # One tool at a time looks held, and a bar on the paper names it.
    assert look('#pointer') != look('#pan') and page.is_hidden('#pickTools')
    resting = look('#pointer')
    page.click('#tiles [data-code="road.straight"]')
    page.mouse.move(900, 600)
    assert look('#pointer') == look('#pan') and look('#pickName') != look('#pickSettings')
    assert page.inner_text('#pickName') == '차도 그리는 중 · 7.2 m'
    box = page.locator('#canvas').bounding_box()
    x, y = box['x']+box['width']/2, box['y']+box['height']/2
    page.mouse.move(x-120, y-60)
    page.mouse.down()
    page.mouse.move(x+120, y+60, steps=6)
    page.mouse.up()
    page.click('#finishPick')
    page.click('#toggleProperties')
    page.mouse.move(x, box['y']+box['height']-140)
    seen = {what: look(selector) for what, selector in {
        'tool': '#pointer[aria-pressed=true]', 'on': '#snap[aria-pressed=true]', 'off': '#gridBtn[aria-pressed=false]',
        'open': '#toggleProperties[aria-pressed=true]', 'action': '#copy', 'delete': '#remove', 'main': '#save'}.items()}
    assert len(set(seen.values())) == len(seen), seen
    # Everything that is on looks the same, and so does every tool in the hand.
    page.click('#gridBtn')
    page.mouse.move(x, box['y']+box['height']-140)
    assert look('#gridBtn') == seen['on'] and seen['tool'] == resting
    # A move is a tool of its own: it is named in the same dark chip, and the bar offers the way out.
    page.click('#moveHere')
    page.mouse.move(x, box['y']+box['height']-140)
    assert page.inner_text('#aimName') == '차도 옮기는 중' and look('#aimName') == look('#pickName')
    assert page.get_attribute('#pointer', 'aria-pressed') == 'false'
    page.click('#cancelMove')
    assert page.is_hidden('#aimTools') and page.get_attribute('#pointer', 'aria-pressed') == 'true'

    # A click and Esc leave no frame around the paper, Tab shows where the keyboard is.
    ring = lambda: page.locator('#canvas').evaluate("n=>getComputedStyle(n).outlineStyle!=='none'&&parseFloat(getComputedStyle(n).outlineWidth)>0")
    page.keyboard.press('Escape')
    page.mouse.click(x, box['y']+box['height']-140)
    page.keyboard.press('Escape')
    assert page.evaluate('document.activeElement.id') == 'canvas' and not ring()
    page.keyboard.press('ArrowRight')
    assert not ring()
    page.keyboard.press('Tab')
    assert page.evaluate("getComputedStyle(document.activeElement).outlineStyle") != 'none'
    page.keyboard.press('Shift+Tab')
    assert page.evaluate('document.activeElement.id') == 'canvas' and ring()
    page.mouse.click(x, box['y']+box['height']-140)
    assert not ring()
    page.close()
    print('PASS ·', name, '· tool, switch, open menu, action and main step look different; focus ring for the keyboard only')


def answers(browser, name):
    """A sloppy word finds its card, a number out of range goes to the nearest
    possible one, Esc puts away one thing at a time and the keyboard keeps its
    place. A dark system changes nothing."""
    page = browser.new_page(viewport={'width': 1366, 'height': 850}, reduced_motion='reduce', color_scheme='dark')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / name).as_uri())
    page.click('#blank')
    esc = lambda: page.keyboard.press('Escape')
    focus = lambda: page.evaluate('document.activeElement.id')
    hint = lambda: page.inner_text('#hint')

    # Paper stays paper: the frame, the menus and the dialogs are as light as the panels.
    for part in ('.topbar', '#library', '#saveMenu', '#helpMenu', '#draftMenu', '#inspector', '#drawingDialog', '#mapDialog'):
        shade = page.locator(part).evaluate("n=>getComputedStyle(n).backgroundColor.match(/[0-9.]+/g).slice(0,3).map(Number)")
        assert min(shade) > 230, (part, shade)

    # One wrong letter, the keyboard on English, a word of everyday life.
    first = page.locator('#tiles button').first
    for word, code, meant in (('밴치', 'street_furniture.bench', '벤치'), ('qjtm', 'vehicle.bus', '버스'),
                              ('4거리', 'road.intersection.four_way', ''), ('벤치', 'street_furniture.bench', '')):
        page.fill('#query', word)
        assert first.get_attribute('data-code') == code, word
        line = page.locator('#results')
        assert ('srOnly' in (line.get_attribute('class') or '')) == (not meant), word
        assert not meant or line.inner_text() == f'‘{meant}’ 검색 결과예요.'
    page.fill('#query', '없는이름')
    assert page.is_visible('#emptyResults') and not page.locator('#tiles button').count()
    page.fill('#query', '오피스탤')
    page.press('#query', 'Enter')
    assert page.inner_text('#pickName').startswith('오피스텔')
    esc()
    page.click('#clearSearch') if page.is_visible('#clearSearch') else page.fill('#query', '')

    # Two shops beside each other. The number that is typed is never thrown away.
    box = page.locator('#canvas').bounding_box()
    x, y = box['x']+box['width']/2, box['y']+box['height']/2
    page.click('#tiles [data-code="building.commercial"]')
    page.mouse.click(x-140, y-70)
    page.mouse.click(x+140, y+70)
    esc()
    if page.is_hidden('#inspector'):
        page.click('#toggleProperties')

    def type_in(field, value, key='Enter'):
        if not page.is_visible(field):
            page.click('#inspector .exactSize > summary')
        page.click(field)
        page.keyboard.press('ControlOrMeta+a')
        page.keyboard.type(value)
        page.keyboard.press(key)
        return page.input_value(field)

    assert type_in('#lotFloors', '10') == '6' and hint() == '층수는 6층까지예요.'
    assert type_in('#lotFloors', '0', 'Tab') == '1' and hint() == '층수는 1층부터예요.'
    assert type_in('#lotFloors', '3') == '3' and hint() == '층수를 3층으로 바꿨어요.'
    assert type_in('#lotDepth', '4') == '5' and hint() == '건물 깊이는 5 m부터예요.'
    was = page.input_value('#lotWidth')
    wide = float(type_in('#lotWidth', '100'))
    assert float(was) < wide < 60 and hint() == f'건물이 있어 {wide:g} m까지만 늘렸어요.', (wide, hint())
    assert page.is_hidden('#obstacle')
    page.click('#undo')
    assert page.input_value('#lotWidth') == was, 'one step'

    # Esc: first the colours, then the selection. The same from a slider or a text field.
    opened = lambda: (page.get_attribute('#paint', 'aria-pressed') == 'true', page.is_visible('#toggleProperties'))
    for inside in (None, '#inspector input[type=range]', '#inspector [data-hex=fill]'):
        page.click('#objectPaint')
        if inside:
            page.locator(inside).first.focus()
        assert opened() == (True, True)
        esc()
        assert opened() == (False, True) and page.is_visible('#objectPaint'), inside
    page.click('#objectPaint')
    page.click('#inspector [data-hex=fill]')
    page.keyboard.type('#AB')
    esc()
    assert opened() == (True, True), 'the unfinished text goes first'
    esc()
    assert opened() == (False, True)
    esc()
    assert opened() == (False, False) and page.is_hidden('#inspector')
    # The list of parts and the tool for a stretch of road stand on a selected street.
    page.click('#blank')
    page.click('#tiles [data-code="road.straight"]')
    page.mouse.move(x-160, y-80)
    page.mouse.down()
    page.mouse.move(x+160, y+80, steps=6)
    page.mouse.up()
    esc()
    page.click('#addDetail')
    assert page.is_visible('#endDetails')
    esc()
    assert page.is_hidden('#endDetails') and page.is_visible('#toggleProperties')
    if page.is_hidden('#inspector'):
        page.click('#toggleProperties')
    page.click('#sectionStart')
    esc()
    assert page.is_hidden('#sectionTools') and page.is_visible('#toggleProperties')

    # A lot is one thing to the hand, however many strips of ground it is stored in.
    page.click('#blank')
    page.click('#tiles [data-brush=site]')
    page.mouse.move(x-200, y)
    page.mouse.down()
    page.mouse.move(x+200, y, steps=6)
    page.mouse.up()
    esc()
    esc()
    count = lambda: page.locator('#draw .unit').count()
    page.mouse.click(x, y)
    laid = count()
    page.keyboard.press('Delete')
    assert laid > 1 and not count() and hint().startswith('대지를 삭제했어요.'), (laid, count(), hint())
    page.click('#undo')
    assert count() == laid

    # The weight of a line has a unit, and "none" is a word.
    page.click('#paint')
    weight = page.locator('#inspector .inkRange').first
    assert weight.locator('output').inner_text().endswith(' mm')
    weight.locator('input').press('Home')
    assert weight.locator('output').inner_text() == '숨김'
    page.click('#undo')
    esc()

    # An exported picture is clean. The name, a length and the day come below it on request.
    def picture():
        if not page.locator('#saveMenu').is_visible():
            page.click('#save')
        with page.expect_download() as saved:
            page.click('#svgOut')
        root = ElementTree.parse(saved.value.path()).getroot()
        tag = '{http://www.w3.org/2000/svg}'
        return (root.findtext(tag+'title'), [''.join(n.itertext()) for n in root.findall(tag+'text')],
                [float(n) for n in root.get('viewBox').split()])
    name_of = page.inner_text('#sceneTitle')
    title, words, plain = picture()
    assert title == name_of and not words
    if not page.locator('#saveMenu').is_visible():
        page.click('#save')
    page.check('#captionOut')
    title, words, framed = picture()
    assert title == words[0] == name_of and re.fullmatch(r'한 변 [0-9]+ (cm|m)', words[1])
    assert re.fullmatch(r'\d{4}-\d\d-\d\d', words[2]) and len(words) == 3
    assert framed[:3] == plain[:3] and framed[3] > plain[3], 'the picture itself stays as it was'
    page.reload()
    assert page.is_checked('#captionOut'), 'remembered for the next picture'
    page.click('#save') if not page.locator('#saveMenu').is_visible() else None
    page.uncheck('#captionOut')
    page.click('#saveMenu [data-close]')

    # A dialog from the ⋯ menu gives the keyboard back to that button.
    for item in ('#help', '#manage', '#label', '#analyze', '#openParks'):
        page.click('#more')
        page.click(item)
        page.wait_for_selector('dialog[open]')
        esc()
        assert not page.locator('dialog[open]').count() and focus() == 'more' and page.is_hidden('#secondary'), item
    assert not errors, errors
    page.close()
    print('PASS ·', name, '· sloppy words, numbers out of range, one Esc for one thing, focus after dialogs, light everywhere, a lot deleted, exported pictures')


def touch(browser, name):
    page = browser.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
    page.set_default_timeout(4500)
    page.goto((ROOT / name).as_uri())
    tap=page.tap
    tap('#filterToggle')
    tap('#motionFilterButton')
    box=page.locator('#choiceList').bounding_box()
    assert box['y'] >= 0 and box['y'] + box['height'] < page.locator('#filters').bounding_box()['y']
    tap('#used')
    assert page.get_attribute('#used','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    tap('#chooseView')
    assert page.is_hidden('#filters') and page.is_visible('#paletteDirections')
    tap('#more')
    assert page.is_hidden('#paletteDirections') and page.is_visible('#secondary')
    tap('#pan')
    assert page.is_hidden('#secondary') and page.get_attribute('#pan','aria-pressed') == 'true'
    tap('[data-shelf=road]')
    tap('#streetTools [data-brush="road.straight"]')
    tap('#turnPick')
    assert page.inner_text('#degrees') == '45°' and '90°' in page.text_content('#poseAngle')
    tap('#blank')
    page.set_input_files('#sceneFile', dict(name='invalid.json', mimeType='application/json', buffer=b'{'))
    page.wait_for_selector('#fileNotice')
    assert 'JSON' in page.inner_text('#fileNotice') and page.is_visible('#startHere')
    tap('#save')
    assert page.is_disabled('#svgOut') and page.is_disabled('#pngOut')
    assert page.is_enabled('#jsonOut') and page.is_visible('#emptyExport')
    tap('#saveMenu [data-close]')
    page.set_viewport_size({'width':568,'height':320})
    tap('#more')
    page.locator('#label').scroll_into_view_if_needed()
    box=page.locator('#label').bounding_box()
    assert box['y']+box['height']<=320
    tap('#more')
    tap('#tiles [data-code="road.straight"]')
    assert page.is_hidden('#fileNotice') and page.is_visible('#hint')
    box=page.locator('#canvas').bounding_box()
    page.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
    tap('#save')
    assert page.is_enabled('#svgOut') and page.is_enabled('#pngOut') and page.is_hidden('#emptyExport')
    tap('#saveMenu [data-close]')
    tap('#undo')
    tap('#save')
    assert page.is_disabled('#pngOut') and page.is_visible('#emptyExport')
    page.close()
    print('PASS ·',name,'· mobile taps, placement rotation, file errors and landscape controls')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for entry in ['index.html','Open-Urban-Atlas.html']:
            check(browser, entry)
            touch(browser, entry)
        rows(browser, 'index.html')
        states(browser, 'index.html')
        answers(browser, 'index.html')
        browser.close()
