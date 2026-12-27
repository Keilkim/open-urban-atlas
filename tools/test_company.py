"""People are chosen by who they are, and the place decides how they are drawn.

A family, children, an older person, someone with a pram, a dog or a wheelchair: each is one
card. On a bench they sit, the pram and the wheelchair stand past its end, the dog waits at
the feet, and all of them belong to the bench. `--tree DIR` checks another copy, `--look DIR`
keeps pictures of the main steps.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(sys.argv[sys.argv.index('--tree') + 1]).resolve() if '--tree' in sys.argv else Path(__file__).resolve().parents[1]
LOOK = Path(sys.argv[sys.argv.index('--look') + 1]) if '--look' in sys.argv else None
BENCH, WALKER, CHAIR, PRAM, DOG = 'street_furniture.bench', 'people.walking', 'people.wheelchair', 'people.stroller', 'people.dog_walker'
PURPLE = 'rgb(124, 58, 237)'
WHO = ['people.walking', 'people.senior', 'people.children', 'people.accompanied_child', 'people.family3', 'people.family4',
       PRAM, DOG, CHAIR, 'people.running']


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    page.set_default_timeout(4000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(exc.stack))
    mouse, click, press = page.mouse, page.click, page.keyboard.press

    def said():
        assert not errors, errors
        return page.inner_text('#hint')
    page.goto((ROOT / 'index.html').as_uri(), timeout=40000)

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(node,[x,y,z,view])=>{
          const t=(view-45)*Math.PI/180,u=x*Math.cos(t)-y*Math.sin(t),v=x*Math.sin(t)+y*Math.cos(t)
          const p=new DOMPoint((u-v)*.8660254,(u+v)/2-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z, view])

    def export():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def objects():
        return export()['objects']

    def one(id):
        return next(o for o in objects() if o['instanceId'] == id)

    def load(items):
        data = {**blank, 'view': view}
        data['objects'] = page.evaluate("""items=>items.map(([i,c,x,y,r,o])=>({...Recipes.create(i,c,x,y,r||0,0,o||{}),
          version:ATLAS.items[c].version,sha256:ATLAS.items[c].sha256}))""", items)
        page.set_input_files('#sceneFile', dict(name='seats.json', mimeType='application/json', buffer=json.dumps(data).encode()))
        page.wait_for_function('n=>new Set([...document.querySelectorAll("#draw .unit")].map(u=>u.dataset.id)).size===n', arg=len(items))
        page.wait_for_timeout(150)

    def look(name):
        if LOOK:
            LOOK.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=LOOK / f'{name}.png')

    def lines(where):
        return page.locator(where + ' path').evaluate_all("""all=>all.filter(n=>n.getClientRects().length&&getComputedStyle(n.closest('svg')).visibility==='visible')
          .map(n=>getComputedStyle(n).stroke)""")

    def take(code):
        page.fill('#query', '')
        page.fill('#query', page.evaluate('code=>ATLAS.items[code].nameKo', code))
        click(f'#tiles [data-code="{code}"]')

    def hover(x, y, z=0):
        mouse.move(*point(x, y, z), steps=3)
        page.wait_for_timeout(120)

    def drag(a, b):
        mouse.move(*point(*a))
        mouse.down()
        mouse.move(*point(*b), steps=8)
        page.wait_for_timeout(80)

    def drop():
        mouse.up()
        page.wait_for_timeout(100)

    def pick(id):
        # The middle of what is seen of it, wherever it lies.
        spot = page.evaluate("""id=>{for(const n of document.querySelectorAll('#draw .unit'))if(n.dataset.id===id){const r=n.getBoundingClientRect()
          for(let y=r.top+2;y<r.bottom;y+=3)for(let x=r.left+2;x<r.right;x+=3)if(document.elementFromPoint(x,y)?.closest('#draw .unit')?.dataset.id===id&&
            document.elementFromPoint(x+3,y+3)?.closest('#draw .unit')?.dataset.id===id)return [x+1,y+1]}}""", id)
        assert spot, id + ' is not to be seen'
        mouse.click(*spot)
        page.wait_for_timeout(80)
        return spot

    def people():
        return [o for o in objects() if o['code'].startswith('people.')]

    def drawn(id):
        # How many figures and things are drawn for one saved object.
        return page.locator(f'#draw .unit[data-id="{id}"]').count()

    view = 45
    click('#blank')
    blank = export()
    aside = [['far', BENCH, 9000, 9000, 0], ['off', BENCH, -9000, -9000, 0]]

    # The shelf names who, and never a pose. Words for a pose lead to the person.
    page.locator('#categories button', has_text='사람').click()
    cards = page.locator('#tiles [data-code]').evaluate_all('all=>all.map(n=>n.dataset.code)')
    assert cards[:len(WHO)] == WHO, cards
    look('0-shelf')
    assert not page.locator('#tiles .tile small').count()
    for word in ('앉은 사람', '서 있는 사람', '유모차', '개', '가족', '어르신', '어린이', '휠체어'):
        page.fill('#query', word)
        found = page.locator('#tiles [data-code]').evaluate_all('all=>all.map(n=>n.dataset.code)')
        assert found and not {'people.sitting', 'people.standing', 'people.pram', 'people.dog'} & set(found), (word, found)
        assert found[0] == {'앉은 사람': WALKER, '서 있는 사람': WALKER, '유모차': PRAM, '개': DOG, '가족': 'people.family3',
                            '어르신': 'people.senior', '어린이': 'people.children', '휠체어': CHAIR}[word], (word, found)

    # Everyone goes to a bench, sits there as they come, and is drawn as so many.
    said_so = {PRAM: '벤치에 앉고 유모차는 옆에 세웠어요.', DOG: '벤치에 앉았어요. 개는 곁에서 기다려요.', CHAIR: '벤치 옆에 나란히 있어요.'}
    for code in WHO:
        load([['b', BENCH, 0, 0, 0], *aside])
        take(code)
        hover(500, 40, 461)
        assert '벤치' in said() and page.locator('#ghost.bonded').count() and lines('#carrier') == [PURPLE], (code, said(), lines('#carrier'))
        mouse.click(*point(500, 40, 461))
        assert said() == said_so.get(code, '벤치에 앉았어요.') + ' 벤치를 옮기면 함께 가요.', (code, said())
        press('Escape')
        [person] = people()
        assert person['options']['mount']['id'] == 'b' and person['rotation'] == 90, person
        count = {'people.children': 2, 'people.accompanied_child': 2, 'people.family3': 3, 'people.family4': 4, PRAM: 2, DOG: 2}.get(code, 1)
        assert drawn(person['instanceId']) == count, (code, drawn(person['instanceId']))
        if code in (PRAM, CHAIR):
            assert person['position'][0] > 850, person
        look('1-' + code)
        # On their feet again, as they came.
        click('#undo')
        assert not people()

    # A bench has three seats: a family of three and someone alone do not fit on it.
    load([['b', BENCH, 0, 0, 0], ['p', WALKER, 5000, 0, 0], *aside])
    pick('p')
    click('#moveHere')
    mouse.click(*point(-600, 40, 461))
    assert one('p')['options']['mount']['seat'] == 0, said()
    take('people.family3')
    hover(200, 40, 461)
    assert said().endswith('빈자리가 없어 벤치 옆에 서요') and not page.locator('#ghost.bonded').count(), said()
    take('people.accompanied_child')
    hover(-600, 40, 461)
    mouse.click(*point(-600, 40, 461))
    press('Escape')
    pair = next(o for o in objects() if o['code'] == 'people.accompanied_child')
    assert pair['options']['mount']['seat'] == 1, pair
    # The seats are taken, but there is room for a wheelchair past both ends.
    take(CHAIR)
    for x, seat in ((-1300, -1), (1300, 3)):
        hover(x, 60)
        assert page.locator('#ghost.bonded').count(), said()
        mouse.click(*point(x, 60))
        page.wait_for_timeout(750)
        assert seat in [o['options'].get('mount', {}).get('seat') for o in people()], (seat, people())
    press('Escape')
    look('2-full')
    assert len({tuple(o['position']) for o in people()}) == 4

    # They all go with the bench, turn with it, and come back with one undo.
    before = {o['instanceId']: (o['position'], o['rotation']) for o in objects()}
    page.evaluate("document.activeElement.blur()")
    mouse.click(*point(0, 4000))
    pick('b')
    assert lines('#bond') == [PURPLE], lines('#bond')
    drag((0, 40, 461), (2600, 2040, 461))
    drop()
    now = {o['instanceId']: (o['position'], o['rotation']) for o in objects()}
    way = [now['b'][0][i] - before['b'][0][i] for i in range(3)]
    assert way[0] > 1500 and all([now[k][0][i] - before[k][0][i] for i in range(3)] == way for k in now if k not in ('far', 'off')), (way, now)
    click('#undo')
    assert {o['instanceId']: (o['position'], o['rotation']) for o in objects()} == before
    pick('b')
    press('Delete')
    page.wait_for_timeout(100)
    left = people()
    assert len(left) == 4 and not any('mount' in o['options'] for o in left) and '일어났어요' in said(), (left, said())
    click('#undo')
    assert {o['instanceId']: (o['position'], o['rotation']) for o in objects()} == before
    saved = export()
    page.set_input_files('#sceneFile', dict(name='again.json', mimeType='application/json', buffer=json.dumps(saved).encode()))
    page.wait_for_timeout(300)
    assert objects() == saved['objects']

    # A bin past one end sends pram and wheelchair to the other. With both ends taken
    # they stay in front of the bench and belong to nothing.
    bin = 'street_furniture.bin'
    for code in (PRAM, CHAIR):
        load([['b', BENCH, 0, 0, 0], ['x', bin, 1500, 0, 0], *aside])
        take(code)
        mouse.click(*point(500, 40, 461))
        assert people()[0]['options']['mount']['seat'] == -1, (code, people())
        press('Escape')
        load([['b', BENCH, 0, 0, 0], ['x', bin, 1500, 0, 0], ['y', bin, -1500, 0, 0], *aside])
        take(code)
        mouse.click(*point(500, 40, 461))
        press('Escape')
        assert 'mount' not in people()[0]['options'] and people()[0]['position'][1] > 500, (code, people())

    # The arrow keys take them to the other end, dragging takes them off.
    load([['b', BENCH, 0, 0, 0], ['c', CHAIR, 5000, 0, 0], *aside])
    pick('c')
    drag((5000, 0, 600), (1300, 60, 600))
    assert '벤치 옆에 나란히 있어요' in page.inner_text('#readout'), page.inner_text('#readout')
    drop()
    assert one('c')['options']['mount']['seat'] == 3, said()
    page.focus('#canvas')
    press('ArrowLeft')
    assert one('c')['options']['mount']['seat'] == -1 and '반대쪽' in said(), (one('c'), said())
    pick('c')
    drag((-1300, 60, 600), (-1300, 3600, 600))
    drop()
    assert 'mount' not in one('c')['options'] and '벤치 옆을 떠났어요.' in said(), said()
    load([['b', BENCH, 0, 0, 0], ['f', 'people.family4', 5000, 0, 0], *aside])
    pick('f')
    click('#moveHere')
    mouse.click(*point(0, 40, 461))
    assert one('f')['options']['mount'] == dict(id='b', seat=0) and drawn('f') == 4, one('f')
    if not page.is_visible('#copy'):
        click('#toggleProperties')
    click('#copy')
    mouse.click(*point(-9000, -8960, 461))
    page.wait_for_timeout(750)
    press('Escape')
    assert sorted(o['options']['mount']['id'] for o in people()) == ['b', 'off'], people()

    # What a file says about places is read strictly.
    good = export()
    for change in (dict(id='b', seat=1), dict(id='b', seat=-1), dict(id='far', seat='0'), dict(id='gone', seat=0)):
        bad = json.loads(json.dumps(good))
        next(o for o in bad['objects'] if o['instanceId'] == 'f')['options']['mount'] = change
        page.set_input_files('#sceneFile', dict(name='bad.json', mimeType='application/json', buffer=json.dumps(bad).encode()))
        page.wait_for_timeout(200)
        assert objects() == good['objects'], change

    # Alone on the ground a person can be given another pose, in the same clothes.
    load([['p', WALKER, 0, 0, 0, dict(look='suit')], *aside])
    pick('p')
    for code, text in (('people.standing', '서 있기'), ('people.sitting', '네모 의자에 앉기'), (WALKER, '걷기'), ('people.running', '달리기')):
        if not page.locator('#pose').is_visible():
            click('#toggleProperties')
        page.select_option('#pose', code)
        assert one('p')['code'] == code and text in said(), (one('p'), said())
        assert code == 'people.running' or one('p')['options'] == dict(look='suit'), one('p')
    for _ in range(4):
        click('#undo')
    assert one('p')['code'] == WALKER and one('p')['options'] == dict(look='suit')
    # The one in a bus shelter: the room for a pram is on its left.
    load([['h', 'transit.bus_stop.shelter', 0, 0, 0], *aside])
    for code, x in ((PRAM, 300), ('people.children', 1300)):
        take(code)
        mouse.click(*point(x, -200, 480))
        page.wait_for_timeout(300)
        press('Escape')
    assert [o['options']['mount'] for o in people()] == [dict(id='h', seat=-1), dict(id='h', seat=2)], people()
    look('3-shelter')
    # Who is put down at a bus stop stands and waits, and walks on when taken away.
    load([['h', 'transit.bus_stop.assembly', 0, 0, 0], *aside])
    take(WALKER)
    hover(1000, 900, 150)
    assert said().endswith('버스를 기다려요'), said()
    mouse.click(*point(1000, 900, 150))
    press('Escape')
    [person] = people()
    assert person['code'] == 'people.standing' and person['options'].get('look') == 'pack', person
    look('5-waiting')
    pick(person['instanceId'])
    click('#moveHere')
    mouse.click(*point(1000, 6000))
    [person] = people()
    assert person['code'] == WALKER and not person['options'].get('look'), person
    click('#undo')
    assert people()[0]['code'] == 'people.standing'
    # The parts of a turned bench stay on it.
    for view in (135, 225, 315):
        load([['b', BENCH, 0, 0, 0], ['s', PRAM, 0, 0, 0, dict(mount=dict(id='b', seat=-1))], ['c', CHAIR, 0, 0, 0, dict(mount=dict(id='b', seat=3))],
              ['p', 'people.accompanied_child', 0, 0, 0, dict(mount=dict(id='b', seat=1))], *aside])
        look(f'4-view-{view}')
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome')
        check(browser)
        browser.close()
    print('Who sits where: ok')
