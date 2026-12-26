"""python3 -B tools/test_sitegate.py [--index] [picture folder]
A building site by hand: a street, a sidewalk, a fence, the entrance in the fence and the way it opens."""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
args = [a for a in sys.argv[1:] if not a.startswith('--')]
page_file = ROOT / ('index.html' if '--index' in sys.argv else 'Open-Urban-Atlas.html')
FENCE, GATE, SITE = 'street_furniture.construction_fence', 'street_furniture.construction_gate', 'building.construction'
TREE = 'landscape.sapling'

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_page(viewport={'width': 1440, 'height': 920}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(page_file.as_uri())
    page.click('#blank')

    def shot(name):
        page.wait_for_timeout(250)
        if args:
            page.screenshot(path=str(Path(args[0]) / (name + '.png')))

    def save():
        page.click('#save')
        with page.expect_download() as d:
            page.click('#jsonOut')
        return json.loads(d.value.path().read_text())

    def load(doc):
        page.click('#blank')
        page.set_input_files('#sceneFile', dict(name='site.json', mimeType='application/json', buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw .unit', state='attached')

    def level(objects, x, y):
        return page.evaluate('([o,x,y])=>AtlasGround.surface(o,[x,y,0]).z', [objects, x, y])

    def pt(x, y, z=0):
        return page.locator('#world').evaluate("""(a,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const p=new DOMPoint((u-v)*.8660254,(u+v)/2-z).matrixTransform(a.getScreenCTM())
          return [p.x,p.y]}""", [x, y, z])

    def drag(a, b):
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b, steps=10)
        page.mouse.up()

    def pick(code):
        page.evaluate('c=>pickAsset(c)', code)

    of = lambda objects, code: [o for o in objects if o['code'] == code]
    panels = lambda objects: page.locator('#draw [data-id="%s"]' % of(objects, FENCE)[0]['instanceId']).count()

    # All three stand on the shelf of buildings, and the everyday words bring them first.
    page.click('[data-shelf="building"]')
    shelf = page.locator('.tile').evaluate_all('l=>l.map(e=>e.dataset.code)')
    assert {FENCE, GATE, SITE} <= set(shelf), shelf
    shot('shelf')
    for word, code in (('가림막', FENCE), ('공사중', SITE), ('공사장 출입구', GATE)):
        page.fill('#query', word)
        assert page.locator('.tile').first.get_attribute('data-code') == code, word
    page.fill('#query', '')

    # A street with a sidewalk, then a fence behind it.
    empty = save()
    empty['objects'] = page.evaluate("""()=>[['r','road.straight',6600,{lengthMm:36000}],['w','sidewalk.paving',1500,{repeat:12,walkWidthMm:3000}]].map(
      ([id,code,y,options])=>({...Recipes.create(id,code,0,y,0,0,options),version:ATLAS.items[code].version,sha256:ATLAS.items[code].sha256}))""")
    load(empty)
    pick(GATE)
    page.mouse.click(*pt(0, -300))
    assert page.is_visible('#obstacle')
    page.keyboard.press('Escape')
    assert not of(save()['objects'], GATE), 'no entrance without a fence'
    pick(FENCE)
    drag(pt(-9600, -300), pt(12000, -300))
    objects = save()['objects']
    fence, = of(objects, FENCE)
    middle = fence['position'][0]
    assert fence['options']['repeat'] == 10 and level(objects, middle, 1500) == 150, fence
    pick(GATE)
    page.mouse.move(*pt(middle, -300, 1200))
    shot('hover')
    # No red light on a fence that takes it. The three panels that go step back.
    assert page.locator('#draw [data-aligned]').count() == 0 and page.locator('#draw [filter="opacity(.12)"]').count() == 3
    assert page.inner_text('#hint') == '울타리 세 칸이 입구로 바뀌어요.' and not page.is_visible('#obstacle')
    page.mouse.click(*pt(middle, -300, 1200))
    page.click('#finishPick')
    before = save()['objects']
    gate, = of(before, GATE)
    x = gate['position'][0]
    assert gate['options']['mount']['id'] == fence['instanceId'] and abs(x - middle) <= 1300, gate
    assert [level(before, x + u, 1500) for u in (-3500, -2900, 0, 2900, 3500)] == [150, 0, 0, 0, 150]
    assert panels(before) == 7 and page.locator('#draw [filter="opacity(.12)"]').count() == 0
    shot('gate')

    # The reason for a refused press stays to be read, but not once the hand is at a free place.
    pick(TREE)
    here = pt(x, 2300, 150)
    page.mouse.click(*here)
    page.mouse.move(here[0] + 6, here[1])
    page.wait_for_timeout(150)
    assert page.is_visible('#obstacle') and '입구 앞' in page.inner_text('#obstacle')
    page.mouse.move(*pt(x + 7200, 2300, 150))
    page.wait_for_timeout(150)
    assert not page.is_visible('#obstacle') and page.locator('#blockedEdge > *').count() == 0
    page.keyboard.press('Escape')
    assert save()['objects'] == before

    # A tree in the way is refused, one beside it is not.
    for at, count in ((x, 0), (x + 7200, 1)):
        pick(TREE)
        page.mouse.click(*pt(at, 2300, 150))
        page.keyboard.press('Escape')
        assert len(of(save()['objects'], TREE)) == count, at
    page.keyboard.press('Control+z')
    assert save()['objects'] == before

    # Held by its beam, high above the fence, the entrance goes along the fence with the hand.
    page.click('#pointer')
    page.mouse.click(*pt(x, -300, 5150))
    drag(pt(x, -300, 5150), pt(x + 4800, -300, 5150))
    along = save()['objects']
    assert of(along, GATE)[0]['position'][0] == x + 4800 and level(along, x + 4800, 1500) == 0 and level(along, x, 1500) == 150, of(along, GATE)
    page.keyboard.press('Control+z')
    assert save()['objects'] == before

    # With the button for moving: the fence is shown with its entrance at the new place.
    page.mouse.click(*pt(middle + 10800, -300, 1300))
    page.click('#moveHere')
    page.mouse.move(*pt(middle + 7200, -5000))
    page.wait_for_timeout(200)
    shot('moving')
    ghost = page.locator('#ghost .unit').evaluate_all('l=>l.map(n=>n.dataset.id)')
    assert ghost.count(fence['instanceId']) == 7 and gate['instanceId'] in ghost, ghost
    page.mouse.click(*pt(middle + 7200, -5000))
    aimed = save()['objects']
    a, b = of(aimed, FENCE)[0]['position'], of(aimed, GATE)[0]['position']
    assert a != fence['position'] and abs(b[0] - a[0] - (x - middle)) < 1 and a[1] == b[1], (a, b)
    page.keyboard.press('Control+z')
    assert save()['objects'] == before

    # The entrance follows its fence, and the sidewalk follows the entrance. One step to undo.
    page.click('#pointer')
    hold = pt(middle + 10800, -300, 1300)
    page.mouse.click(*hold)
    drag(hold, pt(middle + 13200, -300, 1300))
    moved = save()['objects']
    far = of(moved, GATE)[0]['position'][0]
    assert far > x + 1500 and level(moved, far + 2900, 1500) == 0 and level(moved, far - 3500, 1500) == 150, (x, far)
    page.keyboard.press('Control+z')
    assert save()['objects'] == before
    # Without it the fence and the sidewalk are whole again.
    page.keyboard.press('Escape')
    page.mouse.click(*pt(x, 0, 5100))
    page.keyboard.press('Delete')
    left = save()['objects']
    assert not of(left, GATE) and level(left, x, 1500) == 150 and panels(left) == 10
    page.keyboard.press('Control+z')
    assert save()['objects'] == before and panels(before) == 7

    # A wide sidewalk runs on behind the fence. A tree there is in the way, and the fence
    # does not sink where its entrance is.
    wide = json.loads(json.dumps(save()))
    wide['objects'] = page.evaluate("""([f,g])=>[['r','road.straight',9600,{lengthMm:36000}],['w','sidewalk.paving',3000,{repeat:12,walkWidthMm:6000}],
      [f,'street_furniture.construction_fence',3000,{repeat:11}],['t','landscape.sapling',800,{}]].map(([id,code,y,options])=>({
      ...Recipes.create(id,code,id==='t'?-7200:0,y,0,id===f||id==='t'?150:0,options),version:ATLAS.items[code].version,sha256:ATLAS.items[code].sha256}))""", ['f', 'g'])
    load(wide)
    pick(GATE)
    page.mouse.move(*pt(-7200, 3000, 1300))
    page.wait_for_timeout(100)
    assert page.inner_text('#hint') == '어린 가로수가 앞을 막아요. 옆 칸에 놓여요.', page.inner_text('#hint')
    page.mouse.click(*pt(-7200, 3000, 1300))
    page.click('#finishPick')
    beside = save()['objects']
    placed = of(beside, GATE)[0]
    assert abs(placed['position'][0] + 7200) > 3000 and of(beside, TREE)[0]['position'][2] == 150, placed
    page.mouse.click(*pt(placed['position'][0], 3000, 5150))
    page.click('#moveHere')
    page.mouse.click(*pt(-11800, 3000, 1300))
    assert '어린 가로수가 앞을 막아요. 지금 자리가' in page.inner_text('#hint'), page.inner_text('#hint')
    page.keyboard.press('Escape')
    for to in (0, 4800):
        at = of(save()['objects'], GATE)[0]['position'][0]
        page.mouse.click(*pt(at, 3000, 5150))
        page.click('#moveHere')
        page.mouse.click(*pt(to, 3000, 1300))
        now = save()['objects']
        assert of(now, GATE)[0]['position'] == [to, 3000, 150] and of(now, FENCE)[0]['position'][2] == 150, now
        assert level(now, to, 5000) == 0 and '높이 15 cm' in page.text_content('#supportInfo'), page.text_content('#supportInfo')
    shot('wide')
    load({**wide, 'objects': before})

    # The building can be resized in the panel and keeps its size in a file.
    pick(SITE)
    page.mouse.click(*pt(0, -9500))
    page.click('#finishPick')
    if not page.is_visible('#inspector [data-size=""]'):
        page.click('#toggleProperties')
    page.select_option('#inspector [data-size=""]', '7층 공사')
    done = save()
    house, = of(done['objects'], SITE)
    assert house['options'] == {'widthMm': 19200, 'depthMm': 14400, 'heightMm': 23300}, house
    shot('site')
    # The sentence under a typed size names the size the building really has, and only a
    # change is called one. Storeys are 3.1 m from 4.7 m up, not multiples of 3.1 m.
    def size(key, text, shown, mm, said):
        page.fill('#inspector [data-size=%s]' % key, text)
        page.press('#inspector [data-size=%s]' % key, 'Enter')
        got = page.input_value('#inspector [data-size=%s]' % key), page.inner_text('#hint')
        assert got == (shown, said), (key, text, got)
        house, = of(save()['objects'], SITE)
        assert house['options'].get(key, {'widthMm': 14400, 'depthMm': 9600, 'heightMm': 10900}[key]) == mm, (key, text, house)
    page.select_option('#inspector [data-size=""]', '작은 집 공사')
    small = save()['objects']
    size('heightMm', '12', '10.9', 10900, '높이를 10.9 m로 바꿨어요. 3.1 m씩 바뀌어요.')
    page.keyboard.press('Escape')
    page.mouse.click(*pt(0, -9500, 3000))
    assert page.input_value('#inspector [data-size=heightMm]') == '10.9'
    changed = save()['objects']
    size('heightMm', '12', '10.9', 10900, '높이는 10.9 m 그대로예요. 3.1 m씩 바뀌어요.')
    assert save()['objects'] == changed
    # That changed nothing, so one undo goes back to the small house.
    page.click('#undo')
    assert save()['objects'] == small, 'an undo step for nothing'
    for step in (('heightMm', '14', '14', 14000, '높이를 14 m로 바꿨어요.'),
                 ('heightMm', '12.4', '10.9', 10900, '높이를 10.9 m로 바꿨어요. 3.1 m씩 바뀌어요.'),
                 ('heightMm', '99', '48.1', 48100, '높이는 48.1 m까지예요.'),
                 ('heightMm', '1', '4.7', 4700, '높이는 4.7 m부터예요.'),
                 ('heightMm', '1', '4.7', 4700, '높이는 4.7 m부터예요.'),
                 ('widthMm', '12', '12', 12000, '폭을 12 m로 바꿨어요.'),
                 ('widthMm', '13', '12', 12000, '폭은 12 m 그대로예요. 2.4 m씩 바뀌어요.'),
                 ('depthMm', '10', '9.6', 9600, '깊이를 9.6 m로 바꿨어요. 2.4 m씩 바뀌어요.')):
        size(*step)
    load(done)
    assert save()['objects'] == done['objects']
    for view in (135, 225, 315):
        load({**done, 'view': view})
        shot('site-%d' % view)
    assert not errors, errors
    browser.close()
print('PASS · building site by hand: shelf, search, fence, entrance, open sidewalk, tree, move, delete, undo, sizes')
