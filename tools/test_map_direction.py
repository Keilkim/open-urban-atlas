"""Check native catalogue placement and edits on a raised, rotated OSM block."""
import json
from math import cos, radians, sin

from playwright.sync_api import expect, sync_playwright
from test_mapimport import ROOT, upload
from test_map_controls import save


def turn(x,y):
    c,s=cos(radians(22)),sin(radians(22))
    return [round(x*c-y*s),round(x*s+y*c)]


def block(page):
    ring=[turn(x,y) for x,y in [(-24000,-24000),(24000,-24000),(24000,24000),(-24000,24000)]]
    walk=dict(walkWidthMm=3000,walkHeightMm=150)
    shapes=[dict(kind='road',points=[a,b],widthMm=7200,walks=dict(right=walk))
            for a,b in zip(ring,ring[1:]+ring[:1])]
    shapes.append(dict(kind='site',points=ring,axisDeg=22,walkHeightMm=200))
    data=page.evaluate("""shapes=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,
                           mapShapes:shapes,objects:[],mapSource:'OpenStreetMap'})""",shapes)
    upload(page,'#sceneFile','block.json',json.dumps(data).encode())
    expect(page.locator('#draw .mapUnit')).to_have_count(5)


def run(browser,url):
    p=browser.new_page(viewport=dict(width=1440,height=960),offline=url.startswith('file:'))
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(8000)
    p.goto(url)
    block(p)

    def point(x,y,z=0):
        return p.locator('#world').evaluate("""(world,[x,y,z])=>{
            const pt=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM())
            return [pt.x,pt.y]
        }""",[x,y,z])

    def pick(shelf,code):
        p.click(f'[data-shelf="{shelf}"]')
        p.click(f'#tiles [data-code="{code}"]')

    def native():
        return [o for o in save(p)['objects'] if 'mapPreset' not in o['options']]

    def place(shelf,code,x,y,z,angle,manual=False):
        pick(shelf,code)
        pos=point(*turn(x,y),z)
        p.mouse.move(*pos)
        if manual:
            expect(p.locator('#poseAngle')).to_contain_text('112°')
            p.keyboard.press('r')
        p.mouse.click(*pos)
        p.click('#pointer')
        row=native()[-1]
        assert (row['code'],row['rotation'],row['position'][2])==(code,angle,z),row
        opt=row['options']
        assert opt.get('directionLocked',False)==manual,row
        assert opt.get('mapAngleDeg',0)==(22 if angle else 0),row
        assert ('mapRoadId' in opt)==(bool(angle) and not manual),row

    # An attached walk takes priority over the fill and still owns its height.
    place('stuff','street_furniture.bench',18900,0,150,270)
    p.mouse.click(*point(*turn(18900,6500),150))
    p.select_option('#mapWalkHeight','100')
    assert native()[0]['position'][2]==100
    p.click('#undo')
    assert native()[0]['position'][2]==150
    p.click('#pointer')
    place('transit','vehicle.car',-22500,0,0,270)
    place('building','building.house',12000,0,200,270)

    # Size a shop on the local street axes. Its private frontage consumes 1.2 m.
    pick('building','building.commercial')
    p.mouse.move(*point(*turn(-15300,-4400),200))
    p.mouse.down()
    p.mouse.move(*point(*turn(-7300,3800),200),steps=8)
    p.mouse.up()
    p.click('#pointer')
    shop=native()[-1]
    assert (shop['code'],shop['rotation'],shop['position'][2])==('building.commercial',90,200),shop
    opt=shop['options']
    assert opt['mapAngleDeg']==22 and opt['frontDepthMm']==1200,opt
    assert abs(opt['widthMm']-8200)<100 and abs(opt['depthMm']-6800)<100,opt
    p.click('#undo')

    place('building','building.house',-11600,0,200,180,manual=True)
    p.click('#snap')
    place('transit','vehicle.car',22500,-8000,0,0)
    saved=save(p)['objects']
    expect(p.locator('#saveStatus')).to_have_attribute('data-state','saved')
    p.reload()
    expect(p.locator('#draw .mapUnit')).to_have_count(5)
    assert save(p)['objects']==saved
    assert not errors,errors
    p.close()
    print('PASS · native directions, walk and site heights, lot sizing, manual R, snap off and reload')


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        try:run(b,(ROOT/'index.html').as_uri())
        finally:b.close()
