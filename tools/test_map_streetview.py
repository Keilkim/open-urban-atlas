"""Check clicked Google Maps requests without opening Google or using a key."""
import json
from math import hypot
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, download, upload


def run(browser, url, touch=False):
    size = dict(width=390, height=844) if touch else dict(width=1440, height=960)
    p = browser.new_page(viewport=size, is_mobile=touch, has_touch=touch, offline=url.startswith('file:'))
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    # Stub the window boundary. No panorama, metadata or tile request leaves the test.
    p.add_init_script('window.requests=[]; window.open=(...args)=>{window.requests.push(args);return null}')
    p.goto(url + '?map')
    button = p.locator('#mapStreetView')
    click = p.tap if touch else p.click
    expect(button).to_be_hidden()

    def at(x, y):
        return p.locator('#world').evaluate("""(world,[x,y])=>{
          const angle=parseInt(document.getElementById('degrees').textContent)
          const [u,v]=AtlasBearing.rot([x,y],angle-45)
          const q=new DOMPoint((u-v)*.8660254,(u+v)*.5*AtlasBearing.g).matrixTransform(world.getScreenCTM())
          return [q.x,q.y]
        }""", [x, y])

    def result(lat, lon, heading=None):
        request, = p.evaluate('requests.splice(0)')
        href, target, flags = request
        assert target == '_blank' and {'noopener', 'noreferrer'} <= set(flags.split(','))
        link = urlsplit(href)
        assert (link.scheme, link.netloc, link.path) == ('https', 'www.google.com', '/maps/@')
        params = parse_qs(link.query)
        assert set(params) == {'api', 'map_action', 'viewpoint', 'heading'}
        assert params['api'] == ['1'] and params['map_action'] == ['pano']
        a, b = map(float, params['viewpoint'][0].split(','))
        assert hypot((a-lat)*110990, (b-lon)*88400) < 1, (a, b, lat, lon)
        if heading is not None:
            assert abs((int(params['heading'][0])-heading+180) % 360-180) <= 1
        expect(button).to_have_attribute('aria-pressed', 'false')

    # Haebangchon has its own source scale. Use a known survey camera
    # position to test the non-centred crop with the editor's road geometry.
    click('#blank')
    click('#quickMap')
    expect(p.locator('#mapSize')).to_have_text('145 × 130 m')
    click('#mapSurvey')
    report = json.loads(download(p, '#mapReport'))
    market = next(q for q in report['locations'] if q['label'] == '시장')
    click('#mapApply')
    if touch:
        # On a phone the buttons of a map wait in a menu.
        click('#mapMenuButton')
    expect(button).to_be_visible()
    click('#mapStreetView')
    assert not p.evaluate('requests.length')
    point = at((market['x']-232.5)*1000, (market['y']-165)*1000)
    if touch:
        p.touchscreen.tap(*point)
    else:
        p.mouse.move(*point)
        expect(p.locator('#streetViewGuide')).to_have_count(1)
        assert not p.evaluate('requests.length')
        p.mouse.click(*point)
    result(market['lat'], market['lon'])
    if not touch:
        # A diagonal road's true heading must survive the orbit and the
        # inverse alignment of a scene assembled from orthogonal tiles.
        line = dict(type='FeatureCollection', bbox=[126.9995, 37.49955, 127.0005, 37.50045],
                    features=[dict(type='Feature', properties=dict(highway='residential'),
                                   geometry=dict(type='LineString',
                                                 coordinates=[[126.9996, 37.50012], [127.0004, 37.49988]]))])
        for mode in ('#mapOriginal', '#mapBlocks'):
            upload(p, '#sceneFile', 'diagonal.geojson', json.dumps(line).encode())
            click(mode)
            click('#mapApply')
            click('#chooseView')
            click('#paletteDirections [data-angle="135"]')
            click('#increase')
            click('#mapStreetView')
            p.mouse.click(*at(0, 0))
            result(37.5, 127, 111)
            if mode == '#mapOriginal':
                # A secondary drag changes both pitch and yaw, without
                # opening Street View or moving the street.
                click('#mapStreetView')
                x, y = at(0, 0)
                p.mouse.move(x, y)
                p.mouse.down(button='right')
                p.mouse.move(x+120, y+55, steps=5)
                p.mouse.up(button='right')
                expect(button).to_have_attribute('aria-pressed', 'false')
                assert p.evaluate('AtlasBearing.tilted')
                assert not p.evaluate('requests.length')
                click('#mapStreetView')
                p.mouse.move(*at(0, 0))
                p.mouse.down()
                p.mouse.move(*at(0, -12000), steps=4)
                assert not p.evaluate('requests.length')
                p.mouse.up()
                result(37.5, 127, 0)
        click('#mapStreetView')
        p.keyboard.press('Escape')
        expect(button).to_have_attribute('aria-pressed', 'false')
        assert not p.evaluate('requests.length')
        scene = save(p)
        assert all(key not in scene for key in ('bbox', 'locations', 'streetFrame'))
        assert 'www.google.com' not in json.dumps(scene)
        click('#blank')
        expect(button).to_be_hidden()
        click('#undo')
        expect(button).to_be_visible()
        click('#redo')
        expect(button).to_be_hidden()
        upload(p, '#sceneFile', 'local.json', json.dumps(scene).encode())
        expect(button).to_be_hidden()
    assert not errors, errors
    p.close()
    print('PASS · Street View, crop, direction, explicit navigation and session isolation', size['width'])


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for mobile in (False, True):
            run(chrome, (ROOT/'index.html').as_uri(), mobile)
        chrome.close()
