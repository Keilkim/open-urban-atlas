"""Use a stream with the mouse: draw it over a lot, bridges across it, who goes down, houses, grips, panel, move, copy, undo, reopen."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CODE, WALK, WATER = 'water.stream', -3000, -3400


def check(browser):
    page = browser.new_page(viewport=dict(width=1500, height=1000), offline=True, accept_downloads=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
            const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM())
            return [p.x,p.y]
        }""", [x, y, z])

    def objects():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        now = {o['instanceId']: o for o in json.loads(output.value.path().read_bytes())['objects']}
        # Whatever was done: no ground on the stream but bridges, nobody in the air or in the water.
        wrong = page.evaluate("""list=>list.filter(o=>o.code==='water.stream').flatMap(o=>AtlasStreams.misfits(o,list))
            .concat(list.filter(o=>o.code.startsWith('people.')&&AtlasStreams.afloat(list,o))).map(o=>o.instanceId)""", list(now.values()))
        assert not wrong, wrong
        return now

    def only(code, now=None):
        [one] = [o for o in (now or objects()).values() if o['code'] == code]
        return one

    def click(*at):
        page.mouse.move(*point(*at))
        page.wait_for_timeout(100)
        page.mouse.click(*point(*at))
        page.wait_for_timeout(200)

    def drag(start, end):
        page.mouse.move(*point(*start))
        page.mouse.down()
        page.mouse.move(*point(*end), steps=12)
        page.mouse.up()
        page.wait_for_timeout(300)

    def draw(code, start, end):
        page.evaluate('code=>pickAsset(code)', code)
        drag(start, end)
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')

    def put(code, *at):
        before = objects()
        page.evaluate('code=>pickAsset(code)', code)
        click(*at)
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        [new] = [o for k, o in objects().items() if k not in before]
        return new

    def undo():
        page.keyboard.press('Control+z')
        page.wait_for_timeout(200)

    def load(scene):
        page.set_input_files('#sceneFile', dict(name='stream.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_timeout(600)

    try:
        page.goto((ROOT / 'index.html').as_uri(), timeout=30000)
        scene = page.evaluate("""()=>{
            const {version,sha256}=ATLAS.items['sidewalk.paving']
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:Array.from({length:10},(_,i)=>({
                ...Recipes.create('lot'+i,'sidewalk.paving',0,-13500+3000*i,0,0,{repeat:12,walkWidthMm:3000,site:true,pavingGroup:'lot'}),version,sha256}))}
        }""")
        load(scene)
        page.click('#decrease')
        page.click('#decrease')
        lot = objects()

        # Drawn from the card, from edge to edge of the lot. It shows water and leaves the lot as it is.
        page.click('[data-shelf=road]')
        page.click(f'#tiles [data-code="{CODE}"]')
        drag((-17800, 0), (17700, 300))
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        now = objects()
        stream = only(CODE, now)
        assert stream['position'] == [0, 0, 0] and stream['options'] == {'widthMm': 36000}, stream
        assert set(stream) == set(lot['lot0']), 'nothing else is saved'
        assert {k: o for k, o in now.items() if o['code'] != CODE} == lot
        assert page.locator('#draw [fill="#cfe2ef"]').count(), 'the water'

        # A street and a sidewalk across it are bridges. One that stops over the water ends at the bank.
        parts = page.locator('#draw [data-id="%s"]' % stream['instanceId'])
        plain = parts.count()
        draw('road.straight', (0, -15000), (0, 15000))
        assert only('road.straight')['rotation'] % 180 == 90
        assert parts.count() > plain, 'a deck and its rails'
        across = objects()
        draw('road.straight', (-12000, -15000), (-12000, 0))
        [short] = [o for k, o in objects().items() if k not in across]
        assert short['position'][1] + short['options']['lengthMm'] / 2 == -8000, short
        undo()
        assert objects() == across
        draw('sidewalk.paving', (11000, -15000), (11000, 15000))
        assert sum(o['code'] == 'sidewalk.paving' and not o['options'].get('site') for o in objects().values()) == 11

        # Everyone at their own height. On the water nobody stands.
        assert put('people.walking', -15500, -6500, WALK)['position'][2] == WALK
        assert put('people.walking', -9000, 0, WATER)['position'][2] == WALK
        assert put('people.standing', 1000, 1000)['position'][2] == 0
        assert put('landscape.cherry', -10000, -5900, WALK)['position'][2] == WALK
        page.evaluate("pickAsset('building.villa')")
        click(-9000, 6000)
        assert '빈자리' in page.inner_text('#hint')
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        assert only('building.villa')['position'][1] > 8000

        # Who is on the walk comes along, who is on the bridge stays, one undo brings all back.
        before, spot = objects(), (11500, -3000, WATER)
        click(*spot)
        drag(spot, (spot[0], spot[1] - 3000, WATER))
        moved = objects()
        assert moved[stream['instanceId']]['position'] == [0, -3000, 0]
        for key, o in before.items():
            if o['code'].startswith('people.') or o['code'] == 'landscape.cherry':
                by = -3000 if o['position'][2] == WALK else 0
                assert moved[key]['position'] == [o['position'][0], o['position'][1] + by, o['position'][2]], o
        undo()
        assert objects() == before
        page.keyboard.press('Control+Shift+z')
        page.wait_for_timeout(200)
        assert objects() == moved
        undo()

        # The width by a grip, in whole metres. Then the kinds in the panel.
        click(*spot)
        drag((0, -8000), (0, -11000))
        width = only(CODE)['options'].get('depthMm', 16000)
        assert width > 16000 and width % 1000 == 0, width
        undo()
        if page.locator('#toggleProperties').get_attribute('aria-pressed') != 'true':
            page.click('#toggleProperties')
        page.select_option('[data-size=""]', '좁은 물길')
        page.wait_for_timeout(300)
        narrow = objects()
        assert narrow[stream['instanceId']]['options']['walk'] == 'none'
        assert all(o['position'][2] >= 0 for o in narrow.values() if o['code'].startswith('people.')), 'up to the street'
        undo()
        assert objects() == before

        # Stepping stones, and someone on them.
        page.select_option('[data-size=walk]', '양쪽과 징검다리')
        page.wait_for_timeout(300)
        page.keyboard.press('Escape')
        middle = (-18000 - 3600) / 2
        who = put('people.walking', middle, -1000, WATER + 150)
        assert who['position'][2] == WATER + 150, who
        undo()
        undo()
        assert objects() == before

        # A copy beside it, and gone again. Deleted, the lot is whole and everyone is up on it.
        page.keyboard.press('Escape')
        click(*spot)
        page.click('#copy')
        click(0, -30000)
        assert sum(o['code'] == CODE for o in objects().values()) == 2
        undo()
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        click(*spot)
        page.keyboard.press('Delete')
        page.wait_for_timeout(200)
        gone = objects()
        assert not any(o['code'] == CODE for o in gone.values())
        assert all(o['position'][2] >= 0 for o in gone.values())
        undo()

        # A bridge of two halves is one street. It moves on to a tree and goes as a whole.
        halves = page.evaluate("""stream=>[stream].concat([['far','road.straight',-9000,90,{lengthMm:18000}],['near','road.straight',9000,90,{lengthMm:18000}],
            ['tree','landscape.sapling',17000,0,{}]].map(([id,code,y,turn,options])=>{
            const {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,id==='tree'?-9000:0,y,turn,0,options),version,sha256}}))""", {**stream, 'options': {}})
        load({**scene, 'objects': halves})
        whole = objects()
        click(0, 14000)
        drag((0, 12000), (-9000, 16000))
        now = objects()
        assert 'tree' not in now and {now[key]['position'][0] for key in ('near', 'far')} == {-9000}, now
        assert {now[key]['options']['lengthMm'] for key in ('near', 'far')} == {18000}, now
        undo()
        assert objects() == whole
        page.keyboard.press('Delete')
        page.wait_for_timeout(200)
        assert [o['code'] for o in objects().values()] == [CODE, 'landscape.sapling']
        undo()
        assert objects() == whole

        # Reopened it is the same, and from every side there is a whole picture.
        load({**scene, 'objects': list(before.values())})
        assert objects() == before
        for more in (dict(view=135), dict(view=225, viewOffsetDeg=20), dict(view=315, pitchDeg=24)):
            load({**scene, **more, 'objects': list(before.values())})
            assert page.locator('#draw [fill="#cfe2ef"]').count() and 'NaN' not in page.locator('#draw').inner_html(), more
        assert not errors, errors
        print('PASS · stream drawn over a lot, bridged, walked along, widened, moved, copied, deleted, undone and reopened')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        check(browser)
        browser.close()
