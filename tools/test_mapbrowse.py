"""Browser contract for same-origin search, manual selections and local clipping."""
import re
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
    errors,api,tiles=[],[],[]
    unavailable=False
    page.on('pageerror', lambda e:errors.append(str(e)))

    def mock(route):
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
            route.fulfill(status=504,json={'error':'지도 조회 시간이 초과됐습니다.'})
        elif body['action']=='search':
            if body['query']=='빈결과':
                route.fulfill(json={'results':[]})
            elif body['query']=='오류':
                route.fulfill(status=429,json={'error':'잠시 후 다시 시도하세요.'})
            else:
                route.fulfill(json={'snapshot':'2026-12-15','results':[dict(name='서울숲 · 공원',lat=37.544,lon=127.039)]})
        elif body['action']=='tiles':
            path=sample(body['bbox'])['elements'][1]['geometry']
            route.fulfill(json=dict(source='OpenStreetMap',provider='OpenFreeMap',bbox=body['bbox'],
                type='FeatureCollection',features=[dict(type='Feature',properties=dict(highway='footway'),
                geometry=dict(type='LineString',coordinates=[[p['lon'],p['lat']] for p in path]))]))
        elif unavailable:
            # A short Retry-After keeps the three automatic retries quick.
            route.fulfill(status=504,headers={'Retry-After':'1'},json={'error':'조회 시간이 초과됐습니다.'})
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
    page.fill('#finderQuery','서울숲')
    assert not api
    click('#finderSearch')
    expect(page.locator('#finderDate')).to_contain_text('2026-12-15')
    click('#finderAddress')
    expect(page.locator('#finderNotice')).to_contain_text('시간이 초과')
    click('#finderResults button')
    expect(page.locator('#finderLocal')).to_be_hidden()
    expect(page.locator('#finderName')).to_contain_text('서울숲')
    assert len(tiles) and all(t==origin+'/' for t in tiles),tiles[:2]
    assert api==[('POST',origin,'map',dict(action=a,query='서울숲')) for a in ['search','address']],api
    draw=page.locator('#finderCanvas')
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
    for text,message in [('오류','잠시 후'),('빈결과','결과가 없습니다')]:
        page.fill('#finderQuery',text);click('#finderSearch')
        expect(page.locator('#finderNotice')).to_contain_text(message)
    unavailable=True
    click('[data-region="circle"]')
    before=len(api)
    click('#finderFetch')
    expect(page.locator('#finderNotice')).to_contain_text('재시도 중… (1/3)')
    expect(page.locator('#finderNotice')).to_contain_text('간편 지도',timeout=15000)
    assert [call[3]['action'] for call in api[before:]]==['area']*4
    expect(page.locator('#finderTilesFetch')).to_have_class(re.compile(r'\bsuggested\b'))
    click('#finderTilesFetch')
    expect(page.locator('#mapFinder')).to_be_hidden()
    assert api[-1][3]==dict(action='tiles',bbox=api[-2][3]['bbox'])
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
