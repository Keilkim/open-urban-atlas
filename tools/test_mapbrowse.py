"""Browser contract for same-origin search, manual selections and local clipping."""
from functools import partial
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_web import WebServer, StaticFiles, DIST


def sample(bbox):
    w,s,e,n = bbox
    def pos(x,y):
        return dict(lon=w+x*(e-w),lat=n-y*(n-s))

    def way(key, tags, line):
        return dict(id=key, type='way', tags=tags, geometry=[pos(x,y) for x,y in line])

    def node(key, tags, x,y):
        return dict(id=key, type='node', tags=tags, **pos(x,y))

    return dict(bbox=bbox, elements=[
        way(1, dict(leisure='park', name='솔밭 <공원>'), [(.01,.01),(.99,.01),(.99,.99),(.01,.99),(.01,.01)]),
        way(2, dict(highway='footway',surface='wood',width='2'), [(0,.43),(1,.43)]),
        way(3, dict(highway='residential',width='4'), [(0,.72),(1,.72)]),
        node(4, dict(natural='tree'), .065,.065),
        node(5, dict(amenity='bench'), .4,.58)
    ])


def run(browser, origin, mobile=False):
    size=dict(width=390,height=844) if mobile else dict(width=1380,height=900)
    page=browser.new_page(viewport=size,is_mobile=mobile,has_touch=mobile)
    page.set_default_timeout(8000)
    errors,api,tiles,held=[],[],[],[]
    unavailable=slow=False
    busy=0
    page.on('pageerror', lambda e:errors.append(str(e)))

    def mock(route):
        nonlocal busy
        req=route.request
        if urlsplit(req.url).netloc=='tile.openstreetmap.org':
            tiles.append(req.headers.get('referer'))
            route.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eaf1ed"/></svg>')
            return
        if req.url!=origin+'/api/map':
            assert req.url.startswith(origin+'/'),req.url
            route.continue_()
            return
        body=req.post_data_json
        api.append((req.method,req.headers.get('origin'),req.headers.get('x-atlas-request'),body))
        if body['action']=='address':
            route.fulfill(status=504,json={'error':'지도 조회 시간이 초과됐어요.'})
        elif body['action']=='search':
            if body['query']=='빈결과':
                route.fulfill(json={'results':[]})
            elif body['query']=='오류':
                route.fulfill(status=429,json={'error':'잠시 후 다시 시도하세요.'})
            else:
                route.fulfill(json={'snapshot':'2026-12-15','results':[dict(name='서울숲 · 공원',lat=37.544,lon=127.039)]})
        elif body['action']=='tiles' and busy:
            busy-=1
            route.fulfill(status=429,headers={'Retry-After':'1'},json={'error':'잠시 후 다시 시도하세요.'})
        elif body['action']=='tiles':
            path=sample(body['bbox'])['elements'][1]['geometry']
            route.fulfill(json=dict(source='OpenStreetMap',provider='OpenFreeMap',bbox=body['bbox'],
                type='FeatureCollection',features=[dict(type='Feature',properties=dict(highway='footway'),
                geometry=dict(type='LineString',coordinates=[[p['lon'],p['lat']] for p in path]))]))
        elif unavailable:
            route.fulfill(status=502,json={'error':'지도 서비스에 연결할 수 없어요.'})
        elif slow:
            held.append(route)
        else:
            route.fulfill(json=sample(body['bbox']))

    page.route('**/*',mock)
    page.goto(origin+'/#map')
    expect(page.locator('#mapSize')).to_contain_text('145')
    assert not tiles and not api
    click=page.tap if mobile else page.click
    click('#mapFind')
    expect(page.locator('#mapFinder')).to_be_visible()
    assert page.locator('#mapDialog').evaluate('e=>e.scrollWidth<=e.clientWidth')
    def can_import(enabled):
        for selector in ('#finderFetch','#finderTilesFetch'):
            control=expect(page.locator(selector))
            if enabled:control.to_be_enabled()
            else:control.to_be_disabled()

    can_import(True)
    page.fill('#finderQuery','서울숲')
    assert not api
    can_import(False)
    if mobile:click('#finderSearch')
    else:page.press('#finderQuery','Enter')
    expect(page.locator('#finderDate')).to_contain_text('2026-12-15')
    can_import(False)
    expect(page.locator('#finderNotice')).to_be_in_viewport()
    expect(page.locator('#finderResults button')).to_be_focused()
    click('[data-region="circle"]')
    can_import(False)
    click('#finderAddress')
    expect(page.locator('#finderNotice')).to_contain_text('시간이 초과')
    can_import(False)
    click('#finderResults button')
    expect(page.locator('#finderLocal')).to_be_hidden()
    expect(page.locator('#finderName')).to_contain_text('서울숲')
    assert len(tiles) and all(t==origin+'/' for t in tiles),tiles[:2]
    assert api==[('POST',origin,'map',dict(action=a,query='서울숲')) for a in ['search','address']],api
    draw=page.locator('#finderCanvas')
    can_import(True)
    center=page.inner_text('#finderPosition')
    def middle():
        lat,lon=page.inner_text('#finderPosition').removeprefix('지도 중심 ').split(', ')
        return float(lon),float(lat)
    def around(box,at):
        return box[0]<at[0]<box[2] and box[1]<at[1]<box[3]
    # Without a shape drawn by hand the area is always in the middle of the map:
    # where it is dragged to is what gets imported, never the place before.
    expect(page.locator('[data-region=move]')).to_have_attribute('aria-pressed','true')
    was=middle()
    if mobile:
        for _ in range(10):draw.press('ArrowLeft')
    else:
        box=draw.bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']/2
        for _ in range(2):
            page.mouse.move(x-200,y);page.mouse.down();page.mouse.move(x+200,y+60,steps=5);page.mouse.up()
    can_import(True)
    expect(page.locator('#finderShowSelection')).to_be_hidden()
    now=middle()
    assert abs(now[0]-was[0])>.002
    click('#finderFetch')
    expect(page.locator('#mapFinder')).to_be_hidden()
    assert around(api[-1][3]['bbox'],now) and not around(api[-1][3]['bbox'],was),(api[-1],now,was)
    click('#mapFind')
    assert middle()==now
    can_import(True)
    # Back at the place that was searched.
    page.fill('#finderQuery','서울숲');click('#finderSearch');click('#finderResults button')
    expect(page.locator('#finderPosition')).to_have_text(center)
    def tap(x,y):
        box=draw.bounding_box()
        (page.touchscreen.tap if mobile else page.mouse.click)(box['x']+x*box['width'],box['y']+y*box['height'])
    for shape in ['circle','polygon','rect']:
        click(f'[data-region="{shape}"]')
        if shape=='polygon':
            for x,y in [(.18,.28),(.82,.28),(.82,.76),(.68,.76),(.68,.58),(.18,.76)]:tap(x,y)
            expect(page.locator('#finderFetch')).to_be_disabled()
            click('#finderUndo')
            tap(.18,.78)
            click('#finderFinish')
        elif shape=='circle':
            tap(.5,.5);tap(.5,.81)
            expect(page.locator('#finderSize')).to_contain_text('반경')
        else:
            tap(.22,.26);tap(.77,.79)
        click('#finderFetch')
        expect(page.locator('#mapFinder')).to_be_hidden()
        expect(page.locator('#mapRegion-'+shape)).to_have_attribute('aria-pressed','true')
        assert api[-1][0:3]==('POST',origin,'map') and set(api[-1][3])=={'action','bbox'}
        assert api[-1][3]['bbox'][0]<127.039<api[-1][3]['bbox'][2]
        click('#mapApply')
        expect(page.locator('#draw [data-park-path=footway]')).to_have_count(1)
        scene=save(page)
        park=scene['parkPlan']
        assert park['areas'][0]['name']=='솔밭 <공원>'
        assert park['paths'][0]['surface']=='wood'
        assert any(o['code']=='street_furniture.bench' for o in scene['objects'])
        assert any(o['code']=='landscape.tree' for o in scene['objects'])==(shape!='circle')
        assert scene['mapSource']=='OpenStreetMap' and 'bbox' not in scene
        assert '서울숲' not in str(scene)
        if shape=='circle':
            assert len(park['areas'][0]['points'])>20
        click('#more');click('#openMap');click('#mapFind')
    for text,message in [('오류','잠시 후'),('빈결과','결과가 없어요')]:
        page.fill('#finderQuery',text);click('#finderSearch')
        expect(page.locator('#finderNotice')).to_contain_text(message)
        can_import(False)
    click('#finderKeep')
    expect(page.locator('#finderQuery')).to_have_value('')
    can_import(True)
    # One that was drawn by hand stays until it is out of sight. Then there is a new
    # one where the map is now, and a way back.
    drawn=middle();click('[data-region=rect]');tap(.3,.3);tap(.7,.7)
    drawn_size=page.inner_text('#finderSize')
    draw.press('ArrowRight')
    expect(page.locator('#finderShowSelection')).to_be_hidden()
    for _ in range(20):draw.press('ArrowRight')
    can_import(True)
    expect(page.locator('#finderSize')).not_to_have_text(drawn_size)
    if mobile:click('#finderShowSelection')
    else:page.press('#finderShowSelection','Enter')
    expect(page.locator('#finderSize')).to_have_text(drawn_size)
    expect(page.locator('#finderShowSelection')).to_be_hidden()
    expect(draw).to_be_focused()
    for _ in range(20):draw.press('ArrowRight')
    now=middle()
    click('#finderFetch')
    expect(page.locator('#mapFinder')).to_be_hidden()
    assert around(api[-1][3]['bbox'],now) and not around(api[-1][3]['bbox'],drawn)
    click('#mapFind')
    expect(page.locator('#finderName')).to_have_text('직접 선택한 구역')
    unavailable=True
    click('[data-region="circle"]')
    before=len(api)
    # The detailed map is away: the quick one of the same area opens by itself, also
    # when that needs a second try.
    busy=1
    click('#finderFetch')
    expect(page.locator('#finderNotice')).to_contain_text('재시도 중… (1/3)')
    expect(page.locator('#finderQuery')).not_to_be_editable()
    expect(page.locator('#mapFinder')).to_be_hidden()
    assert [call[3]['action'] for call in api[before:]]==['area','tiles','tiles']
    assert len({str(call[3]['bbox']) for call in api[before:]})==1
    expect(page.locator('#mapOmitted')).to_contain_text('간편 지도로 불러왔어요')
    # So it does when no answer comes at all, and 중지 ends the waiting.
    click('#mapFind')
    unavailable,slow=False,True
    click('#finderFetch')
    expect(page.locator('#finderNotice')).to_contain_text('20초')
    click('#finderFetch')
    expect(page.locator('#finderNotice')).to_contain_text('중지')
    expect(page.locator('#finderQuery')).to_be_editable()
    if not mobile:
        click('#finderFetch')
        expect(page.locator('#mapFinder')).to_be_hidden(timeout=24000)
        assert [call[3]['action'] for call in api[-2:]]==['area','tiles']
    else:
        click('#finderTilesFetch')
        expect(page.locator('#mapFinder')).to_be_hidden()
        expect(page.locator('#mapOmitted')).not_to_contain_text('간편 지도로 불러왔어요')
    expect(page.locator('#mapRegion-circle')).to_have_attribute('aria-pressed','true')
    expect(page.locator('#mapName')).to_contain_text('간편 지도')
    click('#mapApply')
    scene=save(page)
    assert scene['openFreeMap'] and 'OpenFreeMap' in scene['attribution']
    assert scene['parkPlan']['paths'][0]['kind']=='footway'
    click('#more');click('#openMap');click('#mapFind')
    click('#finderBack')
    expect(page.locator('#mapApply')).to_be_enabled()
    assert not errors,errors
    for route in held:
        try:route.abort()
        except Exception:pass
    page.close()
    print('PASS ·',size,'· hosted manual OSM search, rectangle, circle, concave polygon, error recovery, JSON')


if __name__=='__main__':
    with WebServer(('127.0.0.1',0),partial(StaticFiles,directory=str(DIST))) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(channel='chrome')
                for mobile in (False,True):run(browser,'http://127.0.0.1:'+str(server.server_port),mobile)
                browser.close()
        finally:
            server.shutdown()
            thread.join()
