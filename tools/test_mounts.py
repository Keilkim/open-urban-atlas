"""Check placement on projected hosts, invalid drops and undo in the browser."""
import json
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(browser, source, touch=False):
    size = (390, 844) if touch else (1440, 1000)
    page = browser.new_page(viewport=dict(zip(('width','height'),size)), has_touch=touch)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_default_timeout(8000)
    click = page.click
    mouse = page.mouse

    def pt(x, y, z=0):
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45)
          const p=new DOMPoint((a-b)*.8660254,(a+b)*.5-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""",[x,y,z])

    def place(code, *xyz):
        page.evaluate('code=>window.pickAsset(code)',code)
        point = pt(*xyz)
        if touch:
            page.touchscreen.tap(*point)
        else:
            mouse.move(*point)
            mouse.click(*point)

    def data():
        click('#save')
        with page.expect_download() as dl:
            click('#jsonOut')
        return json.loads(dl.value.path().read_bytes())

    def reload(doc):
        click('#blank')
        page.set_input_files('#sceneFile',dict(name='test.json',mimeType='application/json',
                                               buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw .unit')
        assert data()['objects']==doc['objects']

    def count():
        return page.locator('#draw .unit').count()

    try:
        url = source if source.startswith('http') else (ROOT/source).as_uri()
        page.goto(url,wait_until='networkidle')
        click('#blank')
        signal='traffic_control.signal.'
        place(signal+'head', 0, 0)
        assert count()==0 and page.is_visible('#obstacle')
        assert '지주' in page.inner_text('#obstacle')
        place(signal+'pole',0,0)
        assert count()==1
        place('utility.pole_attachment',0,0,2450)
        assert count()==1
        place(signal+'head',0,0,2150)
        place(signal+'button',0,0,2150)
        click('#pointer')
        assert count()==3
        if touch:
            print('PASS · touch placement on the shaft, invalid floor and wrong pole rejected')
            return
        scene=data()
        pole,head,button=scene['objects']
        assert head['position']==[1145,0,2920] and button['position']==[0,146,970]
        assert all(o['options']['mount']['id']==pole['instanceId'] for o in (head,button))
        assert len([r for r in scene['relations'] if r['b']==pole['instanceId']])==2
        reload(scene)
        mouse.click(*pt(0,0,2270))
        page.keyboard.press('r')
        after=data()['objects']
        assert after[1]['position']==[0,1145,2920] and after[2]['position']==[-146,0,970]
        click('#moveHere')
        mouse.click(*pt(3000,-3000))
        moved=data()['objects']
        assert moved[1]['position']==[3000,-1855,2920]
        mouse.click(*pt(3000,-1855,3300))
        assert page.is_hidden('#turnObject')
        click('#moveHere')
        mouse.click(*pt(-5500,4000))
        assert page.is_visible('#obstacle')
        click('#cancelMove')
        assert data()['objects']==moved
        mouse.click(*pt(3000,-3000,2200))
        page.keyboard.press('Delete')
        assert count()==0
        click('#undo')
        assert data()['objects']==moved
        click('#blank')
        place('building.commercial',0,0)
        place('building.rooftop.tank',0,0,7500)
        place('signage.store',0,3000,3000)
        click('#pointer')
        roof=data()
        assert roof['objects'][1]['position'][2]==7500
        assert roof['objects'][2]['position'][1:]==[3123,2535]
        reload(roof)
        click('#blank')
        place('traffic_control.marking.arrow',0,0)
        assert count()==0
        place('road.straight',0,0)
        place('traffic_control.marking.arrow',200,1800)
        click('#pointer')
        deck,arrow=data()['objects']
        assert arrow['options']['mount']['id']==deck['instanceId']
        click('#blank')
        place('utility.pole',-3000,3000)
        place('utility.wire',-3000,3000,4000)
        assert count()==1 and page.is_visible('#obstacle')
        place('utility.pole_attachment',-3000,3000,2000)
        place('utility.camera',-3000,3000,2700)
        place('utility.pole',4000,-2400)
        place('utility.wire',-3000,3000,4000)
        click('#pointer')
        line=data()
        a,case,cam,b,wire=line['objects']
        assert case['position'][2]==2050 and cam['position'][2]==3550
        assert wire['options']['mount']=={'id':a['instanceId'],'end':b['instanceId']}
        reload(line)
        click('#blank')
        place('kit.shade',0,0)
        place('utility.camera',3000,0,2200)
        click('#pointer')
        group,cam=data()['objects']
        assert cam['options']['mount']['id']==group['instanceId']+'/lamp'
        mouse.click(*pt(3000,0,2000))
        click('#splitGround')
        split=data()
        lamp=next(o for o in split['objects'] if o['code']=='street_furniture.streetlight')
        cam=next(o for o in split['objects'] if o['code']=='utility.camera')
        assert cam['options']['mount']['id']==lamp['instanceId']
        reload(split)
        # Crossing masts disappear when their bank is outside the sidewalk.
        # Returning the pointer before release must restore the same button.
        crossing=page.evaluate("""()=>{
          const R=Recipes,G=AtlasGround,M=AtlasMounts,code='traffic_control.signal.button'
          const walk=R.create('x','crossing.assembly',0,0)
          const objects=[R.create('main','road.straight',0,0,0,0,{lengthMm:24000}),
            R.create('tile','sidewalk.paving',0,5100,0,0,{repeat:3}),walk]
          const pole=G.expand(G.attach(walk,G.context(objects))).parts.find(p=>p.code==='traffic_control.signal.pole')
          const mount=M.contact(code,pole,pole.position,45,objects)
          objects.push({...R.create('button',code,0,0,0,0,{mount}),...M.pose(code,mount,pole)})
          for(const o of objects){
            const {version,sha256}=ATLAS.items[o.code]
            Object.assign(o,{version,sha256})
          }
          return AtlasScene.decode({...ATLAS.scene,objects})
        }""")
        reload(crossing)
        origin=pt(0,0)
        mouse.move(*origin)
        mouse.down()
        mouse.move(*pt(7600,0),steps=9)
        page.wait_for_selector('#draw [data-id="button"]',state='detached')
        mouse.move(*origin,steps=9)
        mouse.up()
        assert data()['objects']==crossing['objects']
        print('PASS · real hosts, invalid drops, rotation, move, deletion, undo and JSON',source)
    finally:
        page.close()
        assert not errors,errors


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome')
        for source in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            for touch in (False,True):
                run(browser,source,touch)
        browser.close()
