"""Run the editor's hover and Shift-click controls in Chrome with two overlapping SVGs.

    python3 tools/test_peek.py
"""
import json
from pathlib import Path
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FRONT = '#draw .unit[data-id="front"]'
REAR = '#draw .unit[data-id="rear"]'
ACTIVE = '#draw .unit[mask], #draw .unit[opacity]'


def run(browser,source):
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto((ROOT / source).as_uri())
        # Both centres project to the same screen x at 45°. The person is
        # outside the building footprint, directly behind an opaque storefront.
        scene = page.evaluate("""() => {
          function item(instanceId, code, position, options={}) {
            const {version, sha256} = ATLAS.items[code];
            return {instanceId, code, position, rotation:0, options, version, sha256};
          }
          return {...ATLAS.scene, view:45, objects:[
            item('rear', 'people.standing', [-5000,-5000,0]),
            item('front', 'building.commercial', [0,0,0],
                 {buildingType:'retail', widthMm:8000, depthMm:6000, floors:3})
          ]};
        }""")
        page.set_input_files('#sceneFile', {
            'name': 'peek.json', 'mimeType': 'application/json',
            'buffer': json.dumps(scene).encode('utf-8')
        })
        page.wait_for_selector(REAR)
        assert page.locator('#draw .unit').count() == 2
        assert page.get_attribute('#peekBtn', 'aria-pressed') == 'true'
        point = page.locator(REAR).evaluate("""node => {
          const b = node.getBoundingClientRect();
          const x = Math.round(b.x + b.width/2), y = Math.round(b.y + b.height/2);
          const ids = document.elementsFromPoint(x,y).map(el => el.closest('.unit')?.dataset.id);
          const stack = [...new Set(ids.filter(Boolean))];
          if (stack.join(',') !== 'front,rear') throw Error('Unexpected hit order ' + stack);
          return [x,y];
        }""")

        def hover():
            page.mouse.move(*point)
            page.wait_for_selector(ACTIVE, state='attached')
            assert page.locator(ACTIVE).count() == 1
            assert page.locator(FRONT).evaluate("""node => {
              const mask = node.getAttribute('mask');
              if (mask) return document.getElementById(mask.slice(5,-1))?.localName === 'mask';
              const opacity = Number(node.getAttribute('opacity'));
              return opacity > 0 && opacity < 1;
            }""")

        def shift_click(expected):
            page.keyboard.down('Shift')
            try:
                page.mouse.click(*point)
            finally:
                page.keyboard.up('Shift')
            if not page.is_visible('#inspector'):
                page.click('#toggleProperties')
            page.wait_for_selector('#inspector #remove')
            actual = page.get_attribute('#inspector','data-code')
            assert actual == expected, (actual, expected)
            page.click('#pointer')

        hover()
        page.mouse.move(5, 5)
        page.wait_for_selector(ACTIVE, state='detached')
        hover()
        shift_click('people.standing')

        page.click('#peekBtn')
        assert page.get_attribute('#peekBtn', 'aria-pressed') == 'false'
        page.mouse.move(*point)
        page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        assert not page.locator(ACTIVE).count()
        shift_click('building.commercial')
        page.click('#peekBtn')
        assert page.get_attribute('#peekBtn', 'aria-pressed') == 'true'

        # Activate the actual save controls in the same task, without moving
        # the mouse away first. This exercises saveImage's own mask cleanup.
        hover()
        with page.expect_download() as download:
            active = page.evaluate("""selector => {
                document.querySelector('#save').click();
                const count = document.querySelectorAll(selector).length;
                document.querySelector('#svgOut').click();
                return count;
            }""", ACTIVE)
        assert active == 1, 'The mask should still be active when starting SVG export'
        data = download.value.path().read_bytes()
        assert b'peek-mask-' not in data
        units = {el.get('data-id'): el for el in ET.fromstring(data).iter() if el.get('class') == 'unit'}
        assert set(units) == {'front', 'rear'}
        for unit in units.values():
            assert 'mask' not in unit.attrib and 'opacity' not in unit.attrib, unit.attrib
        assert not errors, errors
        print('PASS ·',source,'· 투시 표시와 해제, Shift+클릭 뒤쪽 선택, 비활성화, SVG 내보내기')
    finally:
        page.close()


def finger(browser, source):
    """On a phone another tap on what is selected goes on to the thing behind it, and then to the front again."""
    context = browser.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True)
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto((ROOT / source).as_uri())
        scene = page.evaluate("""() => {
          const item = (instanceId, code, position, options={}) => {
            const {version, sha256} = ATLAS.items[code];
            return {instanceId, code, position, rotation:0, options, version, sha256};
          };
          return {...ATLAS.scene, view:45, objects:[
            item('lot', 'sidewalk.paving', [0,0,0], {site:true, lengthMm:12000, walkWidthMm:20000, walkHeightMm:0}),
            item('rear', 'street_furniture.bench', [-4800,-4800,0]),
            item('front', 'building.commercial', [0,0,0], {buildingType:'retail', widthMm:8000, depthMm:6000, floors:3})
          ]};
        }""")
        page.set_input_files('#sceneFile', dict(name='peek.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_selector(REAR)
        spot = """node => {
          const b = node.getBoundingClientRect(), x = b.x + b.width/2, y = b.y + b.height/2;
          if (document.elementFromPoint(x,y).closest('.unit').dataset.id !== 'front') throw Error('Not hidden');
          return [x,y];
        }"""
        point = page.locator(REAR).evaluate(spot)

        def tap(at):
            page.touchscreen.tap(*at)
            page.wait_for_timeout(60)
            if not page.is_visible('#objectTools'):
                return None
            if page.is_hidden('#inspector'):
                page.locator('#objectTools button:visible', has_text='속성').tap()
            code = page.get_attribute('#inspector', 'data-code')
            page.click('#exitInspect') if page.is_visible('#exitInspect') else None
            return code

        villa, bench = 'building.commercial', 'street_furniture.bench'
        assert [tap(point) for _ in range(4)] == [villa, bench, villa, bench]
        # Another place on the building is the building. With only the lot behind it,
        # it stays selected.
        front = page.locator(FRONT).evaluate('n=>{const b=n.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height*.72]}')
        assert [tap(front) for _ in range(3)] == [villa]*3
        page.tap('#peekBtn')
        assert [tap(point) for _ in range(2)] == [villa]*2
        assert not errors, errors
        print('PASS ·', source, '· phone: another tap reaches behind the building')
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            for source in ('index.html','Open-Urban-Atlas.html'):
                run(browser,source)
                finger(browser,source)
        finally:
            browser.close()
