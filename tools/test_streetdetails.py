"""Check the street detail shelf, surface validation and reload in an isolated editor."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source, touch=False):
    viewport = {'width': 390, 'height': 844} if touch else {'width': 1440, 'height': 980}
    p = browser.new_page(viewport=viewport, has_touch=touch, accept_downloads=True)
    p.set_default_timeout(6500)
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    click = p.tap if touch else p.click
    at = p.touchscreen.tap if touch else p.mouse.click

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45)
          const pt=new DOMPoint((a-b)*.8660254,(a+b)/2-z).matrixTransform(n.getScreenCTM())
          return [pt.x,pt.y]
        }""", [x,y,z])

    def tile(code):
        click(f'#tiles [data-code="{code}"]')

    def place(code, *coords):
        p.evaluate('code=>pickAsset(code)',code)
        at(*point(*coords))

    def save():
        click('#save')
        with p.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def load(data):
        click('#blank')
        p.set_input_files('#sceneFile',dict(name='test.json',mimeType='application/json',
                                           buffer=json.dumps(data).encode()))
        p.wait_for_selector('#draw .unit',state='attached')
        assert save()['objects'] == data['objects']

    try:
        p.goto(source if source.startswith('http') else (ROOT/source).as_uri(),wait_until='networkidle')
        click('#blank')
        if not touch:
            click('#snap')
            for code in ['sidewalk.tactile.dot','sidewalk.tactile.line','sidewalk.border',
                         'drainage.curb_opening','drainage.inlet','road.lane.bus','crossing.raised_deck',
                         'crossing.zebra','micro_detail.paving_crack','micro_detail.patch','micro_detail.stain',
                         'micro_detail.fastener']:
                place(code,0,0)
                assert p.is_visible('#obstacle') and not p.locator('#draw .unit').count(),code
            click('#snap')
            click('#blank')
        tile('road.straight')
        at(*point(0,0))
        click('#pointer')
        at(*point(0,0))
        click('#addDetail')
        assert p.is_visible('#endDetails') and p.is_hidden('#query')
        tile('road.lane.bus')
        at(*point(0,1900))
        click('#finishPick')
        assert p.is_visible('#query') and not p.locator('#tiles [data-code="road.lane.bus"]').count()
        scene = save()
        road, lane = scene['objects']
        assert lane['options']['mount']['id']==road['instanceId']
        assert lane['options']['widthMm']==7200
        assert p.locator('#draw [data-ground="bus-symbol"]').count()>=3
        load(scene)
        at(*point(0,-1800))
        click('#turnObject')
        moved = save()['objects']
        assert moved[0]['rotation']==90 and moved[1]['rotation']==(lane['rotation']+90)%360
        click('#undo')
        assert save()['objects']==scene['objects']
        print('PASS',source,viewport['width'],'surface details, bus lane, follow, undo and reload')
        if touch:
            return

        # A raised slab exposes one actual roadside curb. A hole belongs on
        # that side, not at the back or in the middle of the road.
        click('#pointer')
        place('sidewalk.paving',0,-5100)
        click('#pointer')
        at(*point(0,-5100,150))
        click('#addDetail')
        tile('drainage.curb_opening')
        at(*point(0,-6400,150))
        assert p.is_visible('#obstacle') and len(save()['objects'])==3
        at(*point(0,-3730,150))
        edge=save()
        assert len(edge['objects'])==4, (edge['objects'],p.inner_text('#obstacle'))
        assert edge['objects'][3]['options']['mount']['id']==edge['objects'][2]['instanceId']
        load(edge)
        place('curb.ramp',0,-3600)
        assert p.is_visible('#obstacle'),p.inner_text('#hint')
        assert save()['objects']==edge['objects']

        click('#blank')
        place('sidewalk.paving',0,0)
        place('sidewalk.paving',3000,0)
        p.evaluate("pickAsset('sidewalk.tactile.line')")
        mouse=p.mouse
        def drag(end):
            mouse.move(*point(-600,0,150))
            mouse.down()
            mouse.move(*point(end,0,150),steps=10)
            mouse.up()
        drag(5400)
        assert len(save()['objects'])==2
        drag(3600)
        path=save()
        first,second,*tiles=path['objects']
        assert len(tiles)==8,tiles
        assert all(t['options']['mount']['id']==(first if t['position'][0]<1500 else second)['instanceId']
                   for t in tiles)
        load(path)
        at(*point(-600,-1000,150))
        p.keyboard.press('Delete')
        remaining=save()['objects']
        assert [o['instanceId'] for o in remaining]==[second['instanceId']]+[
            t['instanceId'] for t in tiles if t['position'][0]>1500]
        click('#undo')
        assert save()['objects']==path['objects']
        # The previous editor could save a six-metre pavement as one object.
        # Separate its cells and verify that its right-hand detail stays put.
        strip={**first,'position':[0,0,0],'options':{'repeat':2,'walkHeightMm':150}}
        load({**path,'objects':[strip]})
        place('sidewalk.tactile.dot',1500,0,150)
        click('#pointer')
        before=save()
        at(*point(-1500,0,150))
        click('#splitGround')
        left,right,detail=save()['objects']
        assert detail['position']==before['objects'][-1]['position']
        assert detail['options']['mount']['id']==right['instanceId']!=left['instanceId']
        click('#undo')
        assert save()['objects']==before['objects']
        print('PASS',source,'edge constraints, tactile rollback and support-specific deletion')
    finally:
        p.close()
        assert not errors,errors


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        try:
            for url in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
                for mobile in (False,True):
                    check(browser,url,mobile)
        finally:
            browser.close()
