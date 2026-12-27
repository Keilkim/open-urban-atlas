"""Things go where they belong: cars off the sidewalk and out of houses, bollards and lawns off the street.

Each of them is still put down with one click. It steps aside to the ground it belongs on, a car to
the street beside the sidewalk. `--tree DIR` checks another copy.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[sys.argv.index('--tree') + 1]).resolve() if '--tree' in sys.argv else Path(__file__).resolve().parents[1]
ROAD, WALK, CAR, BUS, POST, LAWN = 'road.straight', 'sidewalk.paving', 'vehicle.car', 'vehicle.bus', 'street_furniture.bollard', 'landscape.grass'


def check(browser):
    page = browser.new_page(viewport=dict(width=1400, height=900), offline=True, accept_downloads=True)
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(exc.stack))
    page.goto((ROOT / 'index.html').as_uri(), timeout=40000)
    page.wait_for_function("window.ATLAS&&document.querySelector('#save')")
    page.click('#blank')

    def export():
        page.click('#save')
        with page.expect_download() as result:
            page.click('#jsonOut')
        return json.loads(result.value.path().read_bytes())
    empty = export()

    def at(x, y, z=0):
        return page.locator('#world').evaluate("""(w,[x,y,z])=>{
          const q=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(w.getScreenCTM());return [q.x,q.y]}""", [x, y, z])

    def load(*rows):
        data = {**empty, 'objects': page.evaluate("""rows=>rows.map(([i,c,x,y,r,o])=>({...Recipes.create(i,c,x,y,r,0,o),
          version:ATLAS.items[c].version,sha256:ATLAS.items[c].sha256}))""", [list(r) for r in rows])}
        page.set_input_files('#sceneFile', dict(name='ground.json', mimeType='application/json', buffer=json.dumps(data).encode()))
        page.wait_for_function('n=>new Set([...document.querySelectorAll("#draw .unit")].map(u=>u.dataset.id)).size===n', arg=len(rows))
        page.wait_for_timeout(150)
        known.clear()
        known.update(r[0] for r in rows)

    def put(code, x, y, z=0):
        """Takes a thing and clicks there. Returns the thing and what was said while the hand was there and after."""
        page.fill('#query', page.evaluate('c=>ATLAS.items[c].nameKo', code))
        page.click(f'#tiles [data-code="{code}"]')
        page.mouse.move(*at(x + 400, y, z))
        page.mouse.move(*at(x, y, z), steps=2)
        page.wait_for_timeout(120)
        before = page.inner_text('#hint')
        page.mouse.click(*at(x, y, z))
        page.wait_for_timeout(120)
        said = page.inner_text('#hint')
        page.keyboard.press('Escape')
        assert not errors, errors
        new = [o for o in export()['objects'] if o['instanceId'] not in known]
        known.update(o['instanceId'] for o in new)
        return (new[-1] if new else None), before, said

    def move(id, frm, to):
        page.keyboard.press('Escape')
        page.mouse.move(*at(*frm))
        page.mouse.down()
        page.mouse.move(*at(*to), steps=6)
        page.wait_for_timeout(120)
        page.mouse.up()
        page.wait_for_timeout(120)
        page.keyboard.press('Escape')
        return next(o for o in export()['objects'] if o['instanceId'] == id)
    known = set()

    # A street along x at y=0, 7.2 m wide, with a sidewalk of 3 m on both sides and a lot behind one of them.
    walk = dict(repeat=12, walkWidthMm=3000)
    street = [('road', ROAD, 0, 0, 0, dict(lengthMm=36000)), ('north', WALK, 0, -5100, 0, dict(walk, pavingGroup='north')),
              ('south', WALK, 0, 5100, 0, dict(walk, pavingGroup='south')),
              ('lot', WALK, 0, 13600, 0, dict(site=True, lengthMm=36000, walkWidthMm=14000, walkHeightMm=0, pavingGroup='lot'))]
    for turned in (False, True):
        turn = (lambda x, y: (-y, x)) if turned else (lambda x, y: (x, y))
        load(*[(i, c, *turn(x, y), 90 if turned else 0, o) for i, c, x, y, r, o in street])
        load_xy = lambda o: turn(*o['position'][:2]) if not turned else (o['position'][1], -o['position'][0])
        for code, side in ((CAR, -5200), (BUS, 5200)):
            car, before, _ = put(code, *turn(-6000 if side < 0 else 5000, side), 150)
            along, across = load_xy(car)
            assert abs(across) < 3600, (turned, code, 'should be on the street', car['position'], before)
            assert '비켜' in before, before
        # On the street and on the lot a car stays where the hand is.
        for x, y in ((9000, -1700), (2000, 14000)):
            car, *_ = put(CAR, *turn(x, y))
            u, v = load_xy(car)
            assert abs(u - x) + abs(v - y) < 900, (turned, car['position'])
        # A post and a lawn belong beside the street. A bicycle may stand on a sidewalk.
        for code in (POST, LAWN):
            thing, before, _ = put(code, *turn(-13000, 1500))
            size = 142 if code == POST else 1250
            assert abs(load_xy(thing)[1]) >= 3600 + size - 2, (turned, code, thing['position'], before)
        bike, *_ = put('vehicle.bicycle', *turn(14000, -5200), 150)
        assert abs(load_xy(bike)[1]) > 3600, bike['position']

    # A car that is moved to a sidewalk does not stay there either. Undo brings it back.
    load(*street, ('car', CAR, 3000, -1700, 0, {}))
    moved = move('car', (3000, -1700, 600), (3000, -5300, 750))
    assert abs(moved['position'][1]) < 3600, moved['position']
    # An older drawing may have one on a sidewalk. It can still be turned and moved along.
    load(*street, ('car', CAR, 3000, -5100, 0, {}))
    moved = move('car', (3000, -5100, 700), (6000, -5100, 700))
    assert abs(moved['position'][0] - 6000) < 700, moved['position']

    # Not in the middle of a house, but below one on columns.
    load(('house', 'building.commercial', 0, 0, 0, {}), ('villa', 'building.villa', 16000, 0, 0, {}))
    car = page.evaluate("""()=>{const house={...Recipes.create('h','building.commercial',0,0,0,0,{})},villa={...Recipes.create('v','building.villa',0,0,0,0,{})}
      const car=Recipes.create('c','vehicle.car',0,0,0,0,{})
      return [house,villa].map(o=>AtlasConstraints.check([o],null,car)?.message||'')}""")
    assert '겹쳐요' in car[0] and not car[1], car

    # On a traffic island there is no traffic, so a post and a tree stay there.
    load(('road', ROAD, 0, 0, 0, dict(lengthMm=36000, roadWidthMm=20000)), ('isle', 'road.island', 0, 0, 0, {}))
    post, before, _ = put(POST, 0, 0, 150)
    assert abs(post['position'][0]) + abs(post['position'][1]) < 400, (post['position'], before)
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        try:
            check(b)
        finally:
            b.close()
    print('ok right ground')
