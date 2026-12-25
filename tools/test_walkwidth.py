"""Exercise the width shortcut, grips, reflow, history and channelization in Chrome."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def load(scene):
        page.set_input_files('#sceneFile', dict(name='walk.json', mimeType='application/json',
                                                buffer=json.dumps(scene).encode()))
        page.wait_for_selector('#draw [data-id="' + scene['objects'][0]['instanceId'] + '"]')

    def download(kind):
        page.click('#save')
        with page.expect_download() as event:
            page.click('#' + kind + 'Out')
        return event.value.path().read_bytes()

    def save():
        return json.loads(download('json'))

    def select(key):
        page.click('#pointer')
        x, y = page.locator('#draw [data-id="' + key + '"]').first.evaluate("""node=>{
          const b=node.getBoundingClientRect()
          for (const f of [.5,.3,.7,.2,.8,.1,.9])for(const g of [.5,.3,.7,.2,.8,.1,.9]){
            const x=b.x+b.width*f,y=b.y+b.height*g
            if(node.contains(document.elementFromPoint(x,y)))return [x,y]
          }
          throw Error('No visible area '+node.dataset.id)
        }""")
        page.mouse.click(x, y)

    try:
        page.goto(entry if entry.startswith('http') else (ROOT / entry).as_uri())
        page.click('#blank')
        # Keep the draw tool active after the first click. Pressing the
        # existing pavement again should expose width without painting twice.
        page.evaluate("pickAsset('road.straight')")
        x, y = page.locator('#world').evaluate("""world=>{
          const p=new DOMPoint(0,0).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""")
        page.mouse.click(x, y)
        page.mouse.click(x, y)
        page.click('#groundMode')
        page.select_option('#roadWidth', '13200')
        single, = save()['objects']
        assert single['options']['roadWidthMm'] == 13200
        page.click('#blank')
        street, junction = page.evaluate("""()=>{
          const item=(id,code,x,y,r,options={})=>{
            const {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,x,y,r,0,options),version,sha256}
          }
          const scene=(...objects)=>({...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects})
          const w='sidewalk.paving',street='road.straight',home='building.house'
          return [
            scene(item('road',street,0,0,0,{lengthMm:42000}),
              item('walk',w,0,-5100,0,{repeat:3}),item('left',w,-6000,-5100,0),
              item('right',w,6000,-5100,180),item('across',w,0,5100,0),
              item('home',home,0,-6600-ATLAS.items[home].design.dimensions[1]/2,0),
              item('cut','curb.ramp',3000,-4650,0,{widthMm:1800})),
            scene(item('junction',Recipes.junction,0,0,0))
          ]
        }""")
        load(street)
        select('road')
        assert page.input_value('#streetWidth') == '7.2'
        page.click('#exitInspect')
        assert page.inner_text('#groundMode') == '폭 7.2 m'
        page.click('#groundMode')
        page.select_option('#roadWidth', '9600')
        wide = save()
        road, walk, left, right, across, home, cut = wide['objects']
        assert walk['position'][1] == -6300 and cut['position'][1] == -5850
        assert home['position'][1] == street['objects'][5]['position'][1]-1200
        page.click('#exitInspect')
        select('right')
        page.click('#groundMode')
        page.fill('#walkWidth', '4.7')
        page.press('#walkWidth', 'Tab')
        # The number stands in the open panel, not a second time on the button.
        assert page.inner_text('#groundMode') == '폭' and page.input_value('#walkWidth') == '4.7'
        full = save()
        for o in full['objects'][1:4]:
            assert o['position'][1] == -7150 and o['options']['walkWidthMm'] == 4700, o
        assert full['objects'][4] == across and full['objects'][6] == cut
        assert full['objects'][5]['position'][1] == home['position'][1]-1700
        page.click('#undo')
        assert save()['objects'] == wide['objects']
        page.click('#redo')
        assert save()['objects'] == full['objects']
        load(full)
        assert save()['objects'] == full['objects']
        select('right')
        grip = page.locator('[data-grip="walkWidthMm"][data-side="1"]')
        x, y = grip.evaluate('e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}')
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+54, y-31, steps=4)
        page.wait_for_selector('#readout')
        page.mouse.up()
        further = save()['objects']
        assert further[3]['options']['walkWidthMm'] > 4700
        assert further[3]['position'][1] + further[3]['options']['walkWidthMm']/2 == -4800
        page.set_viewport_size({'width': 320, 'height': 640})
        page.click('#fit')
        page.click('#groundMode')
        page.click('#walkMore')
        assert float(page.input_value('#walkWidth')) == (further[3]['options']['walkWidthMm']+100)/1000
        assert page.evaluate('document.body.scrollWidth <= 320')
        page.set_viewport_size({'width': 1366, 'height': 900})
        load(junction)
        select('junction')
        if not page.is_visible('#roadWidth'):
            page.click('#toggleProperties')
        assert page.input_value('#cornerRadius') == 'auto'
        page.select_option('#roadWidth', '19200')
        islands = page.locator('#draw [data-ground="traffic-island"]')
        assert islands.count() == 4
        assert download('svg').count(b'data-ground="traffic-island"') == 4
        assert page.is_hidden('#trafficIslands')
        page.click('#roadDetails summary')
        page.uncheck('#trafficIslands')
        assert islands.count() == 0
        scene = save()
        assert len(scene['objects']) == 1 and scene['objects'][0]['options']['trafficIslands'] is False
        page.click('#undo')
        assert islands.count() == 4
        # Drive the bundled T through the same edit, including both
        # attached driveways, the stem endpoint and all three crossings.
        tee = json.loads((ROOT / 'scenes/widths.json').read_bytes())
        load(tee)
        assert islands.count() == 0
        # The file holds the crossing of an earlier version: opening it takes
        # the checksum of today, and nothing else changes.
        opened = save()['objects']
        same = lambda objects: [{k: v for k, v in o.items() if k != 'sha256'} for o in objects]
        assert same(opened) == same(tee['objects'])
        assert {o['code'] for o, old in zip(opened, tee['objects']) if o != old} <= {'crossing.assembly'}
        select('street')
        page.click('#groundMode')
        assert page.input_value('#roadWidth') == '13200'
        page.select_option('#roadWidth', '19200')
        assert islands.count() == 2
        result = save()
        by_id = {o['instanceId']: o for o in result['objects']}
        assert by_id['branch']['options']['lengthMm'] == 30000
        for old in tee['objects']:
            if old['code'].startswith('building.') or old['instanceId'] == 'public':
                assert by_id[old['instanceId']]['position'][1] == old['position'][1] - 3000
            if old['code'] == 'crossing.assembly':
                assert by_id[old['instanceId']]['options']['roadWidthMm'] == 19200
        page.click('#undo')
        assert islands.count() == 0
        assert save()['objects'] == opened
        # A block imported as native streets has four corners and 32 pads.
        # The last pad before the NE corner is only 1.8 m long.
        block = page.evaluate("""()=>{
          const roads=[[[12,15],[48,15]],[[48,15],[48,45]],[[48,45],[12,45]],[[12,45],[12,15]]]
            .map(points=>({points,tags:{highway:'residential',width:'7.2'}}))
          const {objects}=AtlasMapLayout.convert({roads,buildings:[]},{x:0,y:0,w:60,h:60})
          return {...ATLAS.scene,view:45,objects}
        }""")
        load(block)
        select('map-1')
        page.click('[data-next="block"]')
        ring = save()['objects']
        assert len(ring) == 36
        assert len({o['options']['pavingGroup'] for o in ring[4:]}) == 1
        select(ring[8]['instanceId'])
        page.click('#groundMode')
        page.click('#walkMore')
        edited = save()
        top = edited['objects'][4:14]
        assert all(o['options']['walkWidthMm'] == 3100 for o in top)
        assert top[-2]['options']['lengthMm'] == 1800
        assert edited['objects'][14:24] == ring[14:24]
        page.click('#undo')
        assert save()['objects'] == ring
        page.click('#redo')
        assert save()['objects'] == edited['objects']
        page.click('#blank')
        load(edited)
        assert save()['objects'] == edited['objects']
        assert not errors, errors
        print('PASS', entry, 'street width, adjacent pavement, house, ramp, mobile, grip, history, JSON, SVG islands')
    finally:
        if errors:
            print(errors)
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for path in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, path)
        chrome.close()
