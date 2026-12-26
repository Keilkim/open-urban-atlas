"""Exercise imported catalogue placements with the same controls as other assets."""
import json
from playwright.sync_api import expect, sync_playwright
from test_mapimport import ROOT, download, upload
from test_mapediting import fixture, select_road


def save(page):
    page.click('#save')
    return json.loads(download(page, '#jsonOut'))


def number(page, field, value):
    page.fill(field, str(value))
    page.press(field, 'Enter')


def grip(page, key, dx=0, dy=0):
    selector = f'#highlight [data-grip="{key}"][data-side="1"]'
    grip = page.locator(selector)
    x, y, active = grip.evaluate("""e=>{
        const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2
        return [x,y,document.elementFromPoint(x,y)?.closest('[data-grip]')?.dataset.grip]
    }""")
    assert active == key, (active,key,x,y)
    page.mouse.move(x,y)
    page.mouse.down()
    page.mouse.move(x+dx,y+dy,steps=6)
    page.mouse.up()


def check(browser,url):
    p=browser.new_page(viewport=dict(width=1440,height=960))
    errors=[]
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.set_default_timeout(9000)
    p.goto(url+'?map#map')
    p.click('#mapAll')
    expect(p.locator('#mapFixtureCount')).to_contain_text('5개')
    p.uncheck('#mapFixtures')
    p.check('#mapFixtures')
    p.click('#mapApply')
    full=save(p)
    assert len(full['objects'])==684
    assert sum(o['code']=='transit.bus_stop.sign' for o in full['objects'])==5
    assert all(o['rotation'] in (0,90,180,270) for o in full['objects'])
    p.click('#paint')
    p.click('[data-preset="original"]')
    p.click('#exitInspect')
    upload(p,'#sceneFile','junction.geojson',fixture())
    expect(p.locator('#mapName')).to_have_text('junction.geojson')
    p.click('#mapApply')
    orig=save(p)
    assert orig['ink']['mode']=='original'
    assert 'mapShapes' not in orig
    road,branch,shop=orig['objects']
    select_road(p)
    p.select_option('#mapRoadLabel','13200')
    wide=save(p)['objects']
    assert wide==[dict(road,options=dict(road['options'],roadWidthMm=13200)),branch,shop]
    expect(p.locator('#mapRoadLabel option:checked')).to_contain_text('왕복 4차로')
    p.uncheck('#mapCenterLine')
    p.select_option('#mapEdges','right')
    number(p,'#map-lengthMm',81)
    adjusted=save(p)['objects']
    assert abs(adjusted[0]['options']['lengthMm']-81000)<=2
    assert adjusted[0]['options']['edgeLines']=='right'
    assert adjusted[0]['options']['centerLines'] is False
    assert adjusted[2]==shop
    p.click('#pointer')
    p.click('.mapUnit[data-kind="building"]')
    expect(p.locator('#objectTools')).to_be_visible()
    grip(p,'widthMm',24,16)
    grown=save(p)['objects'][2]
    assert grown['options']['widthMm']!=shop['options']['widthMm']
    assert abs(grown['options']['depthMm']-shop['options']['depthMm'])<=1
    grip(p,'depthMm',-22,18)
    deep=save(p)['objects'][2]
    assert deep['options']['depthMm']!=grown['options']['depthMm']
    grip(p,'floors',0,-25)
    assert save(p)['objects'][2]['options']['floors']>2
    p.click('#toggleProperties')
    # The sizes read like everywhere else, and a pulled one keeps its millimetres until a number is typed.
    pulled=save(p)['objects'][2]['options']
    for field in ('widthMm','depthMm'):
        assert p.input_value('#map-'+field)==f'{int(pulled[field]/100+.5)/10:g}',(field,pulled[field],p.input_value('#map-'+field))
    # The keyboard stays in the field, so the next number replaces this one and Tab goes on from here.
    p.click('#map-widthMm',click_count=3)
    p.keyboard.type('17')
    p.keyboard.press('Enter')
    assert p.evaluate('document.activeElement.id')=='map-widthMm'
    p.keyboard.type('18.5')
    p.keyboard.press('Enter')
    # The corners lie on whole millimetres, so the width is right to one or two of them.
    assert abs(save(p)['objects'][2]['options']['widthMm']-18500)<=2
    number(p,'#map-widthMm',18.5)
    number(p,'#map-depthMm',14)
    number(p,'#map-floors',4)
    number(p,'#mapAngleInput',37.5)
    scaled=save(p)['objects'][2]
    assert scaled['options']['mapPreset']['angleDeg']==37.5
    assert abs(scaled['options']['widthMm']-18500)<=2 and abs(scaled['options']['depthMm']-14000)<=2
    assert scaled['options']['floors']==4
    p.click('#mapOriginalAngle')
    p.click('#objectPaint')
    number(p,'input[data-hex=fill]','#badcde')
    p.click('#exitInspect')
    marked=save(p)['objects'][2]
    assert marked['ink']['fill']=='#badcde'
    assert marked['options']['mapPreset']['angleDeg']==shop['options']['mapPreset']['angleDeg']
    p.click('#copy')
    p.locator('#canvas').click(position=dict(x=265,y=410))
    copies=save(p)['objects']
    assert copies[:3]==adjusted[:2]+[marked]
    assert copies[3]['instanceId']!=marked['instanceId'] and copies[3]['ink']==marked['ink']
    assert copies[3]['options']==marked['options']
    p.click('#moveHere')
    p.locator('#canvas').click(position=dict(x=355,y=455))
    moved=save(p)['objects']
    assert moved[3]['position']!=copies[3]['position'] and moved[3]['options']==marked['options']
    p.click('#turnObject')
    turned=save(p)
    assert abs((turned['objects'][3]['options']['mapPreset']['angleDeg']-
                marked['options']['mapPreset']['angleDeg'])%360-90)<1e-6
    assert turned['objects'][:3]==copies[:3]
    expect(p.locator('#saveStatus')).to_have_attribute('data-state','saved')
    p.reload()
    expect(p.locator('#draw .mapUnit')).to_have_count(4)
    assert save(p)['objects']==turned['objects']
    assert not errors,errors
    p.close()
    print('PASS · mapped assets, inherited style, dimensions, grips, preset angles, copy, move, rotate and reload')


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        try:
            check(b,(ROOT/'index.html').as_uri())
        finally:
            b.close()
