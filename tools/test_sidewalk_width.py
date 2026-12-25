"""Pull an attached paving stroke and verify both road edges, details and history."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import sys

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport=dict(width=1530, height=960), accept_downloads=True)
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    click, mouse = page.click, page.mouse

    def point(x, y, z=150):
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def drag(start, end, alt=False, cancel=False):
        if alt:
            page.keyboard.down('Alt')
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=7)
        if cancel:
            page.keyboard.press('Escape')
        mouse.up()
        if alt:
            page.keyboard.up('Alt')

    def save():
        click('#save')
        with page.expect_download() as d:
            click('#jsonOut')
        return json.loads(d.value.path().read_bytes())

    def load(doc):
        click('#blank')
        page.set_input_files('#sceneFile',dict(name='bank.json',mimeType='application/json',
                                              buffer=json.dumps(doc).encode()))
        page.wait_for_selector('#draw [data-id="mark"]',state='attached')

    def by_id(doc):
        return {o['instanceId']:o for o in doc['objects']}

    def verify(doc, width, center, north, south):
        row = by_id(doc)
        assert set(row)==set(by_id(initial)),row.keys()
        expected = dict(road=center, stripe=center, mark=center, left=north, inner=south,
                        outer=south+3000, cut=south-450, dot=south, rack=south+3000)
        for key, y in expected.items():
            assert row[key]['position'][1]==y,(key,row[key],expected,page.inner_text('#hint'))
        for key in ['road','stripe','mark']:
            assert row[key]['options']['roadWidthMm']==width,row[key]
        assert row['mark']['options']['mount']['id']=='road'
        assert row['dot']['options']['mount']['id']=='inner'

    try:
        page.goto(source if source.startswith('http') else (ROOT/source).as_uri(),timeout=40000)
        fixture = page.evaluate("""()=>{
          const objects=[]
          function add(id,code,x,y,r=0,z=0,options={}){
            const {version,sha256}=ATLAS.items[code]
            const o={...Recipes.create(id,code,x,y,r,z,options),version,sha256}
            objects.push(o)
            return o
          }
          function mount(id,code,h,p){
            const host=AtlasGround.attach(h,AtlasGround.context(objects))
            const m=AtlasMounts.contact(code,host,p,45,objects,0)
            const options={mount:m}
            const {rotation,position:[x,y,z]}=AtlasMounts.pose(code,m,host,null,options)
            return add(id,code,x,y,rotation,z,options)
          }
          const road=add('road','road.straight',0,0,180,0,{lengthMm:30000,roadWidthMm:7200})
          const tile='sidewalk.paving'
          const inner=add('inner',tile,0,5100,0,0,{repeat:9,pavingGroup:'group'})
          add('outer',tile,0,8100,180,0,{repeat:9,pavingGroup:'group'})
          add('left',tile,0,-5100,0,0,{repeat:9})
          add('stripe',Recipes.crossing,0,0,0,0,{widthMm:3000,signals:true,roadWidthMm:7200})
          add('cut','curb.ramp',7500,4650,180,0,{widthMm:1800})
          add('rack','street_furniture.bike_rack',4400,8100,180,150)
          mount('dot','sidewalk.tactile.dot',inner,[-4800,5100,150])
          mount('mark','crossing.zebra',road,[-9000,0,0])
          return {...ATLAS.scene,sceneId:'SC-LOCAL',objects,view:45}
        }""")
        load(fixture)
        initial = save()
        verify(initial,7200,0,-5100,5100)
        # The ground only moves once it is selected.
        mouse.click(*point(-7200,8100))
        drag((-7200,8100),(-7200,9800))
        wide = save()
        verify(wide,8900,850,-5100,6800)
        click('#undo')
        assert save()['objects']==initial['objects']
        click('#redo')
        assert save()['objects']==wide['objects']
        load(wide)
        assert save()['objects']==wide['objects']
        mouse.click(*point(-7200,9800))
        drag((-7200,9800),(-7200,9100),alt=True)
        narrow = save()
        verify(narrow,7500,850,-4400,6100)
        mouse.click(*point(6200,-4400))
        drag((6200,-4400),(6200,-3900))
        opposite = save()
        verify(opposite,7000,1100,-3900,6100)
        drag((6200,-3900),(6200,-6200),cancel=True)
        assert save()['objects']==opposite['objects']
        click('#snap')
        drag((6200,-3900),(6200,-6500))
        free = by_id(save())
        assert free['road']==by_id(opposite)['road']
        assert abs(free['left']['position'][1]+6500)<2,free['left']
        # An odd 10 cm starting width keeps the kerb on its road grid
        # even if the user pulls past the minimum in symmetric mode.
        click('#snap')
        fixture['objects']=[o for o in fixture['objects'] if o['instanceId'] in ('road','left','mark')]
        left=by_id(fixture)['left']
        left['position'][1]=-4750
        left['options']['walkWidthMm']=2300
        load(fixture)
        click('#pointer')
        mouse.click(*point(5300,-4750))
        grip=page.locator('[data-grip="walkWidthMm"][data-side="1"]')
        x,y=grip.evaluate('e=>{const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]}')
        page.keyboard.down('Alt')
        mouse.move(x,y)
        mouse.down()
        mouse.move(x+54,y-31,steps=4)
        mouse.up()
        page.keyboard.up('Alt')
        row=by_id(save())
        assert row['left']['options']['walkWidthMm']==1900,row
        assert row['left']['position'][1]==-4750
        assert row['road']['options']['roadWidthMm']==7400
        assert row['road']['position'][1]==-100
        assert row['mark']['options']['roadWidthMm']==7400
        assert not errors,errors
        print('PASS',source,'· sidewalk pull on both edges, Alt, grouped fixtures, ramps, crossings, mounts, history and snap-off')
    finally:
        page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            check(browser,entry)
        browser.close()
