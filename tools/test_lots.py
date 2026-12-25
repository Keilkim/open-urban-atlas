"""Interactions with building parcels and the editable street demo."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p=browser.new_page(viewport={'width': 1440, 'height': 940}, accept_downloads=True)
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.goto((ROOT/source).as_uri())
    click=p.click
    def pt(x,y,z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45);
          const pt=new DOMPoint((u-v)*.8660254,(u+v)*.5-z).matrixTransform(n.getScreenCTM());
          return [pt.x,pt.y]
        }""",[x,y,z])

    def drag(a,b):
        p.mouse.move(*a)
        p.mouse.down()
        p.mouse.move(*b,steps=6)
        p.mouse.up()

    def download(kind):
        click('#save')
        with p.expect_download() as dl:
            click('#'+kind+'Out')
        return dl.value.path().read_bytes()

    def load(data):
        click('#blank')
        p.set_input_files('#sceneFile', {'name':'demo.json','mimeType':'application/json','buffer':data})
        p.wait_for_selector('#draw .unit')

    def scene():
        return json.loads(download('json'))['objects']

    def slopes():
        return p.locator('#draw [data-ground=slope]').count()

    try:
        click('#blank')
        click('#build')
        assert p.input_value('#buildingType')=='piloti'
        drag(pt(-4800,-4500),pt(4800,4500))
        # The brush stays in the hand. 완료 opens the building drawn last.
        assert len(scene())==1 and p.locator('#highlight [data-end]').count()==0, p.inner_text('#obstacle')
        click('#finishPick')
        assert p.locator('#highlight [data-end]').count()==4, p.inner_text('#hint')
        data=scene()
        assert len(data)==1
        b=data[0]
        assert b['position']==[0,-1500,0],b
        assert [b['options'][k] for k in ['widthMm','depthMm','frontDepthMm']]==[9600,6000,3000]
        for axis,(dx,dy),key in [(0,(900,0),'widthMm'),(1,(0,1200),'depthMm')]:
            box=p.locator(f'#highlight [data-axis="{axis}"][data-end="1"]').bounding_box()
            x,y=box['x']+box['width']/2,box['y']+box['height']/2
            u,v=pt(0,0)
            w,h=pt(dx,dy)
            drag((x,y),(x+w-u,y+h-v))
            b=scene()[0]
            assert b['options'][key]==(10500 if axis==0 else 7200), b
            assert b['position'][axis]==(450 if axis==0 else -900),b
        click('#toggleProperties')
        if not p.is_visible('#lotFloors'):
            click('#inspector .exactSize:has(#lotFloors) > summary')
        p.fill('#lotFloors','5')
        p.press('#lotFloors','Enter')
        assert scene()[0]['options']['floors']==5
        p.select_option('#frontage','garage')
        assert p.locator('#libraryArt [data-forecourt=garage]').count()>0
        if not p.is_visible('#gateWidth'):
            click('#inspector .exactSize:has(#gateWidth) > summary')
        p.select_option('#gateWidth','3600')
        for kind in ['office','officetel','apartment','complex','retail','piloti']:
            p.select_option('#buildingType',kind)
            assert scene()[0]['options']['buildingType']==kind
            assert ('data-building="'+kind+'"').encode() in download('svg')
        click('#blank')
        click('#build')
        # A tiny rectangle gives the smallest building, from the pressed corner on.
        drag(pt(-1200,-900),pt(1200,900))
        small=scene()
        low=p.evaluate("[AtlasLots.types.piloti.limits.widthMm[0],AtlasLots.types.piloti.limits.depthMm[0]]")
        assert len(small)==1 and not p.is_visible('#obstacle'),p.inner_text('#obstacle')
        o=small[0]['options']
        assert [o['widthMm'],o['depthMm']]==low,small
        assert abs(small[0]['position'][0]-o['widthMm']/2+1200)<=100,small
        assert abs(small[0]['position'][1]-o['depthMm']/2+900)<=100,small
        click('#undo')
        assert len(scene())==0
        click('#pickSettings')
        click('#frontExample')
        assert slopes()==2
        assert p.locator('#draw [data-ground=driveway]').count()==1
        saved=download('json')
        data=json.loads(saved)['objects']
        assert len([o for o in data if 'buildingType' in o['options']])==4
        load(saved)
        assert scene()==data and slopes()==2
        p.mouse.click(*pt(13200,-9000,0))
        assert p.input_value('#frontage')=='garage'
        click('#reviewAccess')
        assert p.inner_text('[data-profile=over] [data-reading]')=='+15 cm'
        assert p.inner_text('[data-profile=cut] [data-reading]')=='0 cm'
        p.locator('#station').evaluate('e=>{e.value=7950;e.dispatchEvent(new Event("input"))}')
        assert p.inner_text('[data-profile=over] [data-reading]')=='+7.5 cm'
        assert p.inner_text('[data-profile=cut] [data-reading]')=='0 cm'
        click('[data-profile=over]')
        p.keyboard.press('Escape')
        assert scene()==data
        click('#reviewAccess')
        click('[data-profile=over]')
        click('#applySection')
        assert slopes()==3 and p.locator('#draw [data-ground=driveway]').count()==0
        click('#curbAccess')
        assert slopes()==2
        click('#undo')
        assert slopes()==3
        click('#undo')
        assert slopes()==2 and scene()==data
        for angle in (135,225,315,45):
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            assert slopes()==2 and p.locator('#draw [data-ground=driveway]').count()==1
            assert p.evaluate("""() => Array.from(document.querySelectorAll('#draw use')).every(u =>
                document.getElementById(u.getAttribute('href').slice(1)))""")
        click('#blank')
        p.fill('#query','오피스텔')
        click('#tiles [data-code="building.office"]')
        assert p.input_value('#buildingType')=='officetel'
        click('#pointer')
        p.fill('#query','')
        click('#build')
        for w,h in [(320,568),(390,844),(640,360),(820,750)]:
            p.set_viewport_size({'width':w,'height':h})
            p.wait_for_timeout(100)
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert p.evaluate("""()=>{
              // Neither the light in its corner nor the bar with the zoom gets under the tools.
              const box=s=>document.querySelector(s).getBoundingClientRect(),a=box('.tools')
              return a.right<=box('#canvas').right&&['.zoom','#lightPanel','#environment'].map(box).every(b=>!b.width||a.bottom<=b.top)
            }"""),w
        assert not errors, errors
        print('PASS ·',source,'· lot drag, both axes, floors, 6 types, driveway, four views, JSON, SVG, responsive toolbar')
    finally:
        p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        for entry in (['index.html'] if '--index' in sys.argv else ['index.html','Open-Urban-Atlas.html']):
            check(browser,entry)
        browser.close()
