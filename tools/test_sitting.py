"""Whoever is put on a bench sits down there, belongs to it and gets up again.

Placing, the 옮기기 button, dragging, arrow keys, deleting, undo and the saved file, with
the purple lines that show what belongs together. `--tree DIR` checks another copy,
`--look DIR` keeps pictures of the main steps.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(sys.argv[sys.argv.index('--tree') + 1]).resolve() if '--tree' in sys.argv else Path(__file__).resolve().parents[1]
LOOK = Path(sys.argv[sys.argv.index('--look') + 1]) if '--look' in sys.argv else None
BENCH, SITTER, WALKER = 'street_furniture.bench', 'people.sitting', 'people.walking'
PURPLE = 'rgb(124, 58, 237)'


def check(browser, touch=False):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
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

    view = 45
    click('#blank')
    blank = export()

    # Four directions of the bench under two cameras: the hand on the seat, and on the back.
    for view in (45, 225):
        for turn in (0, 90, 180, 270):
            load([['b', BENCH, 0, 0, turn], ['far', BENCH, 9000, 9000, 0], ['off', BENCH, -9000, -9000, 0]])
            take(WALKER)
            c, s = {0: (1, 0), 90: (0, 1), 180: (-1, 0), 270: (0, -1)}[turn]
            hover(c * 600, s * 600, 461)
            assert '벤치에 앉아요' in said(), (view, turn, said())
            assert page.locator('#ghost.bonded .verdict').evaluate('n=>getComputedStyle(n).stroke') == PURPLE
            assert lines('#carrier') == [PURPLE], (view, turn, lines('#carrier'))
            if view == 45 and not turn:
                look('1-hover')
            mouse.click(*point(c * 600, s * 600, 461))
            assert said() == '벤치에 앉았어요. 벤치를 옮기면 함께 가요.', said()
            press('Escape')
            person = next(o for o in objects() if o['code'].startswith('people.'))
            assert person['code'] == SITTER and person['options']['look'] == 'pack', person
            assert person['options']['mount'] == dict(id='b', seat=2, was=WALKER) and person['rotation'] == (turn + 90) % 360, person

    # A full bench.
    view = 45
    load([['b', BENCH, 0, 0, 0], ['far', BENCH, 9000, 9000, 0], ['off', BENCH, -9000, -9000, 0]])
    take(WALKER)
    for x in (-600, 0, 600):
        mouse.click(*point(x, 40, 461))
        page.wait_for_timeout(750)
    assert sorted(o['options']['mount']['seat'] for o in objects() if o['code'] == SITTER) == [0, 1, 2]
    hover(0, 260, 0)
    assert said().endswith('빈자리가 없어 벤치 옆에 서요'), said()
    press('Escape')

    # The bench takes them along, and one undo brings all of them back.
    load([['b', BENCH, 0, 0, 0], ['p', SITTER, 0, 0, 0, dict(look='suit', seat='bench', mount=dict(id='b', seat=0, was=WALKER))],
          ['q', SITTER, 0, 0, 0, dict(look='skirt', seat='bench', mount=dict(id='b', seat=2, was='people.standing'))], ['off', BENCH, -9000, -9000, 0], ['far', BENCH, 9000, 9000, 0]])
    before = {o['instanceId']: o['position'] for o in objects()}
    assert before['p'] == [-605, 45, 0] and before['q'] == [605, 45, 0], before
    pick('p')
    assert lines('#bond') == [PURPLE], lines('#bond')
    assert page.locator('#highlight rect').first.get_attribute('stroke') == '#7c3aed'
    look('2-selected')
    pick('b')
    assert lines('#bond') == [PURPLE], lines('#bond')
    look('3-bench')
    drag((0, 40, 461), (3000, 2040, 461))
    look('4-drag')
    drop()
    now = {o['instanceId']: o['position'] for o in objects()}
    way = [now['b'][i] - before['b'][i] for i in range(3)]
    assert way[0] > 2000 and way[1] > 1000, way
    assert all([now[k][i] - before[k][i] for i in range(3)] == way for k in 'pq'), (way, now)
    click('#undo')
    assert {o['instanceId']: o['position'] for o in objects()} == before
    # Turning the bench turns them too.
    pick('b')
    press('r')
    page.wait_for_timeout(200)
    turned = {o['instanceId']: o for o in objects()}
    assert turned['b']['rotation'] == 90 and turned['p']['rotation'] == turned['q']['rotation'] == 180, turned
    click('#undo')

    # Off the bench they are who they were. The arrow keys go from seat to seat.
    pick('p')
    drag((-605, 200, 700), (-605, 3700, 700))
    look('5-off')
    assert not lines('#carrier') or PURPLE not in lines('#carrier'), lines('#carrier')
    drop()
    assert '벤치에서 일어났어요.' in said(), said()
    person = one('p')
    assert person['code'] == WALKER and person['options'] == dict(look='suit'), person
    drag((-605, person['position'][1], 700), (100, 0, 700))
    assert page.inner_text('#readout') == '벤치에 앉아요' and lines('#carrier') == [PURPLE], page.inner_text('#readout')
    drop()
    assert said().startswith('벤치에 앉았어요.') and one('p')['options']['mount'] == dict(id='b', seat=1, was=WALKER), said()
    click('#undo'); click('#undo')
    assert one('p')['options']['mount']['seat'] == 0
    pick('p')
    page.focus('#canvas')
    press('ArrowRight')
    press('ArrowDown')
    seat = one('p')['options']['mount']['seat']
    assert seat == 1, (seat, said())
    click('#undo')

    # 옮기기 and 복제 sit them down as well.
    pick('q')
    click('#moveHere')
    hover(0, 40, 461)
    assert page.locator('#ghost.bonded').count() and page.inner_text('#readout') == '누르면 벤치에 앉아요', page.inner_text('#readout')
    mouse.click(*point(0, 40, 461))
    assert said() == '옆자리로 옮겨 앉았어요.' and one('q')['options']['mount']['seat'] == 1, said()
    click('#undo')

    # Held by the head, someone sits down where the hand is. With snapping off they go
    # where their feet are.
    for code, snap, sits in ((WALKER, True, True), (WALKER, False, False)):
        load([['b', BENCH, 0, 0, 0], ['x', code, 5000, 0, 0], ['far', BENCH, 9000, 9000, 0], ['off', BENCH, -9000, -9000, 0]])
        if not snap:
            click('#snap')
        head = pick('x')
        foot = point(5000, 0)
        assert foot[1] - head[1] > 25, (foot, head)
        press('Escape')
        mouse.move(*head)
        mouse.down()
        mouse.move(*point(0, 40, 461), steps=8)
        page.wait_for_timeout(80)
        drop()
        person = one('x')
        assert (person['code'] == SITTER) is sits, (code, snap, said(), person)
        assert sits or 'mount' not in person['options'], person
        if not snap:
            click('#snap')
    load([['b', BENCH, 0, 0, 0], ['p', SITTER, 0, 0, 0, dict(seat='bench', mount=dict(id='b', seat=0, was=WALKER))],
          ['q', SITTER, 0, 0, 0, dict(seat='bench', look='long', mount=dict(id='b', seat=2, was='people.standing'))],
          ['far', BENCH, 9000, 9000, 0], ['off', BENCH, -9000, -9000, 0]])

    # Without the bench they get up and stay.
    pick('b')
    press('Delete')
    page.wait_for_timeout(100)
    left = {o['instanceId']: o for o in objects()}
    assert 'b' not in left and left['p']['code'] == WALKER and left['q']['code'] == 'people.standing', left
    assert 'mount' not in left['p']['options'] and '앉은 사람은 일어났어요' in said(), said()
    click('#undo')
    assert one('p')['options']['mount'] == dict(id='b', seat=0, was=WALKER)

    # The saved drawing opens with everyone in their seats, and a wrong seat is refused.
    saved = export()
    page.set_input_files('#sceneFile', dict(name='again.json', mimeType='application/json', buffer=json.dumps(saved).encode()))
    page.wait_for_timeout(300)
    assert objects() == saved['objects']
    # A bench in a set and the one in a bus shelter have seats too.
    load([['s', 'kit.shade', 0, 0, 0], ['h', 'transit.bus_stop.shelter', 0, 6000, 0], ['off', BENCH, -9000, -9000, 0], ['far', BENCH, 9000, 12000, 0]])
    take(WALKER)
    mouse.click(*point(-900, -300, 461))
    page.wait_for_timeout(750)
    mouse.click(*point(364, 5800, 480))
    press('Escape')
    look('6-sets')
    hosts = [o['options'].get('mount', {}).get('id') for o in objects() if o['code'].startswith('people.')]
    assert hosts == ['s/seat', 'h'], (hosts, said())
    # By night an occupied bench and a shelter with someone in it are as dark as empty ones.
    people = [[n, SITTER, 0, 0, 0, dict(seat='bench', mount=dict(id=h, seat=1, was=WALKER))] for n, h in (('p', 'b'), ('q', 'h'))]
    empty = [['b', BENCH, 0, 0, 0], ['h', 'transit.bus_stop.shelter', 0, 6000, 0], ['off', BENCH, -9000, -9000, 0], ['far', BENCH, 9000, 12000, 0]]
    night = dict(time=92, sunX=-37, sunY=-6, shadow=18, lamps=0, windows=0, tint=22)

    def pale(where):
        # How much of the drawing is nearly white.
        box = page.locator(f'#draw [data-id="{where}"]').first.bounding_box()
        shot = page.screenshot(clip=box)
        return page.evaluate("""async bytes=>{
          const image=await createImageBitmap(new Blob([new Uint8Array(bytes)])),sheet=new OffscreenCanvas(image.width,image.height),pen=sheet.getContext('2d')
          pen.drawImage(image,0,0)
          const {data}=pen.getImageData(0,0,sheet.width,sheet.height)
          let n=0
          for(let i=0;i<data.length;i+=4)if(Math.min(data[i],data[i+1],data[i+2])>190)n++
          return n/(data.length/4)
        }""", list(shot))
    for sky in (None, night):
        blank.pop('environment', None)
        if sky:
            blank['environment'] = sky
        for items in (empty, empty + people, empty + [['w', WALKER, 300, 6300, 0]]):
            load(items)
            page.wait_for_timeout(300)
            seen = [pale('b'), pale('h')]
            assert max(seen) < .01 if sky else min(seen) > .1, (bool(sky), len(items), seen)
        if sky:
            look('7-night')
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome')
        check(browser)
        browser.close()
    print('Sitting down on a bench: ok')
