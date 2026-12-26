"""Exercise free-angle map editing in Chrome using the local index.html."""
import json
from math import cos, radians, sin

from playwright.sync_api import expect, sync_playwright

from test_mapimport import ROOT, download, upload


def fixture():
    # A diagonal through road, a branch sharing its middle point and one
    # irregular shop. The junction is exactly at the centre of the crop.
    junction = [127, 37.5]
    ring = [[127.000120, 37.500260], [127.000310, 37.500200],
            [127.000285, 37.500100], [127.000160, 37.500115],
            [127.000095, 37.500150]]

    def feature(kind, coords, **tags):
        return dict(type='Feature', properties=tags, geometry=dict(type=kind, coordinates=coords))

    return json.dumps(dict(type='FeatureCollection', bbox=[126.9995, 37.49955, 127.0005, 37.50045],
                           features=[
        feature('LineString', [[126.999610, 37.500120], junction, [127.000390, 37.499880]],
                highway='residential', width='5.2'),
        feature('LineString', [junction, [126.999910, 37.499745]], highway='service', width='3.5'),
        feature('Polygon', [ring + [ring[0]]], building='retail', **{'building:levels': 2})
    ])).encode()


def shapes(page):
    page.click('#save')
    scene = json.loads(download(page, '#jsonOut'))
    assert 'mapShapes' not in scene
    assert all(o['options']['mapPreset'] for o in scene['objects'])
    return page.evaluate('s=>AtlasScene.decode(s).mapShapes',scene)


def select_road(page):
    # A diagonal path's bounding-box centre would select the crossing road.
    x, y = page.locator('[data-id="mapshape/0"] [data-ground="asphalt"]').evaluate("""path => {
        const p = path.getPointAtLength(path.getTotalLength()/4).matrixTransform(path.getScreenCTM())
        return [p.x,p.y]
    }""")
    page.mouse.click(x, y)
    # Undo keeps the street selected and its properties open.
    if page.is_hidden('#mapRoadLabel'):
        page.click('#toggleProperties')
    expect(page.locator('#mapRoadLabel')).to_be_visible()


def drag_vertex(page, vertex, dx, dy):
    page.click('#mapPoints')
    handle = page.locator(f'[data-map-vertex="{vertex}"]')
    box = handle.bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=8)
    page.mouse.up()


def run(browser):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, offline=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'index.html').as_uri() + '?map')
    page.click('#blank')
    page.click('#quickMap')
    upload(page, '#mapFile', 'junction.geojson', fixture())
    expect(page.locator('#mapName')).to_have_text('junction.geojson')
    expect(page.locator('#mapOriginal')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#mapCount')).to_have_text('차도 2구간 · 건물 1동')
    page.click('#mapApply')
    expect(page.locator('#draw .mapUnit')).to_have_count(3)
    expect(page.locator('#draw [data-map-return]')).to_have_count(2)
    expect(page.locator('#draw [data-map-mark]')).to_have_count(0)
    if not page.evaluate('!!window.AtlasTraceChecks'):
        page.add_script_tag(path=str(ROOT / 'app' / 'tracechecks.js'))
    assert not page.evaluate('AtlasTraceChecks.inspect(3).some(issue=>issue.code==="scene-mismatch")')
    original = shapes(page)
    road, branch, building = original
    assert road['points'][1] == branch['points'][0] == [0, 0]
    east, south = road['points'][-1]
    assert 34000 < east < 35000 and 13000 < south < 14000
    assert len(road['points']) == 3 and len(branch['points']) == 2
    assert len(building['points']) == 5 and building['style'] == 'retail'

    select_road(page)
    expect(page.locator('#mapMeasure')).to_have_text('폭 5.2 m')
    expect(page.locator('#mapRoadLabel')).to_contain_text('골목')
    page.select_option('#mapRoadClass', 'collector')
    assert shapes(page)[0] == dict(road, roadClass='collector')
    page.click('#undo')
    assert shapes(page) == original
    select_road(page)
    drag_vertex(page, 1, 28, 16)
    moved = shapes(page)
    assert moved[0]['points'][1] == moved[1]['points'][0] != [0, 0]
    assert moved[0]['points'][::2] == road['points'][::2]
    assert moved[1]['points'][-1] == branch['points'][-1] and moved[2] == building
    page.click('#undo')
    assert shapes(page) == original
    page.click('#redo')
    assert shapes(page) == moved

    select_road(page)
    page.click('#mapMore')
    expect(page.locator('#mapMeasure')).to_have_text('폭 5.4 m')
    # Point editing stays on through undo and redo as well.
    if page.get_attribute('#mapPoints', 'aria-pressed') != 'true':
        page.click('#mapPoints')
    page.click('[data-map-edge="0"]')
    assert len(shapes(page)[0]['points']) == 4
    page.click('#mapRemovePoint')
    assert shapes(page)[0] == dict(moved[0], widthMm=5400)
    page.click('#pointer')

    page.click('.mapUnit[data-kind="building"]')
    expect(page.locator('#mapMeasure')).to_have_text('2층')
    page.click('#toggleProperties')
    page.select_option('#mapStyle', 'office')
    page.click('#mapMore')
    page.click('#mapTurnRight')
    rotated = shapes(page)[2]
    assert rotated['style'] == 'office' and rotated['floors'] == 3
    x, y = page.evaluate('b=>{const {x,y}=AtlasMapEdits.frame(b);return [x,y]}',building)
    angle = radians(5)
    for (u, v), (a, b) in zip(building['points'], rotated['points']):
        assert abs(x + cos(angle)*(u-x) - sin(angle)*(v-y) - a) <= .51
        assert abs(y + sin(angle)*(u-x) + cos(angle)*(v-y) - b) <= .51
    drag_vertex(page, 0, -14, 8)
    edited = shapes(page)
    assert edited[2]['points'][0] != rotated['points'][0]
    assert edited[2]['points'][1:] == rotated['points'][1:]
    assert edited[:2] == [dict(moved[0], widthMm=5400), moved[1]]
    page.keyboard.press('Delete')
    assert shapes(page) == edited[:2]
    page.click('#undo')
    expect(page.locator('#saveStatus')).to_have_attribute('data-state', 'saved')
    page.reload()
    expect(page.locator('#draw .mapUnit')).to_have_count(3)
    assert shapes(page) == edited
    # The four camera directions must never quantise a free-angle footprint.
    for view in [135, 225, 315]:
        page.click('#chooseView')
        page.click(f'#paletteDirections [data-angle="{view}"]')
        expect(page.locator('#degrees')).to_have_text(f'{view}°')
        expect(page.locator('.mapUnit [data-part="roof"]').first).to_be_visible()
    page.click('#save')
    saved = download(page, '#jsonOut')
    exported = json.loads(saved)
    assert [o['code'] for o in exported['objects']] == ['road.straight','road.straight','building.office']
    assert page.evaluate('s=>AtlasScene.decode(s).mapShapes',exported) == edited
    page.click('#blank')
    expect(page.locator('#draw .mapUnit')).to_have_count(0)
    upload(page, '#sceneFile', 'edited.json', saved)
    expect(page.locator('#draw .mapUnit')).to_have_count(3)
    assert shapes(page) == edited
    # A hand-placed catalogue item remains independently editable.
    page.evaluate("pickAsset('people.walking')")
    box = page.locator('#canvas').bounding_box()
    page.mouse.click(box['x'] + .4 * box['width'], box['y'] + .55 * box['height'])
    page.click('#pointer')
    page.click('#save')
    mixed = json.loads(download(page, '#jsonOut'))
    assert mixed['ink']['mode'] == 'diagram' and 'environment' not in mixed
    assert mixed['style'] == page.evaluate("AtlasInks.preset('diagram').style")
    assert mixed['objects'][0]['code'] == 'people.walking'
    assert 'mapPreset' not in mixed['objects'][0]['options']
    assert mixed['objects'][1:] == exported['objects']
    page.click('#undo')
    assert shapes(page) == edited
    page.close()
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'index.html').as_uri() + '?map'+'#map')
    expect(page.locator('#mapDialog')).to_be_visible()
    page.click('#mapApply')
    expect(page.locator('#mapOverlap')).to_contain_text('2동')
    page.click('#mapOverlap')
    page.click('#toggleProperties')
    expect(page.locator('#mapStyle')).to_be_visible()
    page.keyboard.press('Delete')
    expect(page.locator('#mapOverlap')).to_contain_text('1동')
    page.click('#undo')
    expect(page.locator('#mapOverlap')).to_contain_text('2동')
    page.click('[data-sky="night"]')
    page.click('#mapRoadView')
    page.click('#save')
    svg = download(page, '#svgOut')
    assert b'openstreetmap.org/copyright' in svg and b'mapRoadView' not in svg and b'NaN' not in svg
    assert svg.count(b'class="mapUnit"') == 119
    assert not errors, errors
    page.close()
    print('PASS · free-angle junction, vertex editing, building properties, undo and reload')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            run(chrome)
        finally:
            chrome.close()
