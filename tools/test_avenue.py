"""Exercise the new streetscape palette, planted strips and tree edits in Chrome."""
import json
import struct
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TREES = {'landscape.' + name for name in ('zelkova', 'ginkgo', 'plane', 'cherry', 'sapling')}
GUARD, STRIP = 'landscape.tree_guard', 'landscape.green_strip'
LIFT, STAIRS, VENT = 'transit.subway_elevator', 'transit.subway_stairs', 'transit.subway_vent'
SHADE = 'street_furniture.shade'
NEW = TREES | {GUARD, STRIP, SHADE, LIFT, STAIRS, VENT}


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)

    def search(query, expected):
        page.fill('#query', query)
        codes = page.locator('#tiles .tile').evaluate_all('nodes=>nodes.map(n=>n.dataset.code)')
        assert expected <= set(codes), (query, codes)

    def pick(code):
        page.click(f'#tiles .tile[data-code="{code}"]')
        if not page.is_visible('#inspector'):
            page.click('#pickSettings')

    def place(x=0, y=0, *, blocked=False):
        point = page.locator('#world').evaluate("""(n,[x,y])=>{
            const pos=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(n.getScreenCTM())
            return [pos.x,pos.y]
        }""", [x, y])
        page.mouse.click(*point)
        if blocked:
            assert page.is_visible('#obstacle') and '겹칩니다' in page.inner_text('#obstacle')
            assert page.locator('#draw .unit').count() == 3
            return
        page.click('#pointer')

    def export(kind):
        page.click('#save')
        with page.expect_download() as download:
            page.click('#'+kind+'Out')
        return download.value.path().read_bytes()

    def load(data):
        page.set_input_files('#sceneFile', {
            'name': 'avenue.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()
        })

    def reopen(data):
        page.click('#blank')
        assert not page.locator('#draw .unit').count()
        load(data)
        page.wait_for_selector('#draw .unit')
        saved = json.loads(export('json'))
        assert saved['objects'] == data['objects']
        assert saved['view'] == data['view']

    try:
        page.goto((ROOT / entry).as_uri())
        page.click('#blank')
        available = page.evaluate('AtlasAvenue.codes')
        assert len(available) == 11 and set(available) == NEW
        listed=set()
        for shelf in ('nature','transit','stuff'):
            page.click(f'#categories [data-shelf="{shelf}"]')
            listed.update(page.locator('#tiles .tile').evaluate_all('nodes=>nodes.map(n=>n.dataset.code)'))
        assert NEW <= listed, NEW-listed
        search('가로수', TREES | {'landscape.tree'})
        search('지하철 입구', {'transit.subway_entrance', LIFT, STAIRS})
        search('그늘막', {SHADE})
        search('환풍구', {VENT})
        search('지하철 승강기', {LIFT})
        search('플라타너스', {'landscape.plane'})
        pick('landscape.plane')
        place()
        # Select a painted part of the tree rather than relying on the centre
        # of an irregular canopy's bounding box to be clickable.
        node = page.locator('#draw .unit').first
        point = node.evaluate("""n=>{
            const b=n.getBoundingClientRect()
            for(let y=b.top+8;y<b.bottom;y+=8)for(let x=b.left+8;x<b.right;x+=8){
                if(document.elementFromPoint(x,y)?.closest('.unit')===n)return [x,y]
            }
        }""")
        assert point, 'Missing tree hit area'
        page.mouse.click(*point)
        if not page.is_visible('#treeKind'):
            page.click('#toggleProperties')
        assert page.input_value('#treeKind') == 'landscape.plane'
        page.select_option('#treeKind', 'landscape.ginkgo')
        assert page.input_value('#treeKind') == 'landscape.ginkgo'
        height = page.locator('#treeHeight')
        assert float(height.get_attribute('step')) == .1
        height.fill('8.36')
        height.blur()
        assert float(height.input_value()) == 8.4
        before = json.loads(export('json'))
        tree, = before['objects']
        assert tree['code'] == 'landscape.ginkgo' and tree['options']['heightMm'] == 8400
        assert not tree['options'].get('guard')
        page.click('#treeGuard')
        assert page.is_checked('#treeGuard')
        guard = page.locator('#draw .unit use[href*="landscape-tree_guard-"]')
        assert guard.count() and page.locator('#draw .unit use[href*="landscape-ginkgo-"]').count()
        page.focus('#canvas')
        page.keyboard.press('Control+z')
        assert not guard.count() and json.loads(export('json'))['objects'] == before['objects']
        page.keyboard.press('Control+y')
        assert guard.count()
        guarded = json.loads(export('json'))
        item, = guarded['objects']
        assert item['instanceId'] == tree['instanceId'] and item['options']['guard'] is True
        assert item['options']['heightMm'] == 8400
        assert any(r['type'] == 'attached' and r['a'] == item['instanceId']+'/guard'
                   and r['b'] == item['instanceId'] for r in guarded['relations'])
        reopen(guarded)
        assert guard.count()
        item['options']['heightMm'] = 8425
        load(guarded)
        expect(page.locator('#hint')).to_contain_text('10 cm')
        assert json.loads(export('json'))['objects'][0]['options']['heightMm'] == 8400

        page.click('#blank')
        search(STRIP, {STRIP})
        for angle, xy in [(0, (-3000, -2000)), (90, (8400, 2400))]:
            pick(STRIP)
            page.click('#widen')
            page.click('#widen')
            if angle:
                page.click('#rotate')
                # The first 18 m strip extends to x=6000. A perpendicular
                # strip at x=4000 crosses it. Retry outside its footprint.
                place(4000, 2400, blocked=True)
            place(*xy)
        planted = json.loads(export('json'))
        assert len(planted['objects']) == 2
        reopen(planted)
        for obj, angle in zip(planted['objects'], [0, 90]):
            assert obj['code'] == STRIP and obj['rotation'] == angle and obj['options']['repeat'] == 3
            units = page.locator('#draw .unit[data-id="'+obj['instanceId']+'"]')
            # Recover the plan coordinates from the 45-degree placement transforms.
            coords = units.evaluate_all("""nodes=>nodes.map(n=>{
                const {e:x,f:y}=n.transform.baseVal.getItem(0).matrix
                return [Math.round(y+x/Math.sqrt(3)),Math.round(y-x/Math.sqrt(3))]
            })""")
            x, y, _ = obj['position']
            assert sorted(coords) == [[x, y+d] if angle else [x+d, y] for d in (-6000, 0, 6000)]

        # A separated grid keeps each asset visible and exercises all four
        # projections, including the repeated use of the same style library.
        fixture = page.evaluate("""()=>({
            ...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,
            objects:AtlasAvenue.codes.map((code,i)=>{
                const {version,sha256}=ATLAS.items[code]
                const x=(i%4-1.5)*11000,y=(Math.floor(i/4)-1)*11000
                return {...Recipes.create('item-'+i,code,x,y),version,sha256}
            })
        })""")
        reopen(fixture)
        for angle in (45, 135, 225, 315):
            assert page.inner_text('#degrees') == str(angle)+'°'
            page.evaluate("""angle=>{
                for(const [i,code] of AtlasAvenue.codes.entries()){
                    const uses=document.querySelectorAll('#draw [data-id="item-'+i+'"] use')
                    const key=code.replaceAll('.','-')+'-'+angle+'-'
                    if(!uses.length||![...uses].every(u=>u.getAttribute('href').includes(key)
                        &&u.getBBox().width>0&&u.getBBox().height>0))
                        throw Error('Missing '+code+' view '+angle)
                }
            }""", angle)
            page.click('#chooseView')
            page.click(f'#paletteDirections [data-angle="{(angle + 90) % 360}"]')
        svg = ET.fromstring(export('svg'))
        ids = {el.get('id') for el in svg.iter() if el.get('id')}
        assert all(u.get('href')[1:] in ids for u in svg.iter() if u.tag.endswith('}use'))
        assert {u.get('data-id') for u in svg if u.get('class') == 'unit'} == {o['instanceId'] for o in fixture['objects']}
        png = export('png')
        assert png.startswith(b'\x89PNG\r\n\x1a\n') and max(struct.unpack_from('>II', png, 16)) == 3600
        # Opening the starter scene must also round-trip the user's grid.
        page.click('#snapStepButton')
        page.click('#choiceList [data-value="600"]')
        page.click('#gridBtn')
        previous = json.loads(export('json'))
        search('그늘막', {SHADE})
        pick(SHADE)
        page.click('#avenueExample')
        example = json.loads(export('json'))
        assert example == json.loads((ROOT/'scenes/station.json').read_text())
        assert page.locator('#draw [data-id="guarded"]').count() == 3
        assert page.locator('#draw [data-id="lift"]').count() == 2
        assert page.locator('#draw [data-id="shade"]').count() == 2
        page.click('#undo')
        restored = json.loads(export('json'))
        assert restored['objects'] == previous['objects'] and restored['grid'] == previous['grid']
        page.click('#redo')
        assert json.loads(export('json')) == example
        # Put one person below the pavement on a descending flight and
        # make sure the cut at the opening is kept after SVG export.
        walker = next(o for o in example['objects'] if o['instanceId']=='passer-4')
        walker['position'] = [4700,-7750,-450]
        reopen(example)
        for angle in (135, 225, 315, 45):
            page.click('#chooseView')
            page.click(f'#paletteDirections [data-angle="{angle}"]')
            assert page.locator('#draw [data-id="passer-4"] clipPath').count() == 1
        svg = ET.fromstring(export('svg'))
        assert any(e.get('id') == 'stair-cut-passer-4' for e in svg.iter())
        assert not errors, errors
        print('PASS ·', entry, '· Korean search, tree edits, history, 6 m planted strips, 44 views, JSON, SVG and PNG')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        try:
            check(chrome, 'index.html')
            if '--index' not in sys.argv:
                check(chrome, 'Open-Urban-Atlas.html')
        finally:
            chrome.close()
