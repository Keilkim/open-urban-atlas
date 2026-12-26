"""Exercise real palette, pointer and keyboard input for fixed-size street fixtures."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import sys

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport=dict(width=1366, height=850), accept_downloads=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    click, mouse, press = page.click, page.mouse, page.keyboard.press

    def pt(x,y,z=0):
        return page.locator('#world').evaluate("""(a,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const p=new DOMPoint((u-v)*.8660254,(u+v)/2-z).matrixTransform(a.getScreenCTM())
          return [p.x,p.y]
        }""", [x,y,z])

    def choose(q,code):
        page.fill('#query',q)
        press('Enter')
        assert page.get_attribute('.tile.active','data-code')==code,q

    def drag(a,*points):
        mouse.move(*a)
        mouse.down()
        for b in points:
            mouse.move(*b,steps=10)
        mouse.up()

    def save():
        click('#save')
        with page.expect_download() as d:
            click('#jsonOut')
        return json.loads(d.value.path().read_text())

    def placements():
        return save()['objects']

    def restore(doc):
        click('#blank')
        page.set_input_files('#sceneFile',dict(name='fixtures.json',mimeType='application/json',
                                               buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw .unit', state='attached')
        assert placements()==doc['objects']

    try:
        page.goto(source if source.startswith('http') else (ROOT/source).as_uri(),timeout=40000)
        click('#blank')
        # The rear half of a bike path used to disappear below the asphalt.
        # Verify actual pointer hits on both halves and a single history edit.
        choose('연속 차도','road.straight')
        drag(pt(-17000,0),pt(17000,0))
        choose('자전거 동선','road.lane.bike')
        drag(pt(-9600,-1800),pt(9600,-1800))
        press('Escape')
        # One lane of five pieces, a single object.
        street,*path=placements()
        assert len(path)==1,path
        lane,=path
        assert (lane['code'],lane['rotation'],lane['position'],lane['options']['repeat'])==('road.lane.bike',180,[0,-1800,0],5),lane
        spots=[-9600,-4800,0,4800,9600]
        def symbols():
            assert page.locator('#draw [data-ground="bike-lane"]').count()==5
            for role in ['bike-symbol','bike-arrow']:
                marks=page.locator(f'#draw [data-stroke="{role}"]').evaluate_all(
                    "nodes=>nodes.map(n=>{const b=n.getBoundingClientRect();return [n.closest('.unit').dataset.id,b.x+b.width/2,b.y+b.height/2]})")
                assert {m[0] for m in marks}=={lane['instanceId']},marks
                # On the first piece and then on every fourth.
                near=lambda m:min(spots,key=lambda x:abs(pt(x,-1800)[0]-m[1])+abs(pt(x,-1800)[1]-m[2]))
                assert {near(m) for m in marks}=={-9600,9600},marks
        symbols()
        for x in spots:
            hit=page.evaluate('([x,y])=>document.elementFromPoint(x,y)?.closest("#draw .unit")?.dataset.id',
                              pt(x,-1800))
            assert hit==lane['instanceId'],(hit,x)
        press('Control+z')
        assert placements()==[street]
        press('Control+y')
        assert placements()==[street,*path]
        symbols()
        restore(save())
        symbols()
        # An entrance takes the place of three panels in a fence, and stands nowhere else.
        click('#blank')
        page.fill('#query','공사장')
        fence='street_furniture.construction_fence'
        gate='street_furniture.construction_gate'
        frame='building.construction'
        assert set(page.locator('.tile').evaluate_all('(els)=>els.map(e=>e.dataset.code)'))=={fence,gate,frame}
        choose('공사장 입구',gate)
        mouse.click(*pt(0,9000))
        assert page.is_visible('#obstacle')
        choose('공사장 울타리',fence)
        drag(pt(-9600,3000),pt(9600,3130))
        choose('공사장 입구',gate)
        mouse.click(*pt(0,3000))
        choose('공사중인 건물',frame)
        mouse.click(*pt(0,-3000))
        choose('보행신호기','traffic_control.signal.assembly')
        mouse.click(*pt(0,6500))
        press('Escape')
        site=save()
        rows=site['objects']
        assert [o['code'] for o in rows]==[fence,gate,frame,'traffic_control.signal.assembly']
        assert rows[0]['position']==rows[1]['position']==[0,3000,0] and rows[0]['options']['repeat']==9,rows
        assert rows[1]['options']['mount']=={'id':rows[0]['instanceId'],'x':0},rows
        restore(site)
        click('#blank')
        click('#gridBtn')
        assert page.is_visible('#gridLegend')
        choose('펜스','street_furniture.fence')
        drag(pt(-4100,-9000),pt(-4100,9000))
        fences=placements()
        assert len(fences)==1 and fences[0]['rotation']==90 and fences[0]['options']['repeat']==6,fences
        assert abs(fences[0]['position'][0]+4100)<=100 and abs(fences[0]['position'][1])<=100,fences
        press('Control+z')
        assert not placements()
        press('Control+y')
        assert placements()==fences

        # Loose things come in a straight row at their usual distance, even if
        # the hand drifts. A single one goes along with it. One step to undo.
        for name,code,to,xs in (('볼라드','street_furniture.bollard',(-1300,700),[-6000,-4500,-3000,-1500]),
                                ('가로등','street_furniture.streetlight',(9500,-900),[-6000,9000]),
                                ('정류장 쉘터','transit.bus_stop.shelter',(1000,3000),[1000])):
            click('#blank')
            choose(name,code)
            drag(pt(-6000,0),pt(*to))
            row=placements()
            assert {o['code'] for o in row}=={code} and [o['position'][0] for o in row]==xs,row
            assert {o['position'][1] for o in row}=={0 if len(xs)>1 else 3000},row
            press('Control+z')
            assert not placements()

        # A new end snaps to the row centreline, even after switching snap size.
        click('#blank')
        choose('펜스','street_furniture.fence')
        drag(pt(-3600,0),pt(0,0))
        click('#snapStepButton')
        click('#choiceList [data-value="1200"]')
        mouse.click(*pt(3600,175))
        fences=placements()
        assert [(o['position'],o['options'].get('repeat',1)) for o in fences]==[([-1800,0,0],2),([3600,0,0],1)],fences
        drag(pt(3600,0),pt(-3600,0))
        assert placements()==fences
        click('#pointer')
        mouse.click(*pt(0,0,300))
        for command in ('#moveHere','#copy'):
            if command=='#copy':
                click('#toggleProperties')
            click(command)
            mouse.click(*pt(3600,0))
            assert page.is_visible('#obstacle') and page.is_visible('#cancelMove'),command
            press('Escape')
            assert placements()==fences

        click('#blank')
        choose('선형 점자블록','sidewalk.tactile.line')
        drag(pt(0,0),pt(3000,0))
        assert not placements(), 'A tactile path needs a walking surface'
        page.fill('#query','')
        click('[data-brush="sidewalk.paving"]')
        click('#paveLine')
        drag(pt(-12000,0),pt(12000,0))
        paving=placements()
        assert len(paving)==9
        choose('선형 점자블록','sidewalk.tactile.line')
        mouse.move(*pt(-13200,0,150))
        page.wait_for_selector('#snapGuide [data-module="600"]',state='attached')
        drag(pt(-13200,0,150),pt(13200,0,150))
        path=save()
        blocks=path['objects'][9:]
        assert [o['position'] for o in blocks]==[[x,0,150] for x in range(-13200,13201,600)]
        assert all(o['rotation']==90 and o['code'].endswith('.line') for o in blocks)
        assert [o['options']['mount']['id'] for o in blocks] == [
            tile['instanceId'] for tile in paving for _ in range(5)]
        press('Control+z')
        assert placements()==paving
        press('Control+y')
        assert placements()==path['objects']
        restore(path)

        for view,step in [(45,100),(135,300),(225,600),(315,1200)]:
            click('#blank')
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{view}"]')
            click('#snapStepButton')
            click(f'#choiceList [data-value="{step}"]')
            choose('보도블록','sidewalk.paving')
            click('#paveLine')
            drag(pt(0,0),pt(3000,0),pt(3000,3000),pt(-3000,3000),pt(-3000,0))
            base=placements()
            assert len(base)==6 and all(o['code']=='sidewalk.paving' for o in base),base
            choose('유도블록','sidewalk.tactile.line')
            drag(pt(0,0,150),pt(3600,0,150),pt(3600,2400,150),pt(3600,1200,150))
            cells=placements()[len(base):]
            assert len(cells)==9,(view,cells)
            assert [(o['code'].split('.')[-1],o['rotation']) for o in cells]==(
                [('line',90)]*6+[('dot',0)]+[('line',0)]*2)
            assert cells[-1]['position']==[3600,1200,150]
            mouse.move(*pt(-3600,0,150))
            mouse.down()
            mouse.move(*pt(-3600,3600,150),steps=5)
            press('Escape')
            mouse.up()
            assert placements()==base+cells
            press('Control+z')
            assert placements()==base

        click('#blank')
        click('#chooseView')
        click('#paletteDirections [data-angle="45"]')
        choose('트렌치','drainage.trench')
        drag(pt(0,-3600),pt(0,3600))
        row=placements()
        assert len(row)==1 and row[0]['options']['repeat']==5 and row[0]['rotation']==90,row
        click('#pointer')
        mouse.click(*pt(0,0))
        click('#splitGround')
        assert [o['position'] for o in placements()]==[[0,y,0] for y in range(-3600,3601,1800)]
        press('Control+z')
        assert placements()==row

        # New guards need a tree. A legacy empty guard still accepts one.
        click('#blank')
        choose('가로수 보호대','landscape.tree_guard')
        mouse.click(*pt(0,0))
        assert page.is_visible('#obstacle') and '가로수' in page.inner_text('#obstacle')
        legacy=save()
        assert not legacy['objects']
        legacy['objects']=[page.evaluate("""()=>{
          const code='landscape.tree_guard',{version,sha256}=ATLAS.items[code]
          return {...Recipes.create('guard',code,0,0),version,sha256}
        }""")]
        restore(legacy)
        original=placements()
        assert original==legacy['objects']
        choose('수목 지지대','landscape.sapling')
        mouse.click(*pt(50,0))
        planted=save()
        tree,=planted['objects']
        assert tree['code']=='landscape.sapling' and tree['options']['guard']
        press('Control+z')
        assert placements()==original
        restore(planted)
        # A double click opens the piece of the first click, also where that one had to
        # step off the street. It used to leave a second one right behind it.
        click('#blank')
        choose('연속 차도','road.straight')
        drag(pt(-17000,0),pt(17000,0))
        press('Escape')
        for code in ['street_furniture.fence','street_furniture.construction_fence','landscape.hedge','landscape.green_strip']:
            page.evaluate('code=>pickAsset(code)',code)
            spot=pt(2000,1200)
            mouse.move(spot[0]-5,spot[1])
            mouse.move(*spot)
            mouse.dblclick(*spot)
            street,piece=placements()
            assert piece['code']==code and page.get_attribute('#pointer','aria-pressed')=='true',(code,piece)
            assert page.locator('#highlight').evaluate('n=>n.childElementCount')
            press('Control+z')
            # A click and then a drag from there is one row that begins with that piece.
            page.evaluate('code=>pickAsset(code)',code)
            mouse.click(*spot)
            street,first=placements()
            drag(spot,pt(2000+15000,1200))
            street,kept,*more=placements()
            assert kept==first and more and all(abs(o['position'][1]-first['position'][1])<1 for o in more),(code,first,more)
            press('Escape')
            press('Control+z')
            press('Control+z')
            assert len(placements())==1
        assert not errors,errors
        print('PASS',source,'· 6 fences, end joins, 45 blocks, bends and reverse in four views, undo, split, tree and guard, double clicks beside a street')
    finally:
        page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        for source in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            check(b,source)
        b.close()
