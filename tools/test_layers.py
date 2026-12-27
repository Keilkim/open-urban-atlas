"""Layer order, variable height, palette and vector handles in both offline editors."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport={'width': 1440, 'height': 970}, accept_downloads=True)
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto((ROOT/source).as_uri())
    click = p.click

    def point(x, y, z=0):
        return p.locator('#world').evaluate("""(n,[x,y,z])=>{
          const [u,v]=Recipes.rot([x,y],parseInt(document.querySelector('#degrees').textContent)-45);
          const pt=new DOMPoint((u-v)*.8660254,(u+v)*.5-z).matrixTransform(n.getScreenCTM());
          return [pt.x,pt.y]
        }""", [x,y,z])

    def place(code,x,y,opts=None):
        p.evaluate('c=>pickAsset(c)',code)
        if opts and p.is_visible('#pickSettings'):
            click('#pickSettings')
        for key,value in (opts or {}).items():
            if key=='roadLength':
                p.fill('#roadLength',str(value))
                p.press('#roadLength','Enter')
            elif key=='repeat':
                for _ in range(value-1):
                    click('#widen')
            else:
                if key == 'edgeLines' and not p.is_visible('#edgeLines'):
                    click('#roadDetails summary')
                p.select_option('#'+key,value=str(value))
        p.mouse.click(*point(x,y))
        click('#pointer')

    def scene():
        click('#save')
        with p.expect_download() as dl:
            click('#jsonOut')
        return json.loads(dl.value.path().read_bytes())

    def count(kind):
        return p.locator(f'#draw [data-ground="{kind}"]').count()

    def select(x,y,z=0):
        click('#pointer')
        p.mouse.click(*point(x,y,z))

    def drag(dx,side=1):
        handle=p.locator(f'#highlight [data-end="{side}"]').bounding_box()
        x,y=handle['x']+handle['width']/2, handle['y']+handle['height']/2
        a,b=point(0,0)
        c,d=point(dx,0)
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x+c-a,y+d-b,steps=8)
        p.mouse.up()

    try:
        assert p.locator('#count, #library h1').count()==0
        assert p.get_attribute('#paletteDirections','aria-label')=='장면 시점'
        # The arrow shaft runs from (4,12) to (21,12) in SVG space.
        # Check the displayed vector in screen coordinates, where Y grows down.
        # It points north, like the N of the dial, once that direction is chosen.
        for angle,direction in [(135,[1,1]),(225,[-1,1]),(315,[-1,-1]),(45,[1,-1])]:
            selector=f'#paletteDirections [data-angle="{angle}"]'
            click('#chooseView')
            vector=p.locator(selector+' svg path').evaluate("""path=>{
              const m=path.getScreenCTM()
              const a=path.getPointAtLength(0).matrixTransform(m)
              const b=path.getPointAtLength(17).matrixTransform(m)
              return [Math.sign(b.x-a.x),Math.sign(b.y-a.y)]
            }""")
            assert vector==direction, (angle,vector)
            click(selector)
            assert p.get_attribute(selector,'aria-pressed')=='true'
            assert p.locator('#paletteDirections [aria-pressed="true"]').count()==1
            assert p.inner_text('#degrees')==str(angle)+'°'
            assert p.evaluate("""()=>{
              const box=n=>n.getBoundingClientRect(),dial=box(document.querySelector('#dial .rim')),n=box(document.querySelector('#dialHand circle'))
              return [n.x+n.width/2-dial.x-dial.width/2,n.y+n.height/2-dial.y-dial.height/2].map(Math.sign)
            }""")==direction
        codes=set(p.evaluate('ATLAS.taxonomy.map(row=>row.code)'))
        trees={'landscape.'+name for name in ('tree','zelkova','ginkgo','plane','cherry','sapling','green_strip')}
        approved = set(p.evaluate("Object.keys(AtlasApproved).map((_,i)=>'community.'+i)"))
        # The manager keeps source parts. Only complete tools belong on the default shelf.
        detail={
            'landscape.tree_support','road.curve','road.lane.bus','sidewalk.corner_cut',
            'sidewalk.driveway','sidewalk.border','sidewalk.tactile.dot','sidewalk.tactile.line',
            'crossing.zebra','crossing.raised_deck','drainage.curb_opening','drainage.inlet',
        }
        detail.update(c for c in codes if c.startswith(('curb.','traffic_control.marking.','micro_detail.'))
                      and c!='curb.ramp')
        detail.update(c for c in codes if c.endswith('_floor'))
        assert detail <= codes
        codes-=detail | set(p.evaluate("ATLAS.taxonomy.filter(o=>AtlasMounts.label(o.code)).map(o=>o.code)"))
        # The entrance of a building site stands beside its fence on the shelf.
        codes.add('street_furniture.construction_gate')
        codes.update(approved)
        basic={'road.straight','sidewalk.paving','road.intersection.four_way','building.commercial',
               'building.villa','landscape.sapling','people.walking'}|approved
        # People are chosen by who they are. The place decides the pose, so poses have no card of their own.
        poses={'people.'+name for name in ('standing','sitting','pram','dog')}
        who={'people.'+name for name in ('walking','senior','children','accompanied_child','family3','family4',
                                         'stroller','dog_walker','wheelchair','running')}
        assert poses|who<=set(p.evaluate('ATLAS.taxonomy.map(row=>row.code)'))
        codes=(codes-poses)|who
        dynamic_count=38+len(approved)
        for value,n in [('dynamic',dynamic_count),('shape',len(who)),
                        ('fixed',len(codes)-dynamic_count-len(who)),('',len(basic))]:
            if p.is_hidden('#motionFilterButton'):
                click('#filterToggle')
            click('#motionFilterButton')
            click(f'#choiceList [data-value="{value}"]')
            assert p.locator('.tile .paletteBadge').count()==n,(value,p.locator('.tile .paletteBadge').count(),n)
            visible=set(p.locator('#tiles .tile').evaluate_all('tiles=>tiles.map(tile=>tile.dataset.code)'))
            assert len(visible)==n
            if value=='dynamic':
                dynamic=visible
                assert (trees|approved|{'road.island','street_furniture.construction_fence','street_furniture.fence',
                        'landscape.hedge','landscape.grass','landscape.mountain','road.lane.bike'})<=dynamic
                assert not any(c.startswith('people.') for c in dynamic),dynamic
            elif value=='shape':
                assert visible==who,visible^who
            else:
                assert visible==(codes-dynamic-who if value else basic),visible^(codes-dynamic-who if value else basic)
        click('#blank')
        place('sidewalk.paving',0,-5100,{'walkHeight':150,'repeat':3})
        place('sidewalk.paving',0,5100,{'walkHeight':0,'repeat':3})
        place('road.straight',0,0,{'edgeLines':'left','roadLength':14.4})
        assert count('curb-top')==1
        assert count('edge-left')>0 and count('edge-right')==0
        place('crossing.assembly',0,1200)
        assert count('slope')==1
        select(0,0)
        assert '턱 15 cm를 차도 높이로 낮춤' in p.inner_text('.landingStatus') and '턱 없음' in p.inner_text('.landingStatus')
        click('#toggleProperties')
        p.select_option('#lowering',value='off')
        assert count('slope')==0
        p.select_option('#lowering',value='auto')
        drag(600)
        assert scene()['objects'][-1]['options']['widthMm']==4800
        click('#undo')
        assert scene()['objects'][-1]['options'].get('widthMm',3000)==4200
        select(0,0)
        click('#remove')
        assert count('slope')==0 and count('curb-top')==1
        place('curb.ramp',0,-4600)
        assert count('slope')==1
        select(0,-4620,75)
        assert p.is_visible('#rampWidth')
        assert not p.is_visible('#walkHeight')
        if p.is_hidden('#used'):
            click('#filterToggle')
        click('#used')
        p.evaluate("window.roadTile=document.querySelector('#tiles [data-code=\"road.straight\"]')")
        assert p.evaluate('!!window.roadTile')
        p.evaluate("window.deckNode=document.querySelector('#draw [data-ground=asphalt]')")
        drag(1200)
        assert p.evaluate("window.deckNode===document.querySelector('#draw [data-ground=asphalt]')")
        assert p.evaluate('window.roadTile.isConnected')
        data=scene()
        assert data['objects'][-1]['options'].get('widthMm',3000)==3000, data['objects'][-1]
        assert data['objects'][-1]['position']==[600,-4650,0]
        select(3600,-5700,150)
        p.select_option('#walkHeight',value='0')
        assert count('slope')==0 and count('curb-top')==0, (count('slope'),count('curb-top'),scene()['objects'])
        assert p.locator('#tiles [data-code="curb.straight.high"]').count()==0
        click('#undo')
        assert count('slope')==1 and count('curb-top')>0
        assert p.locator('#tiles [data-code="curb.straight.high"]').count()==0
        assert p.locator('#tiles [data-code="curb.ramp"]').count()==1
        if p.is_hidden('#used'):
            click('#filterToggle')
        click('#used')
        click('#blank')
        place('road.straight',0,0)
        for angle,side in [(45,1),(135,-1),(225,1),(315,-1)]:
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            select(0,0)
            drag(side*7200,side)
            street=scene()['objects'][0]
            assert street['options']['repeat']==2
            assert street['position']==[side*3600,0,0]
            click('#undo')
            assert scene()['objects'][0]['options'].get('repeat',1)==1
        assert not errors, errors
        print('PASS ·',source,'· filters, 4 directions, pavement first, one-sided ramp, manual override, height change, 3 handle types, undo')
    finally:
        p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        for entry in ['index.html','Open-Urban-Atlas.html']:
            check(browser,entry)
        browser.close()
