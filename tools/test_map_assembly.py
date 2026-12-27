"""Exercise the primary crossing tile on oblique, unpaved and paved OSM streets."""
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from test_mapimport import ROOT, upload, download
from test_mapediting import fixture
from test_map_controls import save
from test_map_fittings import target


def run(browser, url, screen=None):
    p = browser.new_page(viewport=dict(width=1440, height=960))
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(9000)
    p.goto(url)
    upload(p, '#sceneFile', 'junction.geojson', fixture())
    expect(p.locator('#mapName')).to_have_text('junction.geojson')
    p.click('#mapApply')
    base = save(p)['objects']
    kit = '#tiles [data-code="crossing.assembly"]'
    assembly = '#draw [data-map-crossing][data-code="crossing.assembly"]'
    poles = p.locator(assembly + ' [data-code="traffic_control.signal.pole"]')
    heads = p.locator(assembly + ' [data-code="traffic_control.signal.head"]')
    slopes = p.locator(assembly + ' [data-ground="slope"]')

    # The main shelf tile works at the junction itself, with no native
    # straight-road placement required. Cancel must leave no attachment.
    if not p.locator(kit).count():
        p.click('[data-shelf=road]')
    p.click(kit)
    centre = target(p, .5)
    p.mouse.move(*centre)
    expect(p.locator('#snapGuide path').first).to_be_visible()
    p.mouse.down()
    p.keyboard.press('Escape')
    p.mouse.up()
    expect(p.locator(assembly)).to_have_count(0)
    p.mouse.click(*centre)
    expect(p.locator(assembly)).to_have_count(1)
    expect(p.locator(assembly + ' [data-ground="zebra"]').first).to_be_visible()
    expect(poles).to_have_count(0)
    rows = save(p)['objects']
    assert len(rows) == len(base)
    host, = [o for o in rows if o['options'].get('crossings')]
    attached, = host['options']['crossings']
    assert attached['assembly'] and attached['signals']
    original = .5 if host['instanceId'] == base[0]['instanceId'] else 0
    assert abs(attached['at'] - original) > .025
    p.click('#finishPick')
    p.click('#remove')
    assert save(p)['objects'] == base

    # Reuse the same tile from an imported road's additions shelf. Here
    # the native crossing also has two landings and two signal poles.
    p.click('#pointer')
    p.mouse.click(*target(p, .25))
    p.click('#toggleProperties')
    p.click('#mapWalkLeft')
    p.click('#mapParent')
    p.click('#mapWalkRight')
    p.click('#mapParent')
    p.select_option('#mapRoadLabel', '7200')
    p.click('#addDetail')
    p.click(kit)
    p.mouse.click(*target(p, .25))
    expect(p.locator(assembly)).to_have_count(1)
    expect(slopes).to_have_count(2)
    expect(poles).to_have_count(2)
    expect(heads).to_have_count(2)
    p.click('#finishPick')
    expect(p.locator('#inspector')).to_have_attribute('data-code', 'crossing.assembly')
    expect(p.locator('#mapSignals')).to_be_checked()
    p.uncheck('#mapSignals')
    expect(poles).to_have_count(0)
    expect(heads).to_have_count(0)
    assert save(p)['objects'][0]['options']['crossings'][0]['signals'] is False
    p.check('#mapSignals')
    p.select_option('#mapCrossWidth', '4200')
    p.click('#pointer')
    p.mouse.move(*target(p, .25))
    p.mouse.down()
    p.mouse.move(*target(p, .15), steps=5)
    p.mouse.up()
    moved = save(p)['objects']
    crossing, = moved[0]['options']['crossings']
    assert crossing['widthMm'] == 4200 and crossing['assembly'] and crossing['signals']
    assert abs(crossing['at'] - .15) < .003
    p.click('#mapParent')
    p.select_option('#mapRoadLabel', '9600')
    p.click('#mapTurnRight')
    p.click('#pointer')
    edited = save(p)['objects']
    road = edited[0]['options']
    # The place along the street is counted anew when it turns, to the millimetre.
    kept, = road['crossings']
    assert {**kept, 'at': 0} == {**crossing, 'at': 0} and abs(kept['at'] - crossing['at']) < 1e-5
    assert road['roadWidthMm'] == 9600
    assert road['mapPreset']['angleDeg'] != base[0]['options']['mapPreset']['angleDeg']
    # Two rows of seven bars across 9.6 m.
    expect(p.locator(assembly + ' [data-ground="zebra"]')).to_have_count(14)
    for angle in (135, 225, 315, 45):
        p.click('#chooseView')
        p.click(f'#paletteDirections [data-angle="{angle}"]')
        expect(p.locator('#degrees')).to_have_text(f'{angle}°')
        expect(poles).to_have_count(2)
        expect(heads).to_have_count(2)
        p.wait_for_function("""() => [...document.querySelectorAll('#draw [data-map-crossing] use')].every(
            u => { const node=document.querySelector(u.getAttribute('href'))
                return node && !node.hasAttribute('data-art-pending') && u.getBBox().height>0 })""")
        # The hit area between bars stays at the measured station even
        # after a camera turn. The path has a 3 mm lift above the deck.
        x, y = target(p, crossing['at'])
        box = p.locator(assembly + ' path[fill="transparent"]').first.bounding_box()
        assert abs(box['x'] + box['width']/2 - x) < 1
        assert abs(box['y'] + box['height']/2 - y) < 1
    assert save(p)['objects'] == edited
    p.click('#save')
    svg = download(p, '#svgOut')
    assert b'data-code="crossing.assembly"' in svg and b'traffic_control.signal.pole' in svg
    root = ElementTree.fromstring(svg)
    symbols = {node.get('id') for node in root.iter() if node.get('id')}
    hrefs = {node.get('href')[1:] for node in root.iter() if node.get('href', '').startswith('#')}
    assert hrefs and hrefs <= symbols, hrefs - symbols
    expect(p.locator('#saveStatus')).to_have_attribute('data-state', 'saved')
    p.reload()
    expect(p.locator(assembly)).to_have_count(1)
    assert save(p)['objects'] == edited
    p.mouse.click(*target(p, crossing['at']))
    expect(p.locator('#mapCrossWidth')).to_have_value('4200')
    if screen:
        p.screenshot(path=screen)
    p.keyboard.press('Delete')
    expect(p.locator(assembly)).to_have_count(0)
    expect(p.locator('#draw [data-map-walk]')).to_have_count(2)
    p.click('#undo')
    assert save(p)['objects'] == edited
    assert not errors, errors
    p.close()
    print('PASS · mapped crossing tile, nearest approach, native ramps and signals, drag, four views, SVG, reload and undo')


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        try:
            run(b, (ROOT / 'index.html').as_uri() + '?map')
        finally:
            b.close()
