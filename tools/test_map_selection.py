"""Check the crop after loading a map, without using a network connection."""
import json
from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, upload, download


def run(browser, mobile):
    size = dict(width=390, height=844) if mobile else dict(width=1320, height=860)
    p = browser.new_page(viewport=size, has_touch=mobile, is_mobile=mobile, offline=True)
    p.set_default_timeout(5000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto((ROOT / 'index.html').as_uri()+'?map#map')
    click = p.tap if mobile else p.click
    canvas = p.locator('#mapCanvas')

    def vertex(a, b):
        box = canvas.bounding_box()
        (p.touchscreen.tap if mobile else p.mouse.click)(
            box['x'] + a * box['width'], box['y'] + b * box['height'])

    def region():
        click('#mapSurvey')
        result = json.loads(download(p, '#mapReport')).get('region')
        click('#mapPlan')
        return result

    # A single large park makes the clipped boundary easy to inspect on save.
    ring = [[127, 37], [127.001, 37], [127.001, 37.0008], [127, 37.0008], [127, 37]]
    park = dict(type='Feature', properties=dict(leisure='park'),
                geometry=dict(type='Polygon', coordinates=[ring]))
    upload(p, '#mapFile', 'park.geojson', json.dumps(park).encode())
    expect(p.locator('#mapName')).to_have_text('park.geojson')
    expect(p.locator('#mapRegion-rect')).to_have_attribute('aria-pressed', 'true')
    assert region() is None
    click('#mapRegion-circle')
    expect(p.locator('#mapRegion-circle')).to_have_attribute('aria-pressed', 'true')
    if not mobile:
        box = canvas.bounding_box()
        cx, cy = box['x']+box['width']/2, box['y']+box['height']/2
        p.mouse.move(cx, cy)
        p.mouse.down()
        p.mouse.move(cx+110, cy, steps=4)
        p.mouse.up()
    circle = region()
    assert circle['shape'] == 'circle' and len(circle['points']) == 64
    canvas.press('Shift+ArrowLeft')
    smaller = region()
    assert circle['points'][0][0] > smaller['points'][0][0]
    click('#mapRegion-polygon')
    expect(p.locator('#mapApply')).to_be_disabled()
    assert p.locator('#mapDialog').evaluate('e=>e.scrollWidth<=e.clientWidth')
    # A bow-tie must leave the last valid crop recoverable.
    for point in [(.32, .31), (.67, .7), (.67, .31), (.32, .7)]:
        vertex(*point)
    click('#mapRegionFinish')
    expect(p.locator('#mapInstruction')).to_contain_text('교차')
    expect(p.locator('#mapApply')).to_be_disabled()
    click('#mapRegionCancel')
    assert region() == smaller
    click('#mapRegion-polygon')
    for point in [(.32, .31), (.67, .31), (.65, .7), (.34, .76)]:
        vertex(*point)
    click('#mapRegionUndo')
    vertex(.32, .31)
    first = region()
    assert first['shape'] == 'polygon' and len(first['points']) == 3
    click('#mapRegionRestart')
    canvas.press('Escape')
    expect(p.locator('#mapDialog')).to_be_visible()
    assert region() == first
    click('#mapRegionRestart')
    for point in [(.32, .32), (.68, .32), (.68, .7), (.48, .51), (.32, .68)]:
        vertex(*point)
    click('#mapRegionFinish')
    before = region()
    assert len(before['points']) == 5
    canvas.press('ArrowLeft')
    after = region()
    assert all(b[0] < a[0] for a, b in zip(before['points'], after['points']))
    click('#mapApply')
    area = save(p)['parkPlan']['areas'][0]
    assert area['clipped'] and len(area['points']) == 5
    assert not errors, errors
    p.close()
    print('PASS ·', size, '· local circle, polygon, clipping, crossing rejection, cancellation and save')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            for mobile in (False, True):
                run(chrome, mobile)
        finally:
            chrome.close()
