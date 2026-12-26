"""Run after tools/portable.py and tools/build-web.mjs. Never contact a map provider."""
from functools import partial
import json
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from test_web import WebServer, StaticFiles, DIST

ROOT = DIST.parent
LINE = [[126.984, 37.544], [126.985, 37.544]]
XML = b"""<osm version="0.6"><node id="1" lat="37.544" lon="126.984"/>
<node id="2" lat="37.544" lon="126.985"/>
<way id="4"><nd ref="1"/><nd ref="2"/><tag k="highway" v="service"/></way></osm>"""


def download(page, button):
    with page.expect_download() as event:
        page.click(button)
    return event.value.path().read_bytes()


def upload(page, field, name, content):
    page.set_input_files(field, dict(name=name, mimeType="application/octet-stream", buffer=content))


def check(browser, url, live=False):
    page = browser.new_page(viewport=dict(width=1330, height=860))
    page.set_default_timeout(15000)
    errors, requests = [], []

    def network(route):
        req = route.request
        if urlsplit(req.url).scheme not in ('http', 'https') or req.url.startswith('http://127.0.0.1:'):
            route.continue_()
            return
        requests.append(req.url)
        if not live or not req.url.startswith('https://overpass.private.coffee/api/interpreter?'):
            route.abort()
            return
        line = [dict(lon=x, lat=y) for x, y in LINE]
        route.fulfill(json=dict(elements=[dict(type='way', id=99, tags=dict(highway='residential'),
                                              geometry=line)]), headers={'Access-Control-Allow-Origin': '*'})

    page.route('**/*', network)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    page.click('#blank')
    page.click('#quickMap')
    expect(page.locator('#mapSize')).to_have_text('145 × 130 m')
    page.click('#mapBlocks')
    page.click('#mapSurvey')
    expect(page.locator('#mapGaps')).to_contain_text('시장')
    report = json.loads(download(page, '#mapReport'))
    assert report['coverage'] == 'unverified' and 1 <= len(report['locations']) <= 12
    assert report['format'] == 'atlas-map-review/1'
    assert report['locations'][0]['url'] == page.locator('#mapLinks a').first.get_attribute('href')
    assert urlsplit(report['locations'][0]['url']).hostname == 'www.google.com'
    page.click('#mapPlan')
    page.click('#mapApply')
    expect(page.locator('#mapCredit')).to_be_visible()
    expect(page.locator('#saveStatus')).to_have_attribute('data-state', 'saved')
    page.click('#save')
    scene = json.loads(download(page, '#jsonOut'))
    stats = report['stats']
    assert stats['roads'] and stats['buildings'] and stats['skipped']
    assert len(scene['objects']) == stats['roads'] + stats['buildings']
    assert all(o['rotation'] in (0, 90, 180, 270) for o in scene['objects'])
    assert any(o['code'] == 'building.commercial' for o in scene['objects'])
    assert 'OpenStreetMap' in scene['attribution'] and 'locations' not in scene and 'bbox' not in scene
    page.click('#undo')
    expect(page.locator('#startHere')).to_be_visible()
    expect(page.locator('#mapCredit')).to_be_hidden()
    page.click('#redo')
    page.reload()
    expect(page.locator('#mapCredit')).to_be_visible()
    page.wait_for_function("!document.querySelector('[data-art-pending]')")
    page.click('#save')
    assert b'openstreetmap.org/copyright' in download(page, '#svgOut')
    page.click('#more')
    page.click('#openMap')
    expect(page.locator('#mapOriginal')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#mapAlign')).to_be_hidden()
    page.click('#mapBlocks')
    box = page.locator('#mapCanvas').bounding_box()
    # Drag a new area in reverse order. Keyboard and zoom must retain that crop.
    def move(x, y):
        page.mouse.move(box['x'] + x*box['width'], box['y'] + y*box['height'], steps=4)
    move(.67, .68)
    page.mouse.down()
    move(.38, .36)
    page.mouse.up()
    size = page.inner_text('#mapSize')
    assert size != '145 × 130 m'
    page.click('#mapFocus')
    assert page.inner_text('#mapSize') == size
    page.locator('#mapCanvas').press('Shift+ArrowRight')
    assert int(page.inner_text('#mapSize').split()[0]) == int(size.split()[0])+5
    page.click('#mapAll')
    expect(page.locator('#mapSize')).to_have_text('415 × 400 m')
    page.click('#mapAlign')
    page.locator('#mapWidth').press('ArrowRight')
    page.click('#mapSurvey')
    whole = json.loads(download(page, '#mapReport'))
    assert whole['options'] == dict(width=4.5, align=False) and whole['rotationDegrees'] == 0
    assert any(g['label'] == '야외 계단' and g['count'] == 4 for g in whole['gaps'])
    upload(page, '#mapFile', 'bad.osm', b'<!DOCTYPE osm><osm/>')
    expect(page.locator('#mapError')).to_be_visible()
    expect(page.locator('#mapSize')).to_have_text('415 × 400 m')
    upload(page, '#mapFile', 'line.osm', XML)
    expect(page.locator('#mapName')).to_have_text('line.osm')
    expect(page.locator('#mapCount')).to_contain_text('차도 2구간')
    if url.startswith(('http://', 'https://')):
        expect(page.locator('#mapFind')).to_be_visible()
        expect(page.locator('#mapOther')).to_be_hidden()
    else:
        expect(page.locator('#mapFind')).to_be_hidden()
        page.click('#mapOther')
    assert not requests
    if live:
        page.fill('#mapCenter', 'https://unrelated.invalid/#map=15/37.544/126.985')
        page.click('#mapFetch')
        expect(page.locator('#mapError')).to_be_visible()
        assert not requests
        page.fill('#mapCenter', 'https://www.openstreetmap.org/#map=15/37.544/126.985')
        page.click('#mapFetch')
        expect(page.locator('#mapName')).to_contain_text('450 m')
        assert len(requests) == 1
        query = parse_qs(urlsplit(requests[0]).query)['data'][0]
        assert '[bbox:' in query and 'out geom' in query and 'line.osm' not in query
    else:
        expect(page.locator('#mapOnline')).to_be_hidden()
    page.keyboard.press('Escape')
    geo = dict(type='FeatureCollection', features=[
        dict(type='Feature', geometry=dict(type='LineString', coordinates=LINE), properties={})])
    tiles = dict(geo, openFreeMap=True)
    upload(page, '#sceneFile', 'tiles.geojson', json.dumps(tiles).encode())
    expect(page.locator('#mapName')).to_have_text('tiles.geojson')
    links = ['https://openfreemap.org/', 'https://www.openmaptiles.org/', 'https://www.openstreetmap.org/copyright']
    assert page.locator('#mapSourceCredit a').evaluate_all('links=>links.map(a=>a.href)') == links
    page.click('#mapSurvey')
    survey = json.loads(download(page, '#mapReport'))
    assert survey['openFreeMap'] and all(link in survey['source'] for link in links)
    page.click('#mapPlan')
    page.click('#mapApply')
    page.click('#save')
    saved = json.loads(download(page, '#jsonOut'))
    assert saved['openFreeMap'] and saved['attribution'] == survey['source']
    page.reload()
    expect(page.locator('#mapCredit a')).to_have_count(3)
    page.click('#save')
    svg = download(page, '#svgOut')
    assert all(link.encode() in svg for link in links)
    page.click('#save')
    assert download(page, '#pngOut').startswith(b'\x89PNG')
    upload(page, '#sceneFile', 'test.geojson', json.dumps(geo).encode())
    expect(page.locator('#mapName')).to_have_text('test.geojson')
    expect(page.locator('#mapSourceCredit')).to_be_hidden()
    page.click('#mapApply')
    expect(page.locator('#mapCredit')).to_be_hidden()
    assert not errors, errors
    page.close()
    print('PASS ·', url.split('/')[-1] or 'web', '· map crop, survey, local imports, attribution, undo and reload')


def mobile(browser):
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, offline=True)
    page.goto((ROOT / 'Open-Urban-Atlas.html').as_uri() + '?map')
    page.tap('#more')
    page.tap('#openMap')
    page.tap('#mapSurvey')
    old = json.loads(download(page, '#mapReport'))
    page.locator('#mapCanvas').tap(position=dict(x=110, y=190))
    new = json.loads(download(page, '#mapReport'))
    assert old['bbox'] != new['bbox']
    assert page.locator('#mapDialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    page.tap('#mapApply')
    expect(page.locator('#mapCredit')).to_be_visible()
    # The source stays in view, the buttons of the map wait in a menu.
    expect(page.locator('#mapRoadView')).to_be_hidden()
    page.tap('#mapMenuButton')
    page.tap('#mapRoadView')
    expect(page.locator('#mapRoadView')).to_be_hidden()
    buildings = page.locator('.mapUnit[data-kind=building]')
    expect(buildings.first).to_have_css('pointer-events', 'none')
    page.tap('#mapMenuButton')
    expect(page.locator('#mapRoadView')).to_have_text('전체 다시 보기')
    page.tap('#mapRoadView')
    expect(buildings.first).to_have_css('opacity', '1')
    print('PASS · mobile tap and offline map review')
    page.close()


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(DIST))) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as pw:
                chrome = pw.chromium.launch(channel='chrome')
                check(chrome, (ROOT / 'index.html').as_uri() + '?map', live=True)
                check(chrome, (ROOT / 'Open-Urban-Atlas.html').as_uri() + '?map')
                check(chrome, f'http://127.0.0.1:{server.server_port}/?map')
                mobile(chrome)
                chrome.close()
        finally:
            server.shutdown()
            worker.join()
