"""Exercise min/max handles, single-cell strips and inspector edits in Chrome."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport=dict(width=1366, height=800), accept_downloads=True)
    p.set_default_timeout(7000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    click = p.click

    def center(query):
        return p.locator(query).first.evaluate("""node => {
            const r=node.getBoundingClientRect()
            return [r.x+r.width/2,r.y+r.height/2]
        }""")

    def drag(key, dx, dy):
        x, y = center(f'[data-grip="{key}"][data-side="1"]')
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x+dx, y+dy, steps=5)
        p.evaluate('() => new Promise(requestAnimationFrame)')
        p.wait_for_selector('#readout')
        text = p.inner_text('#readout')
        p.mouse.up()
        return text

    def load(*items):
        click('#blank')
        scene = p.evaluate("""items => ({...ATLAS.scene, view:45, sceneId:'SC-LOCAL',
            objects:items.map(([code,options,x=0,y=0],i)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create('sample'+i,code,x,y,0,0,options),version,sha256}
            })})""", items)
        p.set_input_files('#sceneFile', dict(name='test.json', mimeType='application/json',
                                             buffer=json.dumps(scene).encode()))
        p.wait_for_selector('#draw .unit')
        p.mouse.click(*center('#draw [data-id="sample0"]'))

    def save():
        click('#save')
        with p.expect_download() as d:
            click('#jsonOut')
        return json.loads(d.value.path().read_bytes())['objects']

    def fill(selector, value):
        field = p.locator(selector)
        field.fill(str(value))
        field.blur()
        return float(field.input_value())

    try:
        p.goto(source if source.startswith('http') else (ROOT/source).as_uri())
        # Exercise both ends of every available grip, including all rotations,
        # building variants, off-grid measurements and a user drawing with a
        # protected band. The fixed endpoint must stay fixed even at a limit.
        total = p.evaluate("""() => {
          const H=AtlasHandles, R=Recipes, D=AtlasDrawing
          const cases=Object.keys(ATLAS.items).map(c=>[c,{}])
          for(const type of Object.keys(AtlasLots.types))
            cases.push([AtlasLots.types[type].code,AtlasLots.preset(type)])
          cases.push(['road.straight',{lengthMm:10321}],
            ['sidewalk.tactile.line',{repeat:5}],
            ['drawing.1',{widthMm:2000,depthMm:400,heightMm:3000},
             {stretch:{axis:'x',startMm:400,endMm:1800,baseMm:2000}}])
          let count=0
          for(const [code,o,model] of cases)for(const turn of [0,90,180,270]){
            const item=R.create('one',code,50,90,turn,0,o)
            const spans=H.spans(item,model,3)
            if(code==='vehicle.bus'&&spans.length)throw Error('Fixed vehicle has grips')
            for(const info of spans)for(const sign of info.axis===2?[1]:[-1,1]){
              const {key,axis}=info
              const still=H.resized(item,info,sign,0,0)
              if(H.measure(still,info).length!==info.length)throw Error(code+' zero travel')
              for(const dir of [-1,1]){
                const next=H.resized(item,info,sign,dir*sign*1e6,-dir*1e6)
                const measured=H.measure(next,info)
                const want=dir<0?info.values?.[0]??info.min:info.values?.at(-1)??info.max
                const actual=key==='floors'?next.options.floors:measured.length
                if(actual!==want)throw Error([code,key,actual,want])
                const shift=axis===2||info.centered?0:sign*(want-info.length)/2
                const delta=R.rot([shift,0],turn+axis*90)
                if(next.position.some((v,i)=>v!==item.position[i]+delta[i]))
                  throw Error(code+' '+key+' fixed end moved')
                if(model)D.sizes(model,next.options)
                if(o.buildingType)AtlasLots.read(code,next.options)
                if(AtlasAvenue.isTree(code))AtlasAvenue.read(code,next.options)
                AtlasGround.read(code,next.options)
                count++
              }
            }
          }
          return count
        }""")
        assert total > 400, total
        load(('sidewalk.tactile.dot', {'repeat': 2}))
        before = save()
        assert '최소' in drag('repeat', -100, -58)
        cell, = save()
        assert cell['options']['repeat'] == 1 and cell['position'] == [-300, 0, 0]
        assert not p.locator('[data-grip="repeat"]').count()
        click('#undo')
        assert save() == before

        load(('sidewalk.paving', {'repeat': 1}), ('sidewalk.paving', {'repeat': 1}, 3000))
        before = save()
        drag('repeat', 89, 51)
        assert p.is_visible('#obstacle') and save() == before
        click('#toggleProperties')
        # A typed length grows at the free end. The one beside the other cell stays.
        click('#widen')
        grown, beside = save()
        assert p.is_hidden('#obstacle') and beside == before[1]
        assert grown['options']['repeat'] == 2 and grown['position'] == [-1500, 0, 0]
        load(*[('sidewalk.paving', {'repeat': 1}, x) for x in (0, 3000, -3000)])
        before = save()
        assert p.is_visible('#widen')
        click('#widen')
        assert p.is_visible('#obstacle') and save() == before
        click('#toggleProperties')

        load(('landscape.tree', {}))
        before = save()
        drag('heightMm', 50, 0)
        assert save() == before
        assert '최대' in drag('heightMm', 0, -430)
        assert save()[0]['options']['heightMm'] == 15000
        assert '최소' in drag('heightMm', 0, 500)
        assert save()[0]['options']['heightMm'] == 3000

        load(('curb.ramp', {'widthMm': 1800}))
        click('#toggleProperties')
        for value in (86400, 600):
            p.select_option('#rampWidth', str(value))
            assert save()[0]['options']['widthMm'] == value
        click('#toggleProperties')
        # This six-metre curb leaves 2.7 m to the right of the centre.
        # A one-ended stretch keeps its left endpoint fixed at -600 mm.
        load(('curb.ramp', {'widthMm': 1800}, 300, -4650),
             ('road.straight', {}), ('sidewalk.paving', {'repeat': 2}, 0, -5100))
        assert p.eval_on_selector('#rampWidth', 'n=>n.lastElementChild.value') == '5400'
        assert '최대' in drag('widthMm', 300, 172)
        ramp = save()[0]
        assert ramp['options']['widthMm'] == 3600 and ramp['position'] == [1200, -4650, 0]

        click('#blank')
        p.evaluate("pickAsset('crossing.zebra')")
        click('#pickSettings')
        # From 4.2 m down to 2.4 m.
        for _ in range(3):
            assert not p.is_disabled('#narrow')
            click('#narrow')
        assert p.is_disabled('#narrow') and not p.locator('#signals').count()
        for _ in range(16):
            click('#widen')
        assert p.is_disabled('#widen')
        assert '12 m' in p.inner_text('#inspector .sizeRow')

        load(('road.island', {}))
        drag('widthMm', 90, 52)
        drag('depthMm', -30, 17)
        island, = save()
        assert island['options']['widthMm'] > 4200 and island['options']['depthMm'] > 1800
        click('#toggleProperties')
        assert fill('[data-island=widthMm]', 8.6) == 8.6
        assert fill('[data-island=depthMm]', 2.3) == 2.3
        sized, = save()
        assert sized['options'] == {'widthMm': 8600, 'depthMm': 2300}
        click('#undo')
        assert save()[0]['options']['depthMm'] == island['options']['depthMm']
        click('#redo')
        assert save() == [sized]

        click('#blank')
        click('#build')
        click('#pickSettings')
        click('details:has(#lotWidth) > summary')
        assert fill('#lotWidth', 6.025) == 6
        assert p.is_visible('#lotDepth')
        assert fill('#lotWidth', 24) == 24
        # The nearest possible number, and a sentence instead of a refusal.
        assert fill('#lotWidth', 25) == 24 and p.is_hidden('#obstacle')
        assert '24 m까지예요' in p.inner_text('#hint'), p.inner_text('#hint')
        assert fill('#lotDepth', 5) == 5
        assert fill('#lotFloors', 7) == 7
        assert fill('#lotFloors', 4.4) == 4 and p.is_hidden('#obstacle')
        assert p.inner_text('#hint') == '층수를 4층으로 바꿨어요.', p.inner_text('#hint')

        # A building that was enlarged after placement can require a scale
        # smaller than the initial zoom limit. A zoom-in must remain one step.
        click('#blank')
        click('#build')
        points = p.eval_on_selector('#world', """n=>[-1,1].map(sign=>{
            const pt=new DOMPoint(sign*300*.8660254,sign*4650).matrixTransform(n.getScreenCTM())
            return [pt.x,pt.y]
        })""")
        p.mouse.move(*points[0])
        p.mouse.down()
        p.mouse.move(*points[1], steps=6)
        p.mouse.up()
        click('#finishPick')
        if not p.is_visible('#buildingType'):
            click('#toggleProperties')
        p.select_option('#buildingType', 'complex')
        if not p.is_visible('#lotWidth'):
            click('details:has(#lotWidth) > summary')
        for selector, limit in (('#lotWidth', 108), ('#lotDepth', 80), ('#lotFloors', 24)):
            assert fill(selector, limit) == limit
        click('#toggleProperties')
        def scale():
            return p.eval_on_selector('#world', 'n=>n.getScreenCTM().a')
        initial = scale()
        click('#increase')
        assert initial < scale() < 1.5 * initial
        p.set_viewport_size(dict(width=320, height=568))
        click('#fit')
        p.wait_for_function("""() => {
            const grips=Array.from(document.querySelectorAll('#highlight [data-grip]'))
            return grips.length===5&&grips.every(n=>{
                const r=n.getBoundingClientRect()
                return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })
        }""")
        assert not errors, errors
        print('PASS', source, total, 'grip limits, fixed edges, tactile minimum, paving overlap, size fields and phone grips')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, entry)
        chrome.close()
