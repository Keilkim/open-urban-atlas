"""Exercise vehicle lighting, rider defaults and scene round trips in Chrome."""
import json
from pathlib import Path
import sys
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    click = p.click

    def load(data):
        p.set_input_files('#sceneFile', dict(name='vehicles.json', mimeType='application/json', buffer=data))
        p.wait_for_selector('#draw .unit[data-id="car"]')
        p.wait_for_selector('html[data-art-loading]', state='detached')

    def export(fmt):
        click('#save')
        with p.expect_download() as out:
            click('#' + fmt + 'Out')
        return out.value.path().read_bytes()

    def lit(*ids):
        for attr in ['data-vehicle-light', 'data-headlight-beam']:
            found = p.locator(f'#draw [{attr}]').evaluate_all('(nodes,a)=>nodes.map(n=>n.getAttribute(a))', attr)
            assert sorted(found) == sorted(ids), (attr, found, ids)

    try:
        p.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=35000)
        # Two identical cars and two bicycles must be independently switchable.
        scene = p.evaluate("""() => {
          const kinds = {taxi:'taxi',bus:'bus',car:'car',other:'car',truck:'truck',
                         moto:'motorcycle',parked:'bicycle',riding:'bicycle'}
          const objects = Object.entries(kinds).map(([id,kind],i)=>{
            const code='vehicle.'+kind, {version,sha256}=ATLAS.items[code]
            return {...Recipes.create(id,code,i*7000,-i*7000),version,sha256}
          })
          return {...ATLAS.scene,objects}
        }""")
        load(json.dumps(scene).encode())
        lit()
        click('[data-sky=night]')
        others = ['taxi', 'bus', 'other', 'truck', 'moto']
        lit(*others, 'car')
        click('#draw .unit[data-id="car"]', button='right')
        assert p.is_checked('#vehicleLights') and p.is_hidden('#bikeRider')
        click('#vehicleLights')
        lit(*others)

        # The open space inside the frame should still select the bicycle.
        click('#exitInspect')
        click('#draw .unit[data-id="riding"]', button='right')
        assert not p.is_checked('#bikeRider') and not p.is_checked('#vehicleLights')
        click('#bikeRider')
        assert p.is_checked('#vehicleLights')
        lit(*others, 'riding')
        click('#bikeRider')
        lit(*others)
        click('#bikeRider')
        click('#vehicleLights')
        lit(*others)
        click('#undo')
        lit(*others, 'riding')
        click('#redo')
        lit(*others)
        click('#undo')
        # The rider stays selected, and its toolbar would cover the next bicycle.
        click('#pointer')
        click('#draw .unit[data-id="parked"]', button='right')
        click('#vehicleLights')
        click('#autoBikeLights')
        lit(*others, 'riding')
        click('#vehicleLights')
        enabled = [*others, 'riding', 'parked']
        lit(*enabled)
        for dark in ['[data-sky=day]', '#noLight']:
            click(dark)
            lit()
        click('[data-sky=night]')
        lit(*enabled)

        saved = export('json')
        opts = {o['instanceId']: o['options'] for o in json.loads(saved)['objects']}
        assert opts['car']['vehicleLights'] is False and opts['parked']['vehicleLights'] is True
        assert opts['riding']['rider'] is True
        click('#blank')
        load(saved)
        lit(*enabled)
        svg = ElementTree.fromstring(export('svg'))
        for attr in ['data-vehicle-light', 'data-headlight-beam']:
            assert sorted(n.get(attr) for n in svg.findall(f'.//*[@{attr}]')) == sorted(enabled)
        rider, = [n.get('href') for n in svg.findall('.//{*}use') if '-rider' in n.get('href', '')]
        assert svg.find(f'.//*[@id="{rider[1:]}"]') is not None
        # When the vehicle turns away the beam still lights the road ahead.
        for angle, head, tail in [(45, 2, 0), (225, 0, 2)]:
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            lights = p.locator('[data-vehicle-light="other"]')
            assert lights.locator('[fill="url(#headlightGlow)"]').count() == head
            assert lights.locator('[fill="url(#tailGlow)"]').count() == tail
            matrix = p.locator('[data-headlight-beam="other"]').evaluate('n=>n.transform.baseVal[0].matrix.a')
            assert (matrix > 0) == (angle == 45)
        lit(*enabled)
        assert not errors, errors
        print('PASS', source, '· vehicle lights, rider defaults, overrides, undo, JSON and SVG')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, entry)
        chrome.close()
