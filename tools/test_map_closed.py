"""Making a scene from a map is closed: 열기 turns every kind of map file away and
leaves the work alone. Scenes made from a map earlier still open."""
import json

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapediting import fixture
from test_mapimport import ROOT, upload

OSM = b'''<?xml version="1.0"?><osm version="0.6"><bounds minlat="37.4995" minlon="126.9995" maxlat="37.5005" maxlon="127.0005"/>
<node id="1" lat="37.4998" lon="126.9998"/><node id="2" lat="37.5002" lon="127.0002"/>
<way id="3"><nd ref="1"/><nd ref="2"/><tag k="highway" v="residential"/></way></osm>'''
OVERPASS = json.dumps(dict(version=.6, elements=[dict(type='way', id=3, tags=dict(highway='residential'),
    geometry=[dict(lat=37.4998, lon=126.9998), dict(lat=37.5002, lon=127.0002)])])).encode()
FILES = {'town.osm': OSM, 'town.xml': OSM, 'town.geojson': fixture(), 'town.json': fixture(), 'overpass.json': OVERPASS}
SAID = '지도 파일은 지금 열 수 없어요.'


def opened(browser, address, width=1440):
    page = browser.new_page(viewport=dict(width=width, height=900))
    page.set_default_timeout(8000)
    page.errors, page.asked = [], []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.on('request', lambda r: page.asked.append(r.url) if '/api/map' in r.url else None)
    page.goto((ROOT / 'index.html').as_uri() + address)
    return page


def closed(browser, width):
    page = opened(browser, '', width)
    assert not any(kind in page.get_attribute('#sceneFile', 'accept') for kind in ('osm', 'xml', 'geo'))
    upload(page, '#sceneFile', 'widths.json', (ROOT / 'scenes/widths.json').read_bytes())
    expect(page.locator('#hint')).to_contain_text('작업본을 열었어요')
    before = save(page)['objects']
    page.keyboard.press('Escape')
    assert before
    undo = page.is_enabled('#undo')
    for name, content in FILES.items():
        upload(page, '#sceneFile', name, content)
        expect(page.locator('#fileNotice')).to_contain_text(SAID)
        assert page.is_hidden('#mapDialog') and page.locator('dialog[open]').count() == 0, name
        assert page.is_enabled('#undo') == undo, name
    assert save(page)['objects'] == before
    page.keyboard.press('Escape')
    # A good file afterwards opens and takes the notice away.
    upload(page, '#sceneFile', 'widths.json', (ROOT / 'scenes/widths.json').read_bytes())
    expect(page.locator('#fileNotice')).to_be_hidden()
    assert not page.asked and not page.errors, (page.asked, page.errors)
    page.close()


def earlier(browser):
    # With ?map in the address the way is open, for the tests of the map.
    page = opened(browser, '?map')
    assert '.osm' in page.get_attribute('#sceneFile', 'accept')
    upload(page, '#sceneFile', 'junction.geojson', fixture())
    expect(page.locator('#mapName')).to_have_text('junction.geojson')
    page.click('#mapApply')
    scene = save(page)
    assert any(o['options'].get('mapPreset') for o in scene['objects'])
    page.close()
    # What it made is an ordinary scene file and opens without ?map.
    page = opened(browser, '')
    upload(page, '#sceneFile', 'earlier.json', json.dumps(scene).encode())
    expect(page.locator('#hint')).to_contain_text('작업본을 열었어요')
    assert page.is_hidden('#fileNotice')
    assert page.locator('#draw [data-id^="mapshape/"]').count()
    assert save(page)['objects'] == scene['objects']
    assert not page.errors, page.errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        try:
            for width in (1440, 390):
                closed(b, width)
            earlier(b)
        finally:
            b.close()
    print('PASS ·', len(FILES), 'kinds of map file turned away in two widths, the work unchanged, earlier map scenes open')
