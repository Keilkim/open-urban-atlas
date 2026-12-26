"""Exercise the site tool on a real open-ended crop and a closed tilted block."""
import json
from math import cos, sin, radians
from playwright.sync_api import sync_playwright, expect
from test_mapimport import ROOT, upload, download
from test_map_controls import save, number, grip


def world(p,x,y):
    return p.locator('#draw [data-ground=asphalt]').first.evaluate(
        '(n,[x,y])=>{const q=new DOMPoint(x,y).matrixTransform(n.getScreenCTM());return [q.x,q.y]}',[x,y])


def tilt(x,y):
    c,s=cos(radians(22)),sin(radians(22))
    return [round(c*x-s*y),round(s*x+c*y)]


def block(p):
    pts=[tilt(x,y) for x,y in [(-27000,-22000),(27000,-22000),(27000,22000),(-27000,22000)]]
    doc=p.evaluate('()=>({...ATLAS.scene,sceneId:"SC-LOCAL",objects:[]})')
    doc['mapShapes']=[dict(kind='road',points=[a,b],widthMm=7200) for a,b in zip(pts,pts[1:]+pts[:1])]
    upload(p,'#sceneFile','block.json',json.dumps(doc).encode())
    expect(p.locator('#draw .mapUnit')).to_have_count(4)


def long_way(p,site):
    # One continuous road goes through two junctions. A second road wraps
    # around the remaining three sides. A car is anchored after the block.
    a,b,c,d=[[-24000,-18000],[24000,-18000],[24000,18000],[-24000,18000]]
    doc=p.evaluate('()=>({...ATLAS.scene,sceneId:"SC-LOCAL",objects:[]})')
    doc['mapShapes']=[dict(kind='road',points=[[-46000,-18000],a,b,[46000,-18000]],widthMm=7200),
                      dict(kind='road',points=[b,c,d,a],widthMm=7200)]
    upload(p,'#sceneFile','long-way.json',json.dumps(doc).encode())
    expect(p.locator('#draw .mapUnit')).to_have_count(2)
    p.evaluate("pickAsset('vehicle.car')")
    p.mouse.click(*world(p,34000,-16800))
    p.click('#pointer')
    p.click(site)
    p.mouse.click(*world(p,0,0))
    p.click('#finishPick')
    expect(p.locator('#mapSiteBank option')).to_have_count(4)
    initial=save(p)['objects']
    car=initial[0]
    assert car['options']['mapRoadId']==initial[1]['instanceId']
    p.click('#mapBanks')
    expect(p.locator('#draw [data-map-walk]')).to_have_count(4)
    paved=save(p)['objects']
    assert paved[0]['position']==car['position']
    tail,=[r for r in paved if r['instanceId']==paved[0]['options']['mapRoadId']]
    assert tail['position'][0]>24000 and 'walks' not in tail['options']
    assert 'walks' not in paved[1]['options']
    p.click('#undo')
    assert save(p)['objects']==initial
    p.click('#redo')
    assert save(p)['objects']==paved
    p.click('#pointer')
    p.mouse.click(*world(p,0,0),button='right')
    p.select_option('#mapSiteBank','2')
    expect(p.locator('#highlight [data-map-bank]')).to_be_visible()
    p.click('#mapEditBank')
    number(p,'#mapWalkWidth',4.2)
    p.select_option('#mapWalkHeight','200')
    p.select_option('#mapWalkSurface','gravel')
    edited=save(p)
    walks=[r['options']['walks']['right'] for r in edited['objects'] if r['options'].get('walks')]
    assert sorted(w['walkWidthMm'] for w in walks)==[3000,3000,3000,4200]
    assert sum(w['walkHeightMm']==200 for w in walks)==1
    assert sum(w.get('surface')=='gravel' for w in walks)==1
    p.click('#pointer')
    upload(p,'#sceneFile','paved.json',json.dumps(edited).encode())
    expect(p.locator('#draw [data-map-walk]')).to_have_count(4)
    assert save(p)['objects']==edited['objects']
    # Repainting all four after mixing materials preserves custom dimensions.
    p.mouse.click(*world(p,0,0),button='right')
    expect(p.locator('#mapBankSurface')).to_have_value('mixed')
    p.select_option('#mapBankSurface','earth')
    p.click('#mapBanks')
    changed=save(p)['objects']
    repainted=[r['options']['walks']['right'] for r in changed if r['options'].get('walks')]
    assert repainted==[dict(w,surface='earth') for w in walks]
    p.click('#undo')
    assert save(p)['objects']==edited['objects']


def one_lot(p,site):
    # Lots that overlap are one lot. The preview shows it before the release.
    block(p)
    p.click(site)
    lots=p.locator('#draw [data-map-site]')

    def drag(a,b,said):
        p.mouse.move(*world(p,*tilt(*a)))
        p.mouse.down()
        p.mouse.move(*world(p,*tilt(*b)),steps=6)
        expect(p.locator('#readout')).to_have_text(said)
        p.mouse.up()

    def areas():
        rings=[o['options']['mapPreset']['points'] for o in save(p)['objects'] if o['options'].get('site')]
        return [round(abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(r,r[1:]+r[:1])))/2e6) for r in rings]

    drag((-18000,-12000),(-6000,0),'대지 144 m²')
    drag((-9000,-6000),(6000,8000),'대지 336 m² · 기존 대지와 합침')
    expect(lots).to_have_count(1)
    assert areas()==[336]
    # From inside of it outwards the lot grows. Within its outline nothing changes.
    drag((3000,6000),(15000,-9000),'대지 480 m² · 기존 대지와 합침')
    before=save(p)['objects']
    drag((-15000,-9000),(-10000,-5000),'기존 대지')
    expect(p.locator('#hint')).to_have_text('이미 대지가 있는 자리예요. 대지 밖까지 끌면 넓어져요.')
    assert save(p)['objects']==before
    p.click('#undo')
    assert areas()==[336]
    p.click('#redo')
    drag((-20000,6000),(-14000,14000),'대지 48 m²')
    expect(lots).to_have_count(2)
    # Pulled over the other one by a handle, it takes that one in.
    p.click('#finishPick')
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    a,b=world(p,*tilt(-17000,14000)),world(p,*tilt(-17000,2000))
    x,y,side=p.evaluate('''([a,b])=>[...document.querySelectorAll('#highlight [data-axis][data-grip$=Mm]')].map(n=>{
        const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
        return [x,y,((x-a[0])*(b[0]-a[0])+(y-a[1])*(b[1]-a[1]))/Math.hypot(b[0]-a[0],b[1]-a[1]),n.dataset.grip]
    }).filter(r=>r[3]!=='walkHeightMm').sort((p,q)=>q[2]-p[2])[0].slice(0,3)''',[a,b])
    d=[(b[i]-a[i])*.75 for i in (0,1)]
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+d[0],y+d[1],steps=6)
    p.mouse.up()
    expect(lots).to_have_count(1)
    expect(p.locator('#hint')).to_contain_text('겹친 대지와 하나로 합쳤어요.')
    p.click('#undo')
    expect(lots).to_have_count(2)
    p.click('#pointer')


def both_sides(p,site):
    # A lot dragged over a street is one piece that lies on both sides of it. The
    # preview and the size show only the ground that will be seen.
    block(p)
    p.click(site)

    def drag(a,b,said):
        p.mouse.move(*world(p,*tilt(*a)))
        p.mouse.down()
        p.mouse.move(*world(p,*tilt(*b)),steps=6)
        expect(p.locator('#readout')).to_have_text(said)
        expect(p.locator('#hint')).to_have_text('맞은편 모서리까지 끌어 대지를 깔아요. 차도와 보도 자리는 저절로 비워져요.')
        assert p.locator('#snapGuide mask').count()==1
        p.mouse.up()
        rings=[o['options']['mapPreset']['points'] for o in save(p)['objects'] if o['options'].get('site')]
        p.click('#undo')
        return [round(abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(r,r[1:]+r[:1])))/2e6) for r in rings]

    assert drag((10000,-5000),(40000,8000),'대지 296 m²')==[390]
    assert drag((40000,8000),(10000,-5000),'대지 296 m²')==[390]
    # Begun on the asphalt, and a little too far over the other kerb.
    assert drag((27000,0),(10000,-10000),'대지 134 m²')==[170]
    assert drag((10000,-10000),(31500,5000),'대지 201 m²')==[255]
    p.click('#pointer')


def run(browser,url,screen=None):
    p=browser.new_page(viewport=dict(width=1440,height=960))
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url+'?map#map')
    p.click('#mapApply')
    expect(p.locator('#draw .mapUnit')).to_have_count(119)
    site='#tiles [data-brush=site]'
    p.click(site)
    center=world(p,0,0)
    p.mouse.move(*center)
    expect(p.locator('#snapGuide [data-site=preview]')).to_be_visible()
    p.mouse.click(*center)
    # The brush stays in the hand until it is finished. Then its lot is selected.
    p.click('#finishPick')
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    original=save(p)
    pad=original['objects'][-1]
    assert pad['code']=='sidewalk.paving' and pad['options']['site']
    shape=pad['options']['mapPreset']
    assert len(shape['points'])>6 and 'seed' in shape and 50<shape['angleDeg']<55,shape
    assert original['mapBounds']==[-72500,-65000,72500,65000]
    # One long source road runs beyond this district, two others turn.
    # Cover only the five actual street fronts and skip the crop borders.
    expect(p.locator('#mapSiteBank option')).to_have_count(5)
    p.click('#mapBanks')
    expect(p.locator('#draw [data-map-walk]')).to_have_count(5)
    expect(p.locator('#mapBanks')).to_be_hidden()
    p.click('#pointer')
    if screen:p.screenshot(path=screen)
    p.click(site)
    p.mouse.click(*center)
    expect(p.locator('#draw [data-map-site]')).to_have_count(1)
    p.select_option('#mapSiteHeight','200')
    pad,=[r['options'] for r in save(p)['objects'] if r['options'].get('site')]
    assert pad['walkHeightMm']==200
    p.click('#undo')
    p.click('#undo')
    assert save(p)['objects']==original['objects']
    p.click('#pointer')
    block(p)
    road=world(p,*tilt(0,-22000))
    p.mouse.click(*road)
    p.click('#toggleProperties')
    p.click('#mapFill')
    p.mouse.click(*road)
    expect(p.locator('#draw [data-map-site]')).to_have_count(0)
    center=world(p,0,0)
    p.mouse.click(*center)
    p.click('#finishPick')
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    p.click('#mapBanks')
    expect(p.locator('#draw [data-map-walk]')).to_have_count(4)
    rows=save(p)['objects']
    assert all('right' in r['options']['walks'] for r in rows[:4])
    pad=rows[4]
    assert abs(pad['options']['mapPreset']['angleDeg']-22)<.01
    # Site is below the roads even though it was created after them.
    assert p.locator('#draw .mapUnit').first.get_attribute('data-kind')=='site'
    p.click('#pointer')
    p.mouse.click(*road)
    p.click('#toggleProperties')
    number(p,'#map-lengthMm',48)
    edited=save(p)
    assert edited['objects'][4]!=pad
    p.click('#pointer')
    p.mouse.click(*center)
    grip(p,'widthMm',-32,-20)
    p.click('#toggleProperties')
    number(p,'#mapAngleInput',33)
    p.select_option('#mapSiteHeight','100')
    manual=save(p)
    preset=manual['objects'][-1]['options']['mapPreset']
    assert 'seed' not in preset and abs(preset['angleDeg']-33)<.002
    p.click('#pointer')
    p.click('#save')
    art=download(p,'#svgOut')
    assert b'data-map-site=' in art and b'NaN' not in art
    p.click('#blank')
    upload(p,'#sceneFile','tilted.json',json.dumps(manual).encode())
    expect(p.locator('#draw [data-map-site]')).to_have_count(1)
    assert save(p)['objects']==manual['objects']
    p.mouse.click(*world(p,0,0))
    p.keyboard.press('Delete')
    expect(p.locator('#draw [data-map-site]')).to_have_count(0)
    block(p)
    p.click(site)
    a=world(p,*tilt(-13000,-9000))
    b=world(p,*tilt(9000,12000))
    p.mouse.move(*a)
    p.mouse.down()
    p.mouse.move(*b,steps=4)
    p.mouse.up()
    p.click('#finishPick')
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    options=save(p)['objects'][-1]['options']
    assert 'seed' not in options['mapPreset']
    assert abs(options['mapPreset']['angleDeg']-22)<.01
    assert abs(options['widthMm']-22000)<250 and abs(options['depthMm']-21000)<250
    p.click('#pointer')
    long_way(p,site)
    p.click('#pointer')
    one_lot(p,site)
    both_sides(p,site)
    assert not errors,errors
    print('PASS · Haebangchon crop, automatic, dragged and joined lots, inside walks, angle, edit, undo, delete, SVG, reload')
    p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        try:run(b,(ROOT/'index.html').as_uri())
        finally:b.close()
