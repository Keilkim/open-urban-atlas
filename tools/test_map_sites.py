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


def run(browser,url,screen=None):
    p=browser.new_page(viewport=dict(width=1440,height=960))
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url+'#map')
    p.click('#mapApply')
    expect(p.locator('#draw .mapUnit')).to_have_count(119)
    site='#tiles [data-brush=site]'
    p.click(site)
    center=world(p,0,0)
    p.mouse.move(*center)
    expect(p.locator('#snapGuide [data-site=preview]')).to_be_visible()
    p.mouse.click(*center)
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    original=save(p)
    pad=original['objects'][-1]
    assert pad['code']=='sidewalk.paving' and pad['options']['site']
    shape=pad['options']['mapPreset']
    assert len(shape['points'])>6 and 'seed' in shape and 50<shape['angleDeg']<55,shape
    assert original['mapBounds']==[-72500,-65000,72500,65000]
    p.click('#mapBanks')
    expect(p.locator('#draw [data-map-walk]')).to_have_count(2)
    p.click('#pointer')
    if screen:p.screenshot(path=screen)
    p.click(site)
    p.mouse.click(*center)
    expect(p.locator('#draw [data-map-site]')).to_have_count(1)
    p.select_option('#mapSiteHeight','200')
    assert save(p)['objects'][-1]['options']['walkHeightMm']==200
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
    expect(p.locator('#mapSiteHeight')).to_be_visible()
    options=save(p)['objects'][-1]['options']
    assert 'seed' not in options['mapPreset']
    assert abs(options['mapPreset']['angleDeg']-22)<.01
    assert abs(options['widthMm']-22000)<250 and abs(options['depthMm']-21000)<250
    assert not errors,errors
    print('PASS · Haebangchon crop, automatic and dragged lots, inside walks, angle, edit, undo, delete, SVG, reload')
    p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        try:run(b,(ROOT/'index.html').as_uri())
        finally:b.close()
