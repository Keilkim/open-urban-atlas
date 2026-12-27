"""Exercise the actual palette, road inspector and attachment grips on a diagonal tee."""
from playwright.sync_api import expect, sync_playwright
from test_mapimport import ROOT, upload, download
from test_mapediting import fixture
from test_map_controls import save, number, grip


def target(page,t,side=0,i=0):
    path=page.locator(f'#draw [data-id="mapshape/{i}"] [data-ground="asphalt"]')
    return path.evaluate("""(path,[t,h])=>{
        const l=t*path.getTotalLength(),a=path.getPointAtLength(l),b=path.getPointAtLength(l+1)
        const p=new DOMPoint(a.x-h*(b.y-a.y),a.y+h*(b.x-a.x)).matrixTransform(path.getScreenCTM())
        return [p.x,p.y]
    }""",[t,side])


def run(browser,url,screen=None):
    p=browser.new_page(viewport=dict(width=1440,height=960))
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(8000)
    p.goto(url)
    upload(p,'#sceneFile','junction.geojson',fixture())
    expect(p.locator('#mapName')).to_have_text('junction.geojson')
    p.click('#mapApply')
    base=save(p)['objects']
    # Stationary right-clicks inspect imported geometry without changing it.
    p.mouse.click(*target(p,.25),button='right')
    expect(p.locator('#mapRoadLabel')).to_be_visible()
    expect(p.locator('#mapMeasure')).to_have_text('폭 5.2 m')
    p.click('#exitInspect')
    p.click('.mapUnit[data-kind="building"]',button='right')
    expect(p.locator('#mapStyle')).to_have_value('retail')
    expect(p.locator('#mapMeasure')).to_have_text('2층')
    p.click('#pointer')
    assert save(p)['objects']==base
    p.click('#tiles [data-code="sidewalk.paving"]')
    at=target(p,.25,2250)
    p.mouse.move(*at)
    expect(p.locator('#snapGuide [data-walk-guide="right"]').first).to_be_visible()
    p.mouse.down()
    p.keyboard.press('Escape')
    p.mouse.up()
    expect(p.locator('#draw [data-map-walk]')).to_have_count(0)
    p.mouse.click(*at)
    expect(p.locator('#draw [data-map-walk]')).to_have_count(1)
    # The brush stays in the hand until it is finished.
    p.click('#finishPick')
    expect(p.locator('#mapWalkWidth')).to_have_value('3')
    number(p,'#mapWalkWidth',4.2)
    p.select_option('#mapWalkHeight','200')
    p.click('#objectPaint')
    number(p,'input[data-hex=fill]','#eddccc')
    p.click('#exitInspect')
    right=dict(walkHeightMm=200,walkWidthMm=4200,ink=dict(fill='#eddccc'))
    assert save(p)['objects'][0]['options']['walks']==dict(right=right)
    p.click('#mapParent')
    p.click('#mapWalkLeft')
    grip(p,'walkWidthMm',22,-15)
    both=save(p)['objects'][0]['options']['walks']
    assert both['right']==right and both['left']['walkWidthMm']>3000
    p.click('#mapParent')
    p.select_option('#mapRoadLabel','7200')
    p.click('#addDetail')
    p.click('#tiles [data-code="crossing.zebra"]')
    p.mouse.click(*target(p,.50))
    expect(p.locator('#draw [data-map-crossing]')).to_have_count(0)
    expect(p.locator('#hint')).to_contain_text('교차로')
    p.mouse.click(*target(p,.25))
    p.click('#finishPick')
    p.select_option('#mapCrossWidth','4200')
    p.click('#pointer')
    p.mouse.move(*target(p,.25))
    p.mouse.down()
    p.mouse.move(*target(p,.16),steps=6)
    p.mouse.up()
    first=save(p)['objects']
    assert first[1:]==base[1:]
    crossing,=first[0]['options']['crossings']
    assert abs(crossing['at']-.16)<.005 and crossing['widthMm']==4200
    p.click('#pointer')
    # A fitting's inspector must win over the underlying road.
    p.mouse.click(*target(p,crossing['at']),button='right')
    expect(p.locator('#mapCrossWidth')).to_have_value('4200')
    p.click('#pointer')
    p.mouse.click(*target(p,.26,5000),button='right')
    expect(p.locator('#mapWalkWidth')).to_have_value('4.2')
    assert save(p)['objects']==first
    p.click('#pointer')
    p.mouse.click(*target(p,.26,5000))
    expect(p.locator('#mapWalkWidth')).to_have_value('4.2')
    p.keyboard.press('Delete')
    assert save(p)['objects'][0]['options']['walks']==dict(left=both['left'])
    p.click('#undo')
    assert save(p)['objects']==first
    p.mouse.click(*target(p,.34))
    if p.is_hidden('#mapTurnRight'):p.click('#toggleProperties')
    p.click('#mapTurnRight')
    p.select_option('#mapRoadLabel','9600')
    p.click('#mapPoints')
    h=p.locator('[data-map-vertex="1"]').bounding_box()
    x,y=h['x']+h['width']/2,h['y']+h['height']/2
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+40,y-15,steps=5)
    p.mouse.up()
    bent=save(p)['objects']
    opt=bent[0]['options']
    assert opt['mapPreset']['angleDeg']!=base[0]['options']['mapPreset']['angleDeg']
    assert opt['roadWidthMm']==9600 and opt['walks']==both
    kept,=opt['crossings']
    # The crossing keeps its place on the bent street, to a tenth of a millimetre.
    assert {**kept,'at':0}=={**crossing,'at':0} and abs(kept['at']-crossing['at'])<1e-6
    assert bent[1]!=base[1] and bent[2]==base[2]
    p.click('#pointer')
    p.click('#save')
    svg=download(p,'#svgOut')
    assert b'data-map-crossing="0"' in svg and svg.count(b'data-map-walk=')==2 and b'#eddccc' in svg
    expect(p.locator('#saveStatus')).to_have_attribute('data-state','saved')
    p.reload()
    expect(p.locator('#draw [data-map-walk]')).to_have_count(2)
    expect(p.locator('#draw [data-map-crossing]')).to_have_count(1)
    assert save(p)['objects']==bent
    if screen:p.screenshot(path=screen)
    p.mouse.click(*target(p,crossing['at']))
    p.click('#remove')
    assert 'crossings' not in save(p)['objects'][0]['options']
    # Turn snap off to keep using standard four-way paving in the same scene.
    p.click('#pointer')
    p.click('#snap')
    p.click('#tiles [data-code="sidewalk.paving"]')
    p.mouse.click(*target(p,.22,6800))
    p.click('#pointer')
    rows=save(p)['objects']
    assert rows[0]['code']=='sidewalk.paving' and rows[0]['rotation'] in (0,90,180,270)
    assert 'mapPreset' not in rows[0]['options'] and rows[1]['options']['walks']==both
    # Dragging with that same button still controls the camera.
    x,y=target(p,.34)
    angle=p.inner_text('#degrees')
    p.mouse.move(x,y)
    p.mouse.down(button='right')
    p.mouse.move(x+70,y,steps=5)
    p.mouse.up(button='right')
    expect(p.locator('#degrees')).not_to_have_text(angle)
    expect(p.locator('#inspector')).to_be_hidden()
    assert save(p)['objects']==rows
    assert not errors,errors
    p.close()
    print('PASS · attached sidewalks + crossings, independent dimensions, ink, bend, undo, SVG, reload and native fallbacks')


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        try:run(b,(ROOT/'index.html').as_uri()+'?map')
        finally:b.close()
