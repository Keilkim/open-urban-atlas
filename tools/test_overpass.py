"""Use a footbridge with the mouse: place, draw wider, turn, widen, lifts, people up and down, trees beside it, a street across, a map street, undo, reopen."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CODE, TOP = 'crossing.footbridge', 5250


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
        return {o['instanceId']: o for o in json.loads(output.value.path().read_bytes())['objects']}

    def bridges(now=None):
        return [o for o in (now or objects()).values() if o['code'] == CODE]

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

    def undo():
        page.keyboard.press('Control+z')
        page.wait_for_timeout(200)

    def load(scene):
        page.set_input_files('#sceneFile', dict(name='street.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_timeout(600)

    try:
        page.goto((ROOT / 'index.html').as_uri(), timeout=30000)
        scene = page.evaluate("""()=>{
            const item=(id,code,y,options)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,0,y,0,0,options),version,sha256}
            }
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:[
                item('road','road.straight',0,{lengthMm:36000,roadWidthMm:13200}),
                ...[-8850,8850].map(y=>item('walk'+y,'sidewalk.paving',y,{repeat:12,walkWidthMm:4500,walkHeightMm:150}))
            ]}
        }""")
        load(scene)
        ground = objects()

        # Far from a street there is only the spot and the reason.
        page.click('[data-shelf=road]')
        assert not page.locator(f'#tiles [data-code="{CODE}"] small', has_text='세트').count()
        page.click(f'#tiles [data-code="{CODE}"]')
        page.mouse.move(*point(0, -22000))
        page.wait_for_selector('#snapGuide polygon[stroke="#e03238"]')
        assert page.locator('#ghost.blocked .verdict').count() == 1 and '차도' in page.inner_text('#obstacle')
        click(0, -22000)
        assert objects() == ground

        # Beside the middle it finds the street. R turns the stairs, a press places it.
        page.mouse.move(*point(3000, 900))
        page.wait_for_selector('#ghost:not(.blocked) .verdict')
        page.keyboard.press('r')
        click(3000, 900)
        now = objects()
        [bridge] = bridges(now)
        assert bridge['position'] == [3000, 0, 0] and bridge['options']['roadWidthMm'] == 13200
        assert bridge['options']['stairA'] == bridge['options']['stairB'] == 'left'
        assert bridge['options']['liftA'] and bridge['options']['liftB'], 'a new one has its lifts'
        assert {k: o for k, o in now.items() if o['code'] != CODE} == ground, 'nothing below changes'
        page.click('#finishPick')

        # Selected on its deck: the panel sets the width, R turns it back.
        click(3000, -3000, TOP)
        if page.locator('#toggleProperties').get_attribute('aria-pressed') != 'true':
            page.click('#toggleProperties')
        page.select_option('#bridgeWidth', '4500')
        assert bridges()[0]['options']['widthMm'] == 4500
        undo()
        page.keyboard.press('r')
        assert bridges()[0]['options']['stairA'] == 'right'
        undo()
        assert objects() == now
        page.keyboard.press('Escape')

        # People stand on the deck. Dragged off it they are on the sidewalk, and back.
        page.evaluate("pickAsset('people.walking')")
        click(3000, -2000, TOP)
        page.click('#finishPick')
        page.keyboard.press('Escape')
        people = objects()
        [who] = [k for k, o in people.items() if o['code'] == 'people.walking']
        assert people[who]['position'][2] == TOP
        foot = people[who]['position']
        drag((foot[0], foot[1], TOP + 800), (9000, 9000, 150 + 800))
        down = objects()[who]['position']
        assert down[2] == 150, down
        undo()
        assert objects() == people

        # A street across: the bridge steps aside with who is on it, one undo brings all back.
        page.keyboard.press('Escape')
        page.click('#decrease')
        page.evaluate("pickAsset('road.straight')")
        drag((3000, -16500), (3000, 16500))
        after = objects()
        [moved] = bridges(after)
        by = moved['position'][0] - 3000
        assert abs(by) > 6600 and moved['position'][1:] == [0, 0], moved['position']
        assert after[who]['position'] == [foot[0] + by, foot[1], TOP]
        assert sum(o['code'] == 'road.straight' for o in after.values()) > 1
        assert '육교' in page.inner_text('#hint')
        undo()
        assert objects() == people
        page.keyboard.press('Escape')

        # Reopened it is the same.
        load({**scene, 'objects': list(people.values())})
        assert objects() == people

        # Trees where it comes to stand go and are told, those beside it stay.
        trees = page.evaluate("""()=>[-14000,-7000,0,7000].map((x,i)=>{
            const {version,sha256}=ATLAS.items['landscape.tree']
            return {...Recipes.create('tree'+i,'landscape.tree',x,7700,0,150),version,sha256}
        })""")
        load({**scene, 'objects': scene['objects'] + trees})
        planted = objects()
        # Drawn from kerb to kerb it keeps its width, drawn along the street it gets wider.
        for end, width in ((0, 6000), 3000), ((1600, 500), 4500):
            page.evaluate(f"pickAsset('{CODE}')")
            drag((0, 500), end)
            now = objects()
            assert bridges(now)[0]['options']['widthMm'] == width and 'tree2' not in now, bridges(now)
            page.click('#finishPick')
            page.keyboard.press('Escape')
            undo()
            assert objects() == planted
        page.evaluate(f"pickAsset('{CODE}')")
        click(0, 500)
        now = objects()
        assert [k for k in planted if k not in now] == ['tree2', 'tree3'], now.keys()
        assert '가로수 2개를 지웠어요' in page.inner_text('#hint')
        page.click('#finishPick')

        # The switch takes both lifts away and brings them back.
        page.uncheck('#bridgeLift')
        assert not {'lift', 'liftA', 'liftB'} & {k for k, v in bridges()[0]['options'].items() if v}
        page.check('#bridgeLift')
        assert bridges()[0]['options'] == bridges(now)[0]['options']

        # A tree pulled into the stairs or the lift stands beside them, a new one as well.
        page.keyboard.press('Escape')
        for x in (9000, -2600):
            drag((-14000, 7700, 1000), (x, 7900, 1000))
            at = objects()['tree0']['position']
            assert at[0] == x and at[1] > 9300, at
            undo()
        page.keyboard.press('Escape')
        page.evaluate("pickAsset('street_furniture.bench')")
        click(0, -3000, TOP)
        page.click('#finishPick')
        page.keyboard.press('Escape')
        [bench] = [o for o in objects().values() if o['code'] == 'street_furniture.bench']
        assert bench['position'][2] == TOP

        # A copy keeps clear of the first one, deleting it leaves the ground as it was.
        def panel():
            if page.locator('#toggleProperties').get_attribute('aria-pressed') != 'true':
                page.click('#toggleProperties')
        click(0, 2500, TOP)
        panel()
        page.click('#copy')
        page.mouse.move(*point(1500, 0))
        page.wait_for_selector('#obstacle:visible')
        page.keyboard.press('Escape')
        click(0, 2500, TOP)
        page.keyboard.press('Delete')
        assert not bridges()
        undo()

        # A narrow sidewalk has no room for a lift. The panel says so, and a wide one has.
        kept = objects()
        for size, has in (('3.5', False), ('5', True)):
            page.keyboard.press('Escape')
            click(-9000, 9500 if size == '3.5' else 9000, 150)
            panel()
            field = page.get_by_label('폭', exact=True)
            field.fill(size)
            field.press('Enter')
            assert bool(bridges()[0]['options'].get('liftB')) == has and bridges()[0]['options']['liftA']
            page.keyboard.press('Escape')
            click(0, 2500, TOP)
            panel()
            assert ('4.1 m보다 좁아서' in page.inner_text('#inspector')) != has
        undo()
        undo()
        assert objects() == kept

        # A street of a map: across it at its own angle, wider with it and gone without it.
        walks = dict.fromkeys(('left', 'right'), dict(walkWidthMm=4500, walkHeightMm=150))
        load({**scene, 'objects': [], 'mapSource': 'OpenStreetMap', 'mapShapes': [
            dict(kind='road', points=[[-32000, -24000], [32000, 24000]], widthMm=13200, walks=walks)]})
        page.evaluate("pickAsset('crossing.footbridge')")
        click(800, 200)
        page.click('#finishPick')
        page.keyboard.press('Escape')
        kept = objects()
        [mapped] = bridges(kept)
        assert abs(mapped['rotation'] + mapped['options']['mapAngleDeg'] - 36.87) < .1 and mapped['options']['liftA'], mapped
        x, y, _ = mapped['position']
        assert abs(x * .6 - y * .8) < 5
        click(-24000, -18000)
        panel()
        width = page.get_by_label('차도 폭 (m)')
        width.fill('9.6')
        width.press('Enter')
        assert bridges()[0]['options']['roadWidthMm'] == 9600
        page.keyboard.press('Escape')
        undo()
        click(-24000, -18000)
        page.keyboard.press('Delete')
        assert not bridges() and '육교는 놓을 자리가 없어' in page.inner_text('#hint')
        undo()
        assert objects() == kept
        assert not errors, errors
        print('PASS · footbridge placed, turned, widened, walked on, its lifts and trees, copied, moved aside, on a map street, undone and reopened')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        check(browser)
        browser.close()
