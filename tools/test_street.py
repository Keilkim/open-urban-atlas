"""Browser checks for street sketching and the editing-only guides."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(browser, source):
    p=browser.new_page(viewport={'width':1480,'height':1000},accept_downloads=True)
    p.set_default_timeout(9000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto((ROOT/source).as_uri())
    mouse,click=p.mouse,p.click
    def pt(x,y,z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45);
          const p=new DOMPoint((u-v)*.8660254,(u+v)*.5-z).matrixTransform(n.getScreenCTM())
          return [p.x,p.y]
        }""",[x,y,z])

    def pick(code):
        p.evaluate('c=>pickAsset(c)',code)

    def brush(code):
        if not p.locator(f'#streetTools [data-brush="{code}"]').count():
            click('[data-shelf=road]')
        click(f'#streetTools [data-brush="{code}"]')

    def drag(a,b,release=True):
        mouse.move(*pt(*a))
        mouse.down()
        mouse.move(*pt(*b),steps=5)
        if release:
            mouse.up()

    def data(kind='json'):
        click('#save')
        with p.expect_download() as out:
            click('#'+kind+'Out')
        payload=out.value.path().read_bytes()
        return json.loads(payload) if kind=='json' else payload

    def objects():
        return data()['objects']

    def reopen(scene):
        click('#blank')
        p.set_input_files('#sceneFile',{'name':'scene.json','mimeType':'application/json','buffer':json.dumps(scene).encode()})
        p.wait_for_selector('#draw .unit')
        assert objects()==scene['objects'],p.inner_text('#hint')

    def expect_selector(q):
        p.wait_for_selector(q,state='attached')

    try:
        click('#blank')
        # Outside the magnetic range, preview, placement and moves use the cursor.
        click('#snapStepButton')
        click('#choiceList [data-value="1200"]')
        pick('street_furniture.bench')
        mouse.move(*pt(477,-835))
        expect_selector('#ghost .unit')
        assert not p.locator('#alignmentGuide path').count()
        mouse.click(*pt(477,-835))
        assert objects()[0]['position']==[477,-835,0]
        click('#pointer')
        drag((477,-835,200),(1055,437,200))
        assert objects()[0]['position']==[1055,437,0]
        click('#moveHere')
        mouse.click(*pt(349,-534))
        assert objects()[0]['position']==[349,-534,0]
        click('#snapStepButton')
        click('#choiceList [data-value="100"]')
        click('#blank')
        pick('street_furniture.bench')
        mouse.click(*pt(0,0))
        mouse.move(*pt(60,-3000))
        expect_selector('#alignmentGuide path[stroke-dasharray]')
        assert p.locator('#draw .unit[data-aligned=true][filter]').count()==1
        mouse.click(*pt(60,-3000))
        assert not p.locator('#draw [data-aligned],#alignmentGuide path').count()
        mouse.move(*pt(1870,-3000))
        expect_selector('#alignmentGuide path')
        mouse.click(*pt(1870,-3000))
        p.keyboard.down('Alt')
        mouse.click(*pt(60,-1350))
        p.keyboard.up('Alt')
        placed=objects()
        assert placed[1]['position']==[0,-3000,0] and placed[2]['position']==[1800,-3000,0],placed
        assert 50<=placed[3]['position'][0]<=70
        svg=data('svg')
        assert b'data-aligned' not in svg and b'drop-shadow' not in svg
        for angle,dx,dy,rotation in [(45,0,7200,90),(135,-7200,0,180),(225,0,-7200,270),(315,7200,0,0)]:
            click('#blank')
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            brush('road.straight')
            drag((-dx,-dy),(dx,dy))
            r,=objects()
            assert (r['rotation'],r['options']['repeat'],r['position'])==(rotation,3,[0,0,0]),r
        click('#chooseView')
        click('#paletteDirections [data-angle="45"]')
        click('#blank')
        brush('road.straight')
        drag((-7200,0),(7200,0))
        brush('sidewalk.paving')
        click('#flatHeight')
        drag((-6000,5100),(6000,5100))
        click('#pavingHeight')
        drag((-6000,-5100),(6000,-5100))
        base=objects()
        assert len(base)==11 and [o['options']['walkHeightMm'] for o in base[1:]]==[0]*5+[150]*5,base
        brush('curb.ramp')
        for point in [(137,43),(0,3600),(0,-9600)]:
            mouse.move(*pt(*point))
            expect_selector('#snapGuide [data-curb="invalid"]')
            assert p.is_visible('#obstacle') and not p.locator('#ghost .unit').count()
            mouse.click(*pt(*point))
            assert objects()==base
        # A hand that strays from the line still lowers the kerb it began on.
        drag((0,-3600),(0,0))
        strayed=objects()
        assert strayed[:-1]==base and strayed[-1]['position']==[0,-4650,0],strayed[-1]
        click('#undo')
        assert objects()==base
        # Turning off grid snap changes precision, never the mounting rule.
        for modifier in ('Alt','snap'):
            # Undo keeps the brush in the hand. Its card would put it away.
            assert p.get_attribute('#streetTools [data-brush="curb.ramp"]','aria-pressed')=='true'
            if modifier=='Alt':
                p.keyboard.down('Alt')
            else:
                click('#snap')
            mouse.click(*pt(0,0))
            assert objects()==base
            mouse.click(*pt(9,-3605))
            if modifier=='Alt':
                p.keyboard.up('Alt')
            else:
                click('#snap')
            assert objects()[-1]['position']==[9,-4650,0]
            click('#undo')
        assert objects()==base
        drag((-4200,-3600),(3900,-3600),False)
        expect_selector('#snapGuide [data-curb="valid"]')
        p.keyboard.press('Escape')
        mouse.up()
        assert objects()==base
        drag((-4200,-3600),(3900,-3600))
        lowered=objects()
        ramp=lowered[-1]
        assert len(lowered)==12 and ramp['options']['widthMm']==8100 and ramp['position']==[-150,-4650,0],ramp
        mouse.click(*pt(0,-3600))
        assert objects()==lowered
        click('#undo')
        assert objects()==base
        click('#redo')
        assert objects()==lowered
        # Let go in the middle of the street it goes to the nearest kerb, by a
        # press as well as by a drag, and one undo step brings it back. Here the
        # other side has no kerb, its sidewalk is flush with the street.
        click('#pointer')
        def across():
            there=objects()
            assert there[:-1]==lowered[:-1]
            assert there[-1]['position']==[135,-4650,0] and there[-1]['rotation']==0,there[-1]
            assert there[-1]['options']['widthMm']==8100
            click('#undo')
            assert objects()==lowered
        for x,y in ((135,264),(1200,-3600)):
            mouse.click(*pt(0,-4650,75))
            assert p.is_hidden('#turnObject') and p.is_hidden('#copy')
            click('#moveHere')
            mouse.click(*pt(x,y))
            assert not p.is_visible('#workspace.aiming') and p.is_hidden('#obstacle')
            if y>0:
                across()
        assert objects()[-1]['position']==[1200,-4650,0]
        click('#undo')
        assert objects()==lowered
        mouse.move(*pt(-150,-4650,75))
        mouse.down()
        mouse.move(*pt(1200,-4650,75),steps=4)
        mouse.move(*pt(135,264,75),steps=4)
        assert not p.locator('#snapGuide [data-curb="invalid"]').count()
        mouse.up()
        across()
        # Legacy standalone ramps still load and can be reattached.
        prior=data()
        prior['objects'][-1]['position']=[135,264,0]
        reopen(prior)
        drag((135,264,75),(-150,-4650,75))
        assert objects()==lowered
        # A site is filled in strips, as large as the drag. A building sits on
        # it, facing -Y towards the first street, with the same frontage after
        # a reload.
        for _ in range(2):
            click('#decrease')
        brush('site')
        drag((-6000,6600),(6000,15600))
        prepared=objects()
        assert len(prepared)==15 and all(o['options']['site'] and o['options']['repeat']==4 for o in prepared[-3:]),prepared[-3:]
        assert [o['position'] for o in prepared[-3:]]==[[0,y,0] for y in (8100,11100,14100)],prepared[-3:]
        click('#build')
        # The drag is projected onto the raised site under the cursor.
        # Use the displayed surface for both corners, just like the ramp above.
        assert prepared[-1]['options'].get('walkHeightMm',150)==150
        drag((-4800,6600,150),(4800,15600,150),False)
        expect_selector('#snapGuide [data-front="180"]')
        mouse.up()
        lot=objects()[-1]
        # One pixel is 30 mm here, a corner may lie on the next line of the grid.
        assert lot['rotation']==180 and lot['options']['widthMm']==9600 and lot['position'][2]==150,lot
        assert all(abs(a-b)<=100 for a,b in zip(lot['position'],(0,12600))),lot
        pick('transit.subway_stairs')
        mouse.click(*pt(0,-5100))
        metro=objects()[-1]
        assert metro['rotation'] in (90,270),metro
        mouse.move(*pt(-6500,-5100))
        p.wait_for_timeout(100)
        p.keyboard.press('r')
        mouse.click(*pt(-6500,-5100))
        # The manually turned 6.6 m flight would protrude into traffic. It moves back to the kerb.
        manual=objects()[-1]
        assert manual['rotation'] in (0,180) and manual['options']['directionLocked'],manual
        assert manual['position'][1]==-6900 and p.is_hidden('#obstacle'),manual
        reopen(data())
        click('#blank')
        pick('road.intersection.four_way')
        click('#pickSettings')
        p.select_option('#lowering','off')
        mouse.click(*pt(0,0))
        click('#fit')
        brush('curb.ramp')
        # From 1.8 m before the bend of 4 m to 1.8 m behind it.
        drag((9400,3600),(3600,9400))
        expect_selector('#draw [data-ground="manual-slope"]')
        state=data()
        cut,=state['objects'][0]['options']['cuts']
        assert cut['i']==0 and cut['lo']<-4700 and cut['hi']>4700,cut
        click('#undo')
        assert not p.locator('#draw [data-ground="manual-slope"]').count()
        click('#redo')
        reopen(state)
        click('#pointer')
        mouse.click(*pt(0,0))
        if not p.is_visible('#clearAllCuts'):
            click('#toggleProperties')
        click('#clearAllCuts')
        assert 'cuts' not in objects()[0]['options']
        assert not errors,errors
        print('PASS',source,'· alignment, free placement, axes, curb validity, strokes, site, frontage, metro, junction, undo, JSON')
    except Exception:
        print(errors,p.inner_text('#hint'),p.inner_text('#obstacle'))
        raise
    finally:
        p.close()


if __name__=='__main__':
    with sync_playwright() as w:
        browser=w.chromium.launch(channel='chrome',headless=True)
        for source in ['index.html','Open-Urban-Atlas.html']:
            run(browser,source)
        browser.close()
