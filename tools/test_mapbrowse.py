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


def zooming(page, draw):
    """The map follows how far the fingers go on a trackpad, not how many events come."""
    metres=lambda:page.evaluate('''()=>{const s=document.getElementById('finderScale'),[n,u]=s.textContent.split(' ')
      return n*(u==='km'?1000:1)/(parseFloat(s.style.width)-14)}''')
    def wheel(count,dy,ctrl=False):
        draw.evaluate('''(el,[count,dy,ctrlKey])=>{const b=el.getBoundingClientRect()
          for(let i=0;i<count;i++)el.dispatchEvent(new WheelEvent('wheel',{deltaY:dy,ctrlKey,bubbles:true,cancelable:true,
            clientX:b.x+b.width/2,clientY:b.y+b.height/2}))}''',[count,dy,ctrl])
        page.wait_for_timeout(220)
    start=metres()
    wheel(40,5)
    assert 1.2<metres()/start<1.6,(start,metres())
    wheel(40,-5)
    assert abs(metres()/start-1)<.02,(start,metres())
    wheel(20,2,True)
    assert 1.3<metres()/start<1.7,(start,metres())
    # The pictures cover the map without gaps between two levels as well.
    expect(page.locator('#finderTiles img:not([data-loaded])')).to_have_count(0)
    assert page.evaluate('''()=>{const v=document.getElementById('finderCanvas').getBoundingClientRect()
      const r=[...document.querySelectorAll('#finderTiles img')].map(i=>i.getBoundingClientRect())
      for(let x=v.left+1;x<v.right;x+=7)for(let y=v.top+1;y<v.bottom;y+=7)
        if(!r.some(b=>b.left<=x&&x<b.right&&b.top<=y&&y<b.bottom))return false
      return true}''')
    page.click('#finderPlus')
    assert abs(metres()/start-1)<.02,(start,metres())
    page.click('#finderMinus')
    assert abs(metres()/start-2)<.04,(start,metres())
    page.click('#finderPlus')


def keeping(page, draw):
    """The area in the middle keeps its metres. Neither the window nor a closer look makes it grow."""
    small,large='사각형 · 146 × 109 m','사각형 · 260 × 194 m'
    size=expect(page.locator('#finderSize'))
    window=lambda w,h:page.set_viewport_size(dict(width=w,height=h))
    def wheel(dy):
        box=draw.bounding_box()
        page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.wheel(0,dy)
        page.wait_for_timeout(100)
    window(690,450);page.click('#finderReset');size.to_have_text(small)
    window(1380,900);expect(draw).to_have_js_property('clientHeight',611);size.to_have_text(small)
    for dy in (-120,120,120,-120):wheel(dy);size.to_have_text(small)
    draw.press('ArrowRight');size.to_have_text(small)
    # A new one takes the size that suits the window. It shrinks where there is no
    # room and has its own size again afterwards.
    page.click('#finderReset');size.to_have_text(large)
    window(690,450);size.to_have_text(small)
    window(1380,900);size.to_have_text(large)


def quick(page, draw):
    """A quick drag counts in every order in which the end of it is reported."""
    cdp=page.context.new_cdp_session(page)
    def send(kind,x,y,held):
        cdp.send('Input.dispatchMouseEvent',dict(type='mouse'+kind,x=x,y=y,buttons=held,
            button='none' if kind=='Moved' and not held else 'left',clickCount=0 if kind=='Moved' else 1))
    box=draw.bounding_box();x,y=box['x']+180,box['y']+180;half,end=(x+50,y+40),(x+100,y+80)
    for shape,text in (('rect','사각형 · 95 × 76 m'),('circle','원 · 반경 121 m')):
        for moves in ([(*half,1),(*end,1)],[(*half,1),(*end,0)],[(*end,0)],[]):
            page.click(f'[data-region={shape}]');page.click('#finderReset')
            expect(page.locator('#finderSize')).not_to_have_text(text)
            send('Pressed',x,y,1)
            for a,b,held in moves:send('Moved',a,b,held)
            send('Released',*end,0)
            expect(page.locator('#finderSize')).to_have_text(text)
        # What is given up on the way leaves the area as it was, also when the button
        # or the finger is lifted afterwards. The dialog stays open.
        page.click('#finderReset')
        before=page.inner_text('#finderSize')
        def finger(kind,*points):
            cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=[dict(x=a,y=b) for a,b in points]))
        for how in ('escape','mouse cancelled','finger cancelled'):
            if how=='finger cancelled':
                finger('Start',(x,y));finger('Move',half);finger('Move',end)
            else:
                send('Pressed',x,y,1);send('Moved',*half,1);send('Moved',*end,1)
            expect(page.locator('#finderSize')).not_to_have_text(before)
            if how=='escape':page.keyboard.press('Escape')
            elif how=='mouse cancelled':
                draw.evaluate("c=>c.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,pointerType:'mouse',bubbles:true}))")
            else:finger('Cancel')
            expect(page.locator('#finderSize')).to_have_text(before)
            if how!='finger cancelled':
                send('Moved',end[0]+20,end[1]+20,1);send('Moved',end[0]+30,end[1]+30,0);send('Released',end[0]+30,end[1]+30,0)
            expect(page.locator('#finderSize')).to_have_text(before)
            expect(page.locator('#mapFinder')).to_be_visible()
            assert page.locator('#finderUndo').is_hidden(),how
        # A finger that is lifted finishes, a second one beside it does not disturb.
        finger('Start',(x,y));finger('Move',half);finger('Start',half,(x+200,y));finger('Move',end,(x+200,y));finger('End')
        expect(page.locator('#finderSize')).to_have_text(text)
    page.click('[data-region=move]')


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
        if body['action']=='suggest':
            known='서울숲' in body['query']
            route.fulfill(json={'snapshot':'2026-12-15','results':[dict(name='서울숲 · 공원',lat=37.544,lon=127.039)] if known else []})
        elif body['action']=='address':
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
    page.goto(origin + '/?map#map')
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
    # The places come while typing. The focus stays in the field, and what is typed
    # goes to the own list only.
    page.fill('#finderQuery','서울숲ㅇ')
    can_import(False)
    expect(page.locator('#finderResults button')).to_have_text('서울숲 · 공원')
    expect(page.locator('#finderResults button')).to_be_in_viewport()
    expect(page.locator('#finderQuery')).to_be_focused()
    assert [call[3] for call in api]==[dict(action='suggest',query='서울숲')],api
    page.fill('#finderQuery','없는곳')
    expect(page.locator('#finderNotice')).to_contain_text('주소까지')
    expect(page.locator('#finderResults button')).to_have_count(0)
    page.fill('#finderQuery','37.5, 127.01')
    expect(page.locator('#finderResults button')).to_contain_text('위치로 이동')
    assert [call[3]['action'] for call in api]==['suggest']*2,api
    api.clear()
    page.fill('#finderQuery','서울숲')
    can_import(False)
    if mobile:click('#finderSearch')
    else:page.press('#finderQuery','Enter')
    expect(page.locator('#finderDate')).to_contain_text('2026-12-15')
    can_import(False)
    expect(page.locator('#finderNotice')).to_be_in_viewport()
    expect(page.locator('#finderResults button')).to_be_focused()
    # The list must not cut the focus ring down to a line below the first place.
    assert page.evaluate('''()=>{const s=getComputedStyle(document.activeElement)
      return s.outlineStyle==='none'||parseFloat(s.outlineOffset)+parseFloat(s.outlineWidth)<=0}''')
    click('[data-region="circle"]')
    can_import(False)
    click('#finderAddress')
    expect(page.locator('#finderNotice')).to_contain_text('시간이 초과')
    can_import(False)
    click('#finderResults button')
    expect(page.locator('#finderLocal')).to_be_hidden()
    expect(page.locator('#finderName')).to_contain_text('서울숲')
    assert len(tiles) and all(t==origin+'/' for t in tiles),tiles[:2]
    sent=[call for call in api if call[3]['action']!='suggest']
    assert sent in [[('POST',origin,'map',dict(action=a,query='서울숲')) for a in kinds] for kinds in (['search','address'],['address'])],api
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
    if not mobile:
        for check in (zooming,keeping,quick):check(page,draw)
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
