"""Exercise local junction and independent ground edits with the actual pointer."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


def run(browser,entry,screenshots=None):
    p=browser.new_page(viewport={'width':1440,'height':970},accept_downloads=True)
    p.set_default_timeout(4300)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    click,mouse=p.click,p.mouse
    p.goto((ROOT/entry).as_uri())

    def point(x,y,z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45)
          const q=new DOMPoint((a-b)*.8660254,(a+b)*.5-z).matrixTransform(n.getScreenCTM())
          return [q.x,q.y]
        }""",[x,y,z])

    def part(kind,i=0,side=None):
        selector=f'#draw [data-part="{kind}"][data-arm="{i}"]'
        if side: selector+=f'[data-side="{side}"]'
        return p.locator(selector).first.evaluate("""n=>{
          const r=n.getBoundingClientRect()
          for(let i=0;i<19;i++)for(let j=0;j<19;j++){
            const f=k=>(k%2?1:-1)*Math.ceil(k/2)/20
            const x=r.left+r.width*(.5+f(j)),y=r.top+r.height*(.5+f(i))
            if(document.elementFromPoint(x,y)?.closest('[data-part]')===n)return [x,y]
          }
          throw Error('Obscured '+n.outerHTML.slice(0,80))
        }""")

    def grip(key):
        box=p.locator(f'[data-grip="{key}"][data-side="1"]').bounding_box()
        return box['x']+box['width']/2,box['y']+box['height']/2

    def drag(start,dx=0,dy=0,pixels=None):
        x,y=start
        a,b=point(0,0)
        c,d=point(dx,dy)
        mouse.move(x,y)
        mouse.down()
        mouse.move(x+c-a,y+(pixels if pixels else d-b),steps=6)
        mouse.up()

    def save():
        click('#save')
        with p.expect_download() as data:
            click('#jsonOut')
        return json.loads(data.value.path().read_bytes())

    def arms():
        return save()['objects'][0]['options'].get('arms',{})

    def choice(key):
        click(f'#partTools [data-choice="{key}"]')

    def choices(*keys):
        assert p.is_visible('#partTools') and p.is_hidden('#restorePart')
        assert not p.locator('#highlight [data-bank]').count()
        assert p.locator('#partTools button').evaluate_all('buttons=>buttons.map(b=>b.dataset.choice)')==list(keys)

    def screenshot(name):
        if screenshots:
            p.screenshot(path=screenshots/(name+'.png'))

    try:
        # The example as it was: crossings from corner to corner and tighter bends.
        state=save()
        options=state['objects'][0]['options']
        assert options['crossingMode']=='standard' and options.pop('cornerRadiusMm')==4000,options
        options['crossingMode']='scramble'
        p.set_input_files('#sceneFile',{'name':'junction.json','mimeType':'application/json','buffer':json.dumps(state).encode()})
        p.wait_for_selector('#draw [data-part=diagonal]')
        mouse.click(*part('walk'))
        choices('enabled')
        screenshot('crossing-edit')
        drag(grip('widthMm'),600)
        assert arms()=={'0':{'widthMm':3600,'setbackMm':6300}},arms()
        click('#undo')
        mouse.click(*part('walk'))
        p.keyboard.down('Alt')
        drag(grip('widthMm'),300)
        p.keyboard.up('Alt')
        assert arms()=={'0':{'widthMm':3600}},arms()
        drag(part('walk'),1200)
        assert arms()=={'0':{'widthMm':3600,'setbackMm':7200}},arms()
        mouse.click(*part('ramp',0,-1))
        choices('slope')
        assert '횡단' not in p.inner_text('#partTools')
        drag(grip('widthAMm'),-300)
        assert arms()['0']['setbackAMm']==7050 and arms()['0']['widthAMm']==3300
        click('#undo')
        mouse.click(*part('ramp',0,-1))
        p.keyboard.down('Alt')
        drag(grip('widthAMm'),-300)
        p.keyboard.up('Alt')
        assert arms()['0']['widthAMm']==3000
        drag(part('ramp',0,-1),1250)
        moved=arms()['0']
        assert abs(moved['setbackAMm']-8450)<5 and moved['setbackMm']==7200,moved
        choices('slope','follow')
        mouse.click(*part('walk'))
        choice('enabled')
        assert p.locator('#draw [data-part=ramp][data-arm="0"][data-side="-1"]').count()==1
        choice('enabled')
        mouse.click(*part('ramp',0,-1))
        choice('follow')
        assert 'setbackAMm' not in arms()['0']
        choice('slope')
        assert p.locator('#draw [data-part=ramp][data-arm="0"]').count()==1
        assert p.locator('#draw [data-part=ramp]').count()==7
        p.keyboard.press('Escape')
        assert p.is_hidden('#partTools') and p.is_visible('#restorePart')
        p.select_option('#restorePart',label='1번 A 턱낮춤')
        assert p.locator('#draw [data-part=ramp]').count()==8
        click('#undo')
        assert p.locator('#draw [data-part=ramp]').count()==7
        mouse.click(*part('paving',2))
        choices('height')
        drag(grip('walkHeightMm'),pixels=44)
        state=save()
        assert state['objects'][0]['options']['arms']['2']['walkHeightMm']==0
        assert p.locator('#draw [data-part="ramp"]').count()==5
        click('#pointer')
        mouse.click(*part('walk',3))
        p.keyboard.press('Delete')
        assert p.locator('#draw [data-part=walk]').count()==3 and arms()['3']['enabled']==False
        choice('enabled')
        assert p.locator('#draw [data-part=walk]').count()==4
        click('#pointer')
        mouse.click(*part('diagonalRamp',0))
        choices('lowerD')
        assert '횡단' not in p.inner_text('#partTools')
        mouse.click(*part('diagonal',0))
        choices('diagonalEnabled')
        choice('diagonalEnabled')
        assert p.locator('#draw [data-part=diagonal]').count()==1
        state=save()
        click('#blank')
        p.set_input_files('#sceneFile',{'name':'corner.json','mimeType':'application/json','buffer':json.dumps(state).encode()})
        p.wait_for_selector('#draw [data-part=walk]')
        assert save()['objects']==state['objects']
        click('#blank')
        p.set_input_files('#sceneFile',ROOT/'scenes/layers.json')
        p.wait_for_selector('[data-id=layer-4]')
        base=save()['objects']
        mouse.click(*point(-3300,-4650,75))
        choices('detach')
        drag(grip('widthMm'),600)
        split=save()['objects']
        assert len(split)==len(base)+1 and split[-1]['code']=='curb.ramp'
        assert split[-1]['options']['widthMm']==3600 and split[3]['options']['lowering']=='off',split[-1]
        assert split[3]['position']==base[3]['position']
        click('#undo')
        assert save()['objects']==base
        mouse.click(*point(0,-5700,150))
        click('#splitGround')
        tiles=save()['objects']
        assert len(tiles)==len(base)+6 and all(t['options']['repeat']==1 for t in tiles[:7])
        assert p.locator('#draw [data-ground=slope]').count()==2
        click('#undo')
        assert save()['objects']==base
        click('#blank')
        click('#tiles [data-code="road.straight"]')
        mouse.click(*point(0,0))
        p.fill('#query','횡단보도 단품')
        click('#tiles [data-code="crossing.zebra"]')
        mouse.click(*point(0,1500))
        click('#pointer')
        assert p.locator('#draw [data-ground=zebra]').count()>2
        assert not p.locator('#draw [data-ground="slope"],#draw [data-ground="stop"]').count()
        mouse.click(*point(0,0))
        drag(grip('widthMm'),600)
        road,stripe=save()['objects']
        assert stripe['options']['mount']['id']==road['instanceId'],stripe
        assert stripe['code']=='crossing.zebra' and stripe['options']['widthMm']==4800
        assert stripe['position']==[300,0,0],stripe
        click('#blank')
        for q,code in [('보도블럭','sidewalk.paving'),('턱 낮춤','curb.ramp')]:
            p.fill('#query',q)
            click(f'#tiles [data-code="{code}"]')
            mouse.click(*point(0,0 if code=='sidewalk.paving' else 1500))
        click('#pointer')
        assert save()['objects'][1]['position']==[0,450,0]
        assert p.locator('#draw [data-ground="slope"]').count()==1
        assert not errors,errors
        print('PASS',entry,'· separate arm, ramp, pavement, diagonal, restore, detach, split, stripe and standalone paving edge')
    except Exception:
        screenshot('part-error')
        print(errors,p.inner_text('#hint'),p.inner_text('#objectTools'))
        raise
    finally:
        p.close()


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
