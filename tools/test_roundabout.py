"""Use a roundabout with the mouse: place, resize, three arms, move, copy, cars on it, a wider street, delete, undo, reopen."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CODE, ROAD = 'road.intersection.roundabout', 'road.straight'
END = dict(mini=21000, small=23500, single=31000, double=39000)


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

    def rings(now=None):
        return [o for o in (now or objects()).values() if o['code'] == CODE]

    def ends():
        """How far from the middle every street begins."""
        out = []
        for o in objects().values():
            if o['code'] == ROAD:
                out.append(abs(o['position'][1 if o['rotation'] % 180 else 0]) - o['options']['lengthMm'] / 2)
        return out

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

    def pick(code):
        page.evaluate('code=>pickAsset(code)', code)
        page.wait_for_timeout(100)

    def select(*at):
        page.keyboard.press('Escape')
        click(*at)
        if page.locator('#toggleProperties').get_attribute('aria-pressed') != 'true':
            page.click('#toggleProperties')

    def load(scene):
        page.set_input_files('#sceneFile', dict(name='streets.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_timeout(600)

    try:
        page.goto((ROOT / 'index.html').as_uri(), timeout=30000)
        scene = page.evaluate("""()=>{
            const item=(id,code,x,y,r,options)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y,r,0,options),version,sha256}
            }
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:[
                item('h','road.straight',0,0,0,{lengthMm:86000,roadWidthMm:7200}),
                item('v','road.straight',0,0,90,{lengthMm:86000,roadWidthMm:7200})
            ]}
        }""")
        load(scene)
        streets = objects()

        # The card finds the middle of the crossing and the size for these streets.
        page.click('[data-shelf=road]')
        page.click(f'#tiles [data-code="{CODE}"]')
        page.mouse.move(*point(1900, -1500))
        page.wait_for_selector('#ghost .unit')
        assert '차도에 맞춤' in page.inner_text('#hint')
        click(1900, -1500)
        placed = objects()
        [ring] = rings(placed)
        assert ring['position'] == [0, 0, 0] and ring['options'] == {'ring': 'small'}
        assert ends() == [END['small']] * 4
        page.click('#finishPick')

        # Every size cuts the streets again. One undo for each step.
        select(0, 0, 100)
        for size in ('single', 'double', 'mini'):
            page.select_option('#ringSize', size)
            page.wait_for_timeout(200)
            assert ends() == [END[size]] * 4, size
        for _ in range(3):
            undo()
        assert objects() == placed
        page.keyboard.press('Control+Shift+z')
        page.wait_for_timeout(200)
        assert ends() == [END['single']] * 4
        undo()

        # An arm with a street stays. Without it there are three, and R finds no other way.
        select(0, 0, 100)
        page.select_option('#ringLegs', '3')
        page.wait_for_timeout(200)
        assert '차도' in page.inner_text('#obstacle') and page.input_value('#ringLegs') == '4' and objects() == placed
        select(-33000, 0)
        page.keyboard.press('Delete')
        select(0, 0, 100)
        page.select_option('#ringLegs', '3')
        page.wait_for_timeout(200)
        [tee] = rings()
        assert tee['options'] == {'ring': 'small', 'legs': 3} and tee['rotation'] == 270
        page.keyboard.press('r')
        page.wait_for_timeout(200)
        assert rings() == [tee]
        undo()
        undo()
        assert objects() == placed

        # Pulled along the street it closes the old place. Its copy stands beside it.
        page.keyboard.press('Escape')
        click(0, 0, 100)
        drag((0, 0, 100), (-24000, 400, 100))
        [moved] = rings()
        assert moved['position'][0] < -20000 and moved['position'][1:] == [0, 0]
        undo()
        page.keyboard.press('Control+d')
        click(0, 44000)
        both = rings()
        assert sorted(o['position'][1] for o in both) == [0, 2 * END['small']], both
        undo()
        assert objects() == placed

        # Cars look the way the traffic goes: against the clock.
        page.keyboard.press('Escape')
        pick('vehicle.car')
        for at in ((5200, 5200), (-5200, 5200), (-5200, -5200), (5200, -5200)):
            click(*at)
        page.click('#finishPick')
        full = objects()
        cars = [o for o in full.values() if o['code'] == 'vehicle.car']
        turn = [(o['rotation'] + o['options'].get('mapAngleDeg', 0)) % 360 for o in cars]
        assert [round(a) for a in turn] == [315, 45, 135, 225], turn
        # Set down on the street, the same car follows the street.
        page.keyboard.press('Escape')
        x, y, _ = cars[2]['position']
        drag((x, y, 700), (2000, -30000, 700))
        car = objects()[cars[2]['instanceId']]
        assert car['rotation'] == 270 and 'mapAngleDeg' not in car['options'], car
        undo()
        assert objects() == full

        # A street that is widened later still meets its arm.
        select(-33000, 0)
        page.select_option('#roadWidth', '9600')
        page.wait_for_timeout(200)
        assert ends() == [END['small']] * 4 and rings() == rings(full)
        undo()

        # Without it the streets run through and carry the cars that were on them.
        page.keyboard.press('Escape')
        click(0, 0, 100)
        page.keyboard.press('Delete')
        page.wait_for_timeout(300)
        rest = objects()
        assert not rings(rest) and sum(o['code'] == ROAD for o in rest.values()) == len(streets)
        undo()

        # Reopened it is the same. The roundabout of an older file stays as it was.
        load({**scene, 'objects': list(full.values())})
        assert objects() == full
        old = {**ring, 'instanceId': 'old', 'options': {},
               'sha256': 'e546a35dc92316a9eb4a8107689b524d744edd2cc10f62c7dcb8a10d9369116c'}
        load({**scene, 'objects': [old]})
        select(0, 3000)
        assert page.input_value('#ringSize') == '' and rings()[0]['options'] == {}
        page.select_option('#ringSize', 'small')
        page.wait_for_timeout(200)
        assert rings()[0]['options'] == {'ring': 'small'}
        assert not errors, errors
        print('PASS · roundabout placed, resized, opened to three arms, moved, copied, driven round, deleted and reopened')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        check(browser)
        browser.close()
