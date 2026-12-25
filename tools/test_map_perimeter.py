"""Check closed-block walk placement and per-side editing on a tilted street grid."""
import json

from playwright.sync_api import expect, sync_playwright

from test_map_controls import number, save
from test_map_sites import block, tilt, world
from test_mapimport import ROOT, download, upload


PAVING = '#tiles [data-brush="sidewalk.paving"]'
WALKS = '#draw [data-map-walk]'


def paving(p):
    block(p)
    original = save(p)['objects']
    p.click(PAVING)
    expect(p.locator('#paveBlock')).to_have_attribute('aria-pressed', 'true')
    expect(p.locator('#paveArea')).to_have_text('한 변')
    center = world(p, 0, 0)
    p.mouse.move(*center)
    expect(p.locator('#snapGuide [data-walk-guide]')).to_have_count(4)
    p.mouse.click(*center)
    expect(p.locator(WALKS)).to_have_count(4)
    rows = save(p)['objects']
    assert len(rows) == 4
    assert all(set(row['options']['walks']) == {'right'} for row in rows)
    p.click('#undo')
    expect(p.locator(WALKS)).to_have_count(0)
    assert save(p)['objects'] == original

    # Pick just the inside of the first road, 5 m from its centreline. The
    # brush is still in the hand after an undo.
    p.click('#paveArea')
    expect(p.locator('#paveBlock')).to_have_attribute('aria-pressed', 'false')
    edge = world(p, *tilt(0, -17000))
    p.mouse.move(*edge)
    expect(p.locator('#snapGuide [data-walk-guide]')).to_have_count(1)
    p.mouse.click(*edge)
    expect(p.locator(WALKS)).to_have_count(1)
    one = save(p)['objects']
    assert set(one[0]['options']['walks']) == {'right'}
    assert one[1:] == original[1:]
    # Filling the three missing sides must leave this custom width intact.
    p.click('#finishPick')
    number(p, '#mapWalkWidth', 4.2)
    special = save(p)['objects']
    p.click('#pointer')
    p.click(PAVING)
    p.mouse.click(*world(p, 0, 0))
    expect(p.locator(WALKS)).to_have_count(4)
    assert save(p)['objects'][0] == special[0]
    p.click('#undo')
    assert save(p)['objects'] == special
    p.click('#undo')
    assert save(p)['objects'] == one
    p.click('#undo')
    expect(p.locator(WALKS)).to_have_count(0)

    # Turning snap off in the same tool restores ordinary rectangular paving.
    expect(p.locator('#paveBlock')).to_have_attribute('aria-pressed', 'true')
    p.click('#snap')
    expect(p.locator('#paveBlock')).to_be_hidden()
    expect(p.locator('#paveArea')).to_have_text('영역')
    expect(p.locator('#paveArea')).to_have_attribute('aria-pressed', 'true')
    p.mouse.click(*world(p, 0, 0))
    p.click('#pointer')
    rows = save(p)['objects']
    assert rows[0]['code'] == 'sidewalk.paving' and 'mapPreset' not in rows[0]['options']
    assert rows[1:] == original
    p.click('#snap')


def surfaces(p):
    block(p)
    p.click('#tiles [data-brush="site"]')
    p.mouse.click(*world(p, 0, 0))
    p.click('#finishPick')
    p.select_option('#mapSiteSurface', 'grass')
    expect(p.locator('#draw [data-map-site][data-map-surface="grass"]')).to_have_count(1)
    p.select_option('#mapBankSurface', 'earth')
    p.click('#mapBanks')
    expect(p.locator(WALKS + '[data-map-surface="earth"]')).to_have_count(4)
    expect(p.locator('#mapSiteBank option')).to_have_count(4)
    preview = p.locator('#mapBankSketch path').last
    first_edge = preview.get_attribute('d')
    p.select_option('#mapSiteBank', index=2)
    expect(preview).not_to_have_attribute('d', first_edge)
    p.click('#mapEditBank')
    expect(p.locator('#mapWalkSurface')).to_have_value('earth')
    p.select_option('#mapWalkSurface', 'gravel')
    number(p, '#mapWalkWidth', 4.2)
    p.select_option('#mapWalkHeight', '200')
    p.click('#mapBackSite')
    expect(p.locator('#mapSiteBank')).to_have_value('2')
    expect(p.locator('#mapSiteBank option:checked')).to_contain_text('4.2')
    p.click('#pointer')
    scene = save(p)
    rows = scene['objects']
    assert rows[-1]['options']['mapPreset']['surface'] == 'grass'
    walks = [row['options']['walks']['right'] for row in rows[:4]]
    special, = [walk for walk in walks if walk['surface'] == 'gravel']
    assert (special['walkWidthMm'], special['walkHeightMm']) == (4200, 200)
    assert sum(w['surface'] == 'earth' and w['walkWidthMm'] == 3000 for w in walks) == 3

    p.click('#blank')
    upload(p, '#sceneFile', 'perimeter.json', json.dumps(scene).encode())
    expect(p.locator(WALKS + '[data-map-surface="earth"]')).to_have_count(3)
    expect(p.locator(WALKS + '[data-map-surface="gravel"]')).to_have_count(1)
    assert save(p)['objects'] == rows
    p.click('#save')
    svg = download(p, '#svgOut')
    assert svg.count(b'data-map-surface="earth"') == 3
    assert svg.count(b'data-map-surface="gravel"') == svg.count(b'data-map-surface="grass"') == 1
    assert b'NaN' not in svg

    # Repainting all four surfaces preserves the width and height of each edge.
    p.mouse.click(*world(p, 0, 0), button='right')
    expect(p.locator('#mapBankSurface')).to_have_value('mixed')
    expect(p.locator('#mapSiteBank option').nth(2)).to_contain_text('4.2')
    p.select_option('#mapBankSurface', 'grass')
    p.click('#mapBanks')
    expect(p.locator(WALKS + '[data-map-surface="grass"]')).to_have_count(4)
    changed = save(p)['objects']
    assert changed[-1] == rows[-1]
    assert [row['options']['walks']['right'] for row in changed[:4]] == [
        {**walk, 'surface': 'grass'} for walk in walks]
    p.click('#undo')
    assert save(p)['objects'] == rows


def single_way(p):
    # Many surveys store all sides in a single way. Keep the underlying lot
    # selected when the four road sections get independent asset IDs.
    points = [tilt(x, y) for x, y in [(-27000, -22000), (27000, -22000),
                                    (27000, 22000), (-27000, 22000)]]
    doc = p.evaluate('()=>({...ATLAS.scene, sceneId:"SC-LOCAL", objects:[]})')
    doc['mapShapes'] = [dict(kind='road', points=points + points[:1], widthMm=7200)]
    upload(p, '#sceneFile', 'loop.json', json.dumps(doc).encode())
    expect(p.locator('#draw .mapUnit')).to_have_count(1)
    p.click('#tiles [data-brush="site"]')
    p.mouse.click(*world(p, 0, 0))
    p.click('#finishPick')
    expect(p.locator('#mapSiteBank option')).to_have_count(4)
    original = save(p)['objects']
    assert len(original) == 2
    p.click('#mapBanks')
    expect(p.locator(WALKS)).to_have_count(4)
    expect(p.locator('#mapSiteBank option')).to_have_count(4)
    p.select_option('#mapSiteBank', index=1)
    p.click('#mapEditBank')
    number(p, '#mapWalkWidth', 3.6)
    rows = save(p)['objects']
    widths = [r['options']['walks']['right']['walkWidthMm'] for r in rows if 'walks' in r['options']]
    assert sorted(widths) == [3000, 3000, 3000, 3600]
    p.click('#undo')
    p.click('#undo')
    assert save(p)['objects'] == original


def check(browser):
    p = browser.new_page(viewport=dict(width=1440, height=960), offline=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    try:
        p.goto((ROOT / 'index.html').as_uri())
        paving(p)
        surfaces(p)
        single_way(p)
        assert not errors, errors
        print('PASS · tilted perimeter, single edge, undo, free paving, surfaces, single closed way, JSON and SVG')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            check(chrome)
        finally:
            chrome.close()
