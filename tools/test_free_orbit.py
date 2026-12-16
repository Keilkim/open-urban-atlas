"""Exercise orthographic camera movement through real Chrome input and exports."""
import json
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, upload, download


def run(browser, url, touch=False):
    p = browser.new_page(viewport=dict(width=390, height=844) if touch else dict(width=1320, height=860),
                         is_mobile=touch, has_touch=touch, offline=url.startswith('file:'))
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.set_default_timeout(12000)
    p.goto(url)
    click = p.tap if touch else p.click

    def camera():
        return p.evaluate("""()=>[parseInt(document.querySelector('#degrees').textContent),
          AtlasBearing.pitch,AtlasBearing.g,AtlasBearing.h]""")

    def check_art():
        assert p.evaluate("""()=>!(/NaN|Infinity|undefined/.test(canvas.innerHTML))&&
          [...draw.querySelectorAll('use')].every(u=>document.getElementById(u.getAttribute('href').slice(1)))""")
        assert not errors, errors

    initial = camera()
    assert initial[0] == 45 and initial[2:] == [1,1]
    click('#chooseView')
    assert p.locator('#isoView').evaluate("""el=>{
      const b=el.getBoundingClientRect()
      return b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth
    }""")
    click('#freeOrbit')
    expect(p.locator('#canvas')).to_have_attribute('data-tool','orbit')
    if touch:
        session = p.context.new_cdp_session(p)
        def fingers(phase, *pts):
            session.send('Input.dispatchTouchEvent', dict(type='touch'+phase,
                         touchPoints=[dict(id=i+1,x=x,y=y) for i,(x,y) in enumerate(pts)]))
        fingers('Start', (135,275))
        fingers('Move', (240,350))
        fingers('End')
        expect(p.locator('#degrees')).to_have_text('83°')
        after = camera()
        assert after[1] == 53, after
        fingers('Start', (135,275), (235,275))
        fingers('Move', (110,275), (260,275))
        fingers('End')
        expect(p.locator('#zoomPct')).to_have_text('150%')
        assert camera() == after
        click('#pointer')
        click('#resetView')
        assert camera() == initial
        check_art()
        p.close()
        print('PASS · free camera touch drag, pinch and reset')
        return

    def drag(dx, dy, button='right', cancel=False):
        p.mouse.move(795,448)
        p.mouse.down(button=button)
        p.mouse.move(795+dx,448+dy,steps=3)
        if cancel:
            p.keyboard.press('Escape')
        p.mouse.up(button=button)

    drag(105,75,'left')
    assert camera()[:2] == [83,53], camera()
    p.keyboard.press('Escape')
    expect(p.locator('#canvas')).to_have_attribute('data-tool','pointer')
    drag(84,-38,cancel=True)
    assert camera()[:2] == [83,53]
    drag(-257,-200)
    assert camera()[:2] == [350,15],camera()
    assert p.is_disabled('#undo')
    check_art()
    click('#chooseView')
    click('#isoView')
    assert camera() == [315,*initial[1:]]
    click('#resetView')
    assert camera() == initial

    road = dict(kind='road',points=[[-16000,-6000],[16000,6000]],widthMm=7200,
                walks={'left':dict(walkWidthMm=2000,walkHeightMm=150)},
                crossings=[dict(at=.65,widthMm=3000,assembly=True,signals=True)])
    src = p.evaluate("""road=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,
      objects:[],mapShapes:[road],environment:AtlasDaylight.presets.night})""",road)
    upload(p,'#sceneFile','camera.json',json.dumps(src).encode())
    expect(p.locator('#draw .mapUnit')).to_have_count(1)
    click('#chooseView')
    for id, value in [('viewHeading',67),('viewPitch',65)]:
        p.locator('#'+id).fill(str(value))
    p.keyboard.press('Escape')
    assert camera()[:2] == [67,65]
    check_art()
    saved = save(p)
    assert saved['view']==45 and saved['viewOffsetDeg']==22 and saved['pitchDeg']==65
    assert len(saved['objects']) == 1 and saved['objects'][0]['options']['mapPreset']
    p.evaluate("pickAsset('vehicle.car')")
    xy=p.locator('#world').evaluate("""node=>{
        const [a,b]=AtlasBearing.rot([-8000,-3000],22)
        const pixel=new DOMPoint(.8660254*(a-b),.5*(a+b)*Math.sin(65*Math.PI/180)*Math.sqrt(3))
            .matrixTransform(node.getScreenCTM())
        return [pixel.x,pixel.y]
    }""")
    p.mouse.click(*xy)
    click('#pointer')
    car,=[o for o in save(p)['objects'] if o['code']=='vehicle.car']
    assert abs(car['position'][0]+8000)<150 and abs(car['position'][1]+3000)<150,car
    drag(45,-50)
    assert camera()[:2]==[83,53]
    click('#undo')
    assert camera()[:2]==[83,53]
    assert save(p)['objects'] == saved['objects']
    upload(p,'#sceneFile','camera-saved.json',json.dumps(saved).encode())
    expect(p.locator('#degrees')).to_have_text('67°')
    assert camera()[:2]==[67,65]
    assert save(p)['objects'] == saved['objects']
    click('#save')
    svg=ElementTree.fromstring(download(p,'#svgOut'))
    ids={n.get('id') for n in svg.iter()}
    assert all(n.get('href')[1:] in ids for n in svg.iter() if n.get('href','').startswith('#'))
    click('#resetView')
    assert camera()==initial and 'pitchDeg' not in save(p)
    check_art()
    p.close()
    print('PASS · free rotation, camera limits, undo, true isometric stop, OSM picking, saved angles and SVG')


if __name__=='__main__':
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='chrome')
        run(browser,(ROOT/'index.html').as_uri())
        run(browser,(ROOT/'Open-Urban-Atlas.html').as_uri(),True)
        browser.close()
