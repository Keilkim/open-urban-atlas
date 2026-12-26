"""Exercise the source editor with synthetic local data. Run python3 tools/test_parkpanel.py."""
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def survey():
    # Work in approximate metres from the centre of a 100 m square. The house
    # is over 40 m from the old park, near the proposed park across the path.
    def point(x, y):
        return [127 + x / 89000, 37 - y / 111000]

    def polygon(l, t, r, b, **tags):
        ring = [point(l, t), point(r, t), point(r, b), point(l, b), point(l, t)]
        return dict(type='Feature', properties=tags, geometry=dict(type='Polygon', coordinates=[ring]))

    return dict(type='FeatureCollection', bbox=point(-50, 50) + point(50, -50), features=[
        polygon(-45, -35, -22, -8, 공원명='다온공원', 공원구분='소공원'),
        polygon(-45, 10, -26, 28, landuse='forest'),
        polygon(28, -15, 36, -6, building='house'),
        dict(type='Feature', properties=dict(highway='footway', width=2.2, surface='wood'),
             geometry=dict(type='LineString', coordinates=[point(-22, -20), point(35, -20)])),
    ])


def upload(page, field, name, data):
    page.set_input_files(field, dict(name=name, mimeType='application/json',
                                     buffer=json.dumps(data, ensure_ascii=False).encode()))


def check(browser, mobile=False):
    label = 'mobile touch' if mobile else 'desktop'
    viewport = dict(width=390, height=844) if mobile else dict(width=1350, height=920)
    page = browser.new_page(viewport=viewport, offline=True, has_touch=mobile, is_mobile=mobile)
    page.set_default_timeout(9000)
    errors, network = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda r: network.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    click = page.tap if mobile else page.click
    locate = page.locator

    def download(selector):
        with page.expect_download() as event:
            click(selector)
        return json.loads(event.value.path().read_bytes())

    def save():
        click('#save')
        return download('#jsonOut')

    def set_field(selector, value):
        page.fill(selector, str(value))
        page.press(selector, 'Tab')

    def draw(kind, points):
        page.select_option('#parkBrush', kind)
        click('#parkStart')
        expect(locate('#parksApply')).to_be_disabled()
        svg = locate('#parkMap')
        svg.scroll_into_view_if_needed()
        for x, y in points:
            # Use the live SVG transform, including letterboxing and mobile scroll.
            px, py = svg.evaluate("""(map, [x,y]) => {
                const p=new DOMPoint(x*1000,y*1000).matrixTransform(map.getScreenCTM())
                return [p.x,p.y]
            }""", [x, y])
            (page.touchscreen.tap if mobile else page.mouse.click)(px, py)
        if kind != 'entrance':
            click('#parkFinish')
        expect(locate('#parkStatus')).to_have_attribute('data-error', 'false')
        expect(locate('#parksApply')).to_be_enabled()

    page.goto((ROOT / 'index.html').as_uri() + '?map')
    click('#blank')
    click('#quickMap')
    upload(page, '#mapFile', 'neighbourhood.geojson', survey())
    expect(locate('#mapName')).to_have_text('neighbourhood.geojson')
    expect(locate('#mapParks')).to_be_checked()
    expect(locate('#mapPlant')).to_be_checked()
    expect(locate('#mapCount')).to_contain_text('건물 1동')
    click('#mapApply')
    expect(locate('#mapDialog')).to_be_hidden()
    expect(locate('[data-park-area="wood"]')).to_have_count(1)
    expect(locate('[data-park-path="footway"]')).to_have_count(1)
    initial = save()
    auto = [o for o in initial['objects'] if o['code'].startswith('landscape.')]
    assert auto and all(o['position'][0] < 0 < o['position'][1] for o in auto)
    assert initial['parkPlan']['paths'][0]['widthMm'] == 2200

    if mobile:
        click('#mapMenuButton')
    click('#parkShortcut')
    expect(locate('#parksDialog')).to_be_visible()
    assert locate('#parksDialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    expect(locate('#parkType')).to_have_value('소공원')
    expect(locate('#parkName')).to_have_value('다온공원')
    expect(locate('#parkDetail')).to_contain_text('20% 이하')
    expect(locate('#parkDetail')).to_contain_text('제한 없음')
    page.fill('#parkName', ' 다온공원 ')
    click('#parkFacility')
    expect(locate('#parkFacility')).to_be_focused()
    set_field('#parkFacility', 200)
    expect(locate('#parkDetail')).to_contain_text('일반 상한을 초과')
    set_field('#parkFacility', 50)
    expect(locate('#parkDetail')).not_to_contain_text('일반 상한을 초과')
    expect(locate('#parkDetail')).to_contain_text('50 m²')
    set_field('#parkSpacing', 99)
    expect(locate('#parkStatus')).to_have_text('나무 간격은 50 m까지예요.')
    set_field('#parkSpacing', '')
    expect(locate('#parkSpacing')).to_have_value('50')
    set_field('#parkSpacing', 9)
    click('#parkGrow')
    expect(locate('#parkStatus')).to_contain_text('추가한 물체')

    draw('park', [(18, 6), (39, 6), (39, 27), (18, 27)])
    expect(locate('#parkProposed')).to_be_checked()
    set_field('#parkName', '새봄공원')
    page.select_option('#parkType', '어린이공원')
    expect(locate('#parkDetail')).to_contain_text('면적 기준에 미달')
    draw('path', [(23, -24), (23, 6)])
    page.select_option('#parkSurface', 'gravel')
    # A number out of range goes to the nearest one and the line below says so.
    set_field('#parkWidth', 99)
    expect(locate('#parkWidth')).to_have_value('30')
    expect(locate('#parkStatus')).to_have_text('폭은 30 m까지예요.')
    # What is no number brings the old one back.
    set_field('#parkWidth', '')
    expect(locate('#parkWidth')).to_have_value('30')
    set_field('#parkWidth', 2.4)
    draw('entrance', [(23, 6)])
    expect(locate('#parkStatus')).to_contain_text('출입구 1개')
    click('#parkUndo')
    expect(locate('#parkStatus')).to_contain_text('출입구 0개')
    click('#parkRedo')
    expect(locate('#parkStatus')).to_contain_text('출입구 1개')

    click('[data-park-tab="access"]')
    set_field('#parkLimit', 1)
    expect(locate('#parkLimit')).to_have_value('10')
    expect(locate('#parkStatus')).to_have_text('분석 거리는 10 m부터예요.')
    set_field('#parkLimit', '')
    set_field('#parkLimit', 20)
    expect(locate('#parkStatus')).not_to_contain_text('부터예요')
    set_field('#parkLimit', 40)
    click('#parkRun')
    expect(locate('#parkResult')).to_contain_text('0동 → 1동')
    click('#parkMap [data-route="0"]')
    expect(locate('#parkResult')).to_contain_text('선택 건물')
    report = download('#parkReport')
    assert report['format'] == 'atlas-park-analysis/1'
    assert (report['total'], report['existing'], report['covered'], report['gained']) == (1, 0, 1, 1)
    house = report['buildings'][0]
    assert house['beforeM'] > 40 >= house['distanceM'] > 0 and len(house['route']) > 1
    assert house['parkId'] == next(p['id'] for p in report['parks'] if p.get('proposed'))
    assert report['entrances'] == 2 and report['estimated'] == 1

    click('#parksApply')
    expect(locate('#parksDialog')).to_be_hidden()
    expect(locate('[data-park-area="park"]')).to_have_count(2)
    expect(locate('[data-park-entry]')).to_have_count(1)
    result = save()
    plan = result['parkPlan']
    assert plan['areas'][0]['facilityMm2'] == 50_000_000
    assert plan['areas'][-1]['name'] == '새봄공원' and plan['areas'][-1]['proposed']
    assert plan['paths'][1]['surface'] == 'gravel' and plan['paths'][1]['widthMm'] == 2400
    assert len(plan['entrances']) == 1
    assert len(result['objects']) > len(initial['objects'])
    assert 'lonLat' not in plan and 'bbox' not in plan
    assert not any('tags' in item for item in plan['areas'] + plan['paths'])

    # The panel is one editor transaction. Clearing the scene also clears all
    # layers, and undo or loading saved JSON must bring the edited plan back.
    click('#undo')
    expect(locate('[data-park-area="park"]')).to_have_count(1)
    expect(locate('[data-park-entry]')).to_have_count(0)
    click('#redo')
    expect(locate('[data-park-area="park"]')).to_have_count(2)
    click('#blank')
    expect(locate('#startHere')).to_be_visible()
    expect(locate('[data-park-plan]')).to_have_count(0)
    click('#undo')
    expect(locate('[data-park-entry]')).to_have_count(1)
    restored = save()
    assert restored['parkPlan'] == plan and restored['objects'] == result['objects']
    click('#blank')
    upload(page, '#sceneFile', 'saved.json', result)
    expect(locate('[data-park-area="park"]')).to_have_count(2)
    if mobile:
        click('#mapMenuButton')
    click('#parkShortcut')
    expect(locate('#parkFacility')).to_have_value('50')
    click('#parksDialog footer [data-close]')
    assert not network and not errors, (network, errors)
    page.close()
    print('PASS ·', label, '· park import, painting, proposed routes, planting, JSON and undo')


if __name__ == '__main__':
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(channel='chrome')
        try:
            check(chrome)
            check(chrome, mobile=True)
        finally:
            chrome.close()
