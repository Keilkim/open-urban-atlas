"""Use public buildings with the mouse: search, place, ready sizes, another type, grips, turn, copy, undo, reopen, a court."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CODE = 'building.public'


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

    def public():
        return [o for o in objects().values() if o['code'] == CODE]

    def size(o):
        return [o['options'][k] for k in ('buildingType', 'widthMm', 'depthMm', 'floors')]

    def click(*at):
        page.mouse.move(*point(*at))
        page.wait_for_timeout(100)
        page.mouse.click(*point(*at))
        page.wait_for_timeout(200)

    def cards(word):
        page.fill('#query', word)
        page.wait_for_timeout(300)
        return page.locator('#tiles .tile, #tiles .siteCard').all_inner_texts()

    def load(scene):
        page.set_input_files('#sceneFile', dict(name='street.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_timeout(600)

    try:
        page.goto((ROOT / 'index.html').as_uri(), timeout=30000)
        scene = page.evaluate("""()=>{
            const item=(id,code,x,y,z,options)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y,0,z,options),version,sha256}
            }
            const shop={...AtlasLots.preset('retail'),widthMm:14000,depthMm:9000,frontage:'none',frontDepthMm:0}
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:[
                item('road','road.straight',0,0,0,{lengthMm:36000,roadWidthMm:7200}),
                item('walk','sidewalk.paving',0,-5100,0,{repeat:12,walkWidthMm:3000,walkHeightMm:150}),
                item('shop','building.commercial',18000,-11100,150,shop)
            ]}
        }""")
        load(scene)
        page.click('#decrease')
        page.click('#decrease')

        # Four cards on the shelf, all of them for the general word, one for an everyday word.
        page.click('[data-shelf=building]')
        assert page.locator(f'#tiles [data-code="{CODE}"]').count() == 1
        assert page.locator('#tiles [data-variant]').evaluate_all('els=>els.map(e=>e.dataset.variant)') == [
            'complex', 'library', 'gymnasium', 'fire_station']
        assert len(cards('공공건물')) == 14
        assert cards('동사무소') == ['주민센터'] and cards('경찰서') == ['경찰서']
        page.click(f'#tiles [data-code="{CODE}"]')
        click(-10000, -17700)
        [police] = public()
        assert size(police) == ['police_box', 45000, 22000, 5]
        page.keyboard.press('Escape')
        page.keyboard.press('Control+z')
        assert not public()

        # Small and against the sidewalk, then a larger size keeps its front there.
        cards('파출소')
        page.click(f'#tiles [data-code="{CODE}"]')
        click(0, -11600)
        [police] = public()
        assert size(police) == ['police_box', 14000, 10000, 2] and police['position'] == [0, -11600, 150]
        page.click('#finishPick')
        page.fill('#query', '')
        click(0, -11600, 7000)
        if page.locator('#toggleProperties').get_attribute('aria-pressed') != 'true':
            page.click('#toggleProperties')
        page.select_option('#lotSize', label='지구대')
        [police] = public()
        assert size(police) == ['police_box', 16000, 11000, 3] and police['position'] == [0, -12100, 150]

        # Another type starts with its own size and finds room beside the shop.
        page.select_option('#buildingType', 'library')
        [library] = public()
        assert size(library) == ['library', 32000, 20000, 3] and library['position'] == [-5000, -16600, 150]
        assert '빈자리' in page.inner_text('#hint')
        page.keyboard.press('Control+z')
        assert public() == [police]
        page.keyboard.press('Control+Shift+z')
        assert public() == [library]

        # A gymnasium has one floor and no grip for more, and its law sizes are explained.
        page.select_option('#buildingType', 'gymnasium')
        assert not page.locator('[data-grip=floors]').count() and page.locator('[data-grip=widthMm]').count() == 2
        assert '인구' in page.inner_text('#inspector')
        page.select_option('#buildingType', 'senior_center')
        page.select_option('#frontage', 'yard')
        [house] = public()
        assert house['options']['frontDepthMm'] == 5000 and house['position'][1] == -6600 - 5000 - 4500

        # A grip leaves the ready sizes, a turn and a copy keep everything else.
        x, y = page.locator('[data-grip=widthMm][data-side="1"]').evaluate(
            'n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}')
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 40, y + 23, steps=6)
        page.mouse.up()
        page.wait_for_timeout(300)
        [wide] = public()
        assert wide['options']['widthMm'] > 12000 and page.locator('#lotSize').evaluate('n=>n.selectedOptions[0].text') == '직접 정함'
        page.click('#copy')
        page.wait_for_timeout(300)
        first, second = public()
        assert first == wide and second['options'] == wide['options']
        page.keyboard.press('Delete')
        page.wait_for_timeout(200)
        assert public() == [wide]

        # Reopened it is the same.
        done = objects()
        load({**scene, 'objects': list(done.values())})
        assert objects() == done

        # A court put down on the sidewalk lies right behind it. People walk on it, trees do not grow there.
        load({**scene, 'objects': scene['objects'][:2]})
        cards('농구장')
        page.click('#tiles [data-code="kit.basketball"]')
        click(0, -9000)
        court = next(o for o in objects().values() if o['code'] == 'kit.basketball')
        assert court['position'] == [0, -6600 - 12500, 0]
        cards('보행자')
        page.click('#tiles [data-code="people.walking"]')
        click(3000, -19000)
        cards('느티나무')
        page.click('#tiles [data-code="landscape.zelkova"]')
        click(0, -19000)
        assert '농구장과 겹쳐요' in page.inner_text('#obstacle')
        page.click('#finishPick')
        done = objects()
        assert len(done) == 4 and done[court['instanceId']] == court
        load({**scene, 'objects': list(done.values())})
        assert objects() == done
        assert not errors, errors
        print('PASS · public buildings found by everyday words, placed, resized, exchanged, copied, undone and reopened, a court with people')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        check(browser)
        browser.close()
