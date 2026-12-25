"""Direct manipulation from the canvas with no inspector values entered."""
from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(browser, entry, screenshots=None):
    page = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / entry).as_uri())
    click = page.click
    mouse = page.mouse

    def capture(name):
        if screenshots:
            page.screenshot(path=screenshots/(name+'.png'))

    def point(x,y,z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45)
          const p=new DOMPoint((a-b)*.8660254,(a+b)/2-z).matrixTransform(n.getScreenCTM())
          return [p.x,p.y]
        }""", [x,y,z])

    def center(selector):
        return page.locator(selector).evaluate("""n=>{
          const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
          if(!n.contains(document.elementFromPoint(x,y)))throw Error('Hidden control '+n.outerHTML.slice(0,80))
          return [x,y]
        }""")

    def drag(a,b,release=True):
        mouse.move(*a)
        mouse.down()
        mouse.move(*b,steps=8)
        if release:
            mouse.up()

    def objects():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())['objects']

    try:
        initial=objects()
        mouse.click(*point(0,0))
        for _ in range(4):
            click('#turnObject')
        assert objects()==initial,'Four turns must restore the complete intersection'
        for mode in ['standard','diagonal','scramble']:
            selector = f'#junctionTools [data-cross-mode="{mode}"]'
            click(selector)
            assert page.get_attribute(selector,'aria-pressed')=='true'
        click('#blank')
        page.evaluate("pickAsset('curb.ramp')")
        page.keyboard.press('r')
        drag(point(0,0),point(-1237,246))
        assert not objects() and page.is_hidden('#turnPick')
        page.evaluate("pickAsset('sidewalk.paving')")
        mouse.click(*point(0,0))
        page.evaluate("pickAsset('curb.ramp')")
        mouse.click(*point(0,1500))
        assert objects()[-1]['position']==[0,450,0]
        assert page.locator('#draw [data-ground="slope"]').count()==1
        click('#pointer')
        mouse.click(*point(0,450,75))
        assert page.is_hidden('#turnObject')
        page.keyboard.press('r')
        assert objects()[-1]['rotation']==0
        click('#toggleProperties')
        page.select_option('#rampWidth','2400')
        assert objects()[-1]['options']['widthMm']==2400
        click('#toggleProperties')
        # A raised paving tile owns its manual cut, even without a roadway.
        before=objects()
        mouse.click(*point(0,-1000,150))
        page.keyboard.press('r')
        assert [o['rotation'] for o in objects()]==[90,90]
        page.keyboard.press('Delete')
        assert not objects()
        click('#undo')
        assert len(objects())==2
        click('#undo')
        assert objects()==before
        click('#blank')
        click('#streetTools [data-brush="road.straight"]')
        mouse.click(*point(0,0))
        click('#streetTools [data-brush="sidewalk.paving"]')
        drag(point(-1500,-5100),point(1500,-5100))
        click('#finishPick')
        click('#nextSteps [data-next=lower]')
        drag(point(900,-3600),point(-2100,-3600))
        ramps=objects()
        assert len(ramps)==4 and ramps[-1]['options']['widthMm']==3000 and ramps[-1]['position']==[-600,-4650,0],ramps
        click('#undo')
        assert len(objects())==3
        # Two metres in front of the kerb or behind it still means the kerb,
        # and a hand that strays from the line goes on lowering the same one.
        for y in (-1600,-5900):
            click('#pointer')
            page.evaluate("pickAsset('curb.ramp')")
            mouse.click(*point(0,y))
            assert objects()[-1]['position']==[0,-4650,0],y
            click('#undo')
        click('#pointer')
        page.evaluate("pickAsset('curb.ramp')")
        mouse.move(*point(900,-3600))
        mouse.down()
        for spot in ((0,-1000),(-1200,600),(-2100,-2000)):
            mouse.move(*point(*spot),steps=4)
        mouse.up()
        ramps=objects()
        assert len(ramps)==4 and ramps[-1]['options']['widthMm']==3000 and ramps[-1]['position']==[-600,-4650,0],ramps
        click('#blank')
        page.evaluate("pickAsset('road.straight')")
        drag(point(-7200,0),point(7200,0))
        data=objects()
        assert len(data)==1 and data[0]['options']['repeat']==3 and data[0]['position']==[0,0,0],data
        # The brush stays ready for the next street. Finishing it selects
        # the last one, so its handles never cover the start of a stroke.
        assert page.is_hidden('#objectTools')
        click('#finishPick')
        assert page.is_visible('#objectTools')
        click('#turnObject')
        assert objects()[0]['rotation']==90,errors
        page.keyboard.press('r')
        assert objects()[0]['rotation']==180
        a,b=center('#turnObject')
        x,y=point(0,0)
        drag((a,b),(x-(b-y),y+(a-x)))
        assert objects()[0]['rotation']==270,errors
        page.keyboard.press('Control+z')
        assert objects()[0]['rotation']==180
        page.keyboard.press('Control+Shift+z')
        assert objects()[0]['rotation']==270
        click('#blank')
        click('#build')
        drag(point(-4800,-4500),point(4800,4500))
        # The building brush stays armed as well. Its last building opens on 완료.
        click('#finishPick')
        assert not page.locator('#inspector input[type=number]:visible').count()
        capture('building')
        a,b=center('[data-grip="floors"]')
        dz=point(0,0,2950)[1]-point(0,0)[1]
        drag((a,b),(a,b+dz))
        assert objects()[0]['options']['floors']==5
        click('#undo')
        assert objects()[0]['options']['floors']==4
        click('#blank')
        page.evaluate("pickAsset('vehicle.bus')")
        mouse.click(*point(0,0))
        click('#pointer')
        mouse.click(*point(0,0,1000))
        assert page.is_visible('#moveHere') and not page.locator('#highlight [data-grip]').count()
        click('#peekBtn')
        click('#moveHere')
        mouse.move(*point(3300,1200))
        page.wait_for_selector('#ghost > *')
        page.keyboard.press('Escape')
        assert objects()[0]['position']==[0,0,0]
        click('#moveHere')
        mouse.click(*point(3300,1200))
        assert objects()[0]['position']==[3300,1200,0]
        click('#undo')
        assert objects()[0]['position']==[0,0,0]
        click('#blank')
        page.set_input_files('#sceneFile',ROOT/'scenes/layers.json')
        page.wait_for_selector('[data-id="layer-3"]')
        original=objects()
        mouse.click(*point(0,0))
        capture('street')
        assert not page.is_visible('#inspector')
        click('#turnObject')
        turned=objects()
        for index,(old,new) in enumerate(zip(original,turned)):
            x,y,z=old['position']
            if index<11 or old["code"]=="vehicle.car":
                assert new['position']==[-y,x,z] and new['rotation']==(old['rotation']+90)%360,(old,new)
            else:
                assert new==old,(old,new)
        click('#undo')
        assert objects()==original
        drag(point(0,0),point(1200,600),False)
        page.wait_for_selector('#readout')
        page.keyboard.press('Escape')
        mouse.up()
        assert objects()==original
        drag(point(0,0),point(1200,600))
        moved=objects()
        for index,(old,new) in enumerate(zip(original,moved)):
            x,y,z=old['position']
            assert new['position']==([x+1200,y+600,z] if index<11 or old["code"]=="vehicle.car" else old['position']),(old,new)
        click('#undo')
        assert objects()==original
        mouse.click(*point(0,0))
        click('#moveHere')
        mouse.move(*point(-900,600))
        page.wait_for_selector('#ghost > *')
        mouse.click(*point(-900,600))
        for old,new in zip(original,objects()):
            if old['instanceId'] in ('layer-12', 'layer-13'):
                assert old == new
                continue
            x,y,z=old['position']
            assert new['position']==[x-900,y+600,z],(old,new)
        click('#undo')
        assert objects()==original
        # The striped crossing contains gaps and pedestrians. Hit a visible stripe.
        stripe=page.evaluate('''() => {
          for(const e of document.querySelectorAll('#draw [data-id="layer-4"] use')){
            const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2
            if(document.elementFromPoint(x,y)?.closest('.unit')?.dataset.id==='layer-4')return [x,y]
          }
          throw Error('No visible crossing')
        }''')
        mouse.click(*stripe)
        click('#groundMode')
        assert page.locator('#draw [data-ground=slope]').count()==1
        click('#groundMode')
        assert page.locator('#draw [data-ground=slope]').count()==2
        # At phone sizes neither the floating bar nor a fixed tool may
        # cover the roof grip. Hit-test the centre, not just its bounds.
        for w,h in [(320,568),(390,844),(768,720)]:
            page.set_viewport_size({'width':w,'height':h})
            click('#blank')
            click('#build')
            assert page.is_visible('#pickSettings')
            mouse.click(*point(0,0))
            click('#pointer')
            mouse.click(*point(0,0,1000))
            for _ in range(4):
                click('#turnObject')
                center('[data-grip="floors"]')
            if w==768:
                click('#increase')
                click('#increase')
                center('[data-grip="floors"]')
        assert not errors,errors
        print('PASS ·',entry,'· run, rotate click/drag/R, floors, fixed asset, click move, linked move, cancel, undo/redo, curb toggle')
    except Exception:
        capture('error')
        print(errors)
        raise
    finally:
        page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--screenshots',type=Path)
    parser.add_argument('--index',action='store_true')
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        run(browser,'index.html',args.screenshots)
        if not args.index:
            run(browser,'Open-Urban-Atlas.html')
        browser.close()
