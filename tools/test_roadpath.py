"""Exercise the real road tool on the web, local and self-contained editor."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


def check(browser, source):
    p=browser.new_page(viewport={'width':1540,'height':1024},accept_downloads=True)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(8000)
    p.goto(source if source.startswith('http') else (ROOT/source).as_uri(),timeout=35000)
    click,mouse=p.click,p.mouse

    def brush(code):
        click('[data-brush="'+code+'"]')
        if code=='sidewalk.paving':
            click('#paveLine')
        if p.is_visible('#exitInspect'):
            click('#exitInspect')

    def pt(x,y):
        return p.locator('#world').evaluate('''(n,[x,y])=>{
          const [a,b]=Recipes.rot([x,y],parseInt(document.getElementById('degrees').textContent)-45)
          const q=new DOMPoint(.8660254*(a-b),(a+b)*.5).matrixTransform(n.getScreenCTM())
          return [q.x,q.y]
        }''',[x,y])

    def draw(*points,cancel=False):
        mouse.move(*pt(*points[0]))
        mouse.down()
        for pair in points[1:]:
            mouse.move(*pt(*pair),steps=7)
        if cancel:
            p.keyboard.press('Escape')
        mouse.up()

    def capture(ext='json'):
        click('#save')
        with p.expect_download() as result:
            click('#'+ext+'Out')
        payload=result.value.path().read_bytes()
        if ext=='json':
            return json.loads(payload)
        return payload

    def reset():
        click('#blank')
        for i in range(3):
            click('#decrease')

    def count(tag):
        return p.locator(f'#draw [data-ground="{tag}"]').count()

    try:
        reset()
        brush('road.straight')
        path=[(-10400,-5200),(4000,-5200),(4000,9200)]
        draw(*path,cancel=True)
        assert not capture()['objects']
        draw(*path)
        roads=capture()['objects']
        assert len(roads)==2 and count('road-bend')==2 and count('center-curve')==4
        assert [r['rotation'] for r in roads]==[0,90]
        click('#undo')
        assert not capture()['objects']
        click('#redo')
        assert capture()['objects']==roads
        brush('sidewalk.paving')
        draw((-10400,-100),(-1100,-100),(-1100,9200))
        click('#pointer')
        scene=capture()
        tiles=scene['objects'][2:]
        assert len(tiles)==7 and tiles[3]['position']==[-1100,-100,0],tiles
        assert count('curved-curb')>=3
        assert b'curved-curb' in capture('svg')
        click('#blank')
        p.set_input_files('#sceneFile',{'name':'corner.json','mimeType':'application/json','buffer':json.dumps(scene).encode()})
        p.wait_for_selector('#draw [data-ground="road-bend"]')
        assert capture()['objects']==scene['objects']
        for angle in (135,225,315,45):
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            assert count('road-bend')==2 and count('curved-curb')>=3
            assert not p.locator('#draw [points*="NaN"],#draw [d*="NaN"]').count()

        # A near miss at the last corner used to leave a short third arm
        # and erase the outer curve. Try one gesture and separate strokes.
        for strokes in (
            [[(-9400,-9400),(9400,-9400),(9400,9400),(-8400,9300),(-8400,-10500)]],
            [[(-9400,-9400),(9400,-9400),(9400,9400)],
             [(9100,9100),(-9300,9100)],[(-9000,9200),(-9000,-8900)]],
        ):
            reset()
            for points in strokes:
                brush('road.straight')
                draw(*points)
            assert count('road-bend')==8 and count('center-curve')==16
            assert count('road-return')==0
            loop=capture()['objects']
            click('#undo')
            assert count('road-bend')<8
            click('#redo')
            assert capture()['objects']==loop and count('road-bend')==8

        # One tee, then extend the same stem through the joint. A repeated
        # stroke over existing asphalt must not add objects or undo entries.
        reset()
        brush('road.straight')
        draw((-14400,0),(14400,0))
        brush('road.straight')
        draw((0,-14400),(0,0))
        tee=capture()['objects']
        assert len(tee)==2 and count('road-return')==4,tee
        assert p.is_visible('#junctionTools [data-lower=all]')
        assert p.is_hidden('#junctionTools [data-cross-mode=scramble]')
        click('#junctionTools [data-lower=all]')
        assert p.locator('#highlight [data-corner]').count()==2
        click('#undo')
        assert capture()['objects']==tee
        brush('road.straight')
        draw((0,0),(0,14400))
        cross=capture()['objects']
        assert len(cross)==2 and count('road-return')==8,cross
        assert cross[1]['instanceId']==tee[1]['instanceId']
        assert p.evaluate('objects=>AtlasAnalysis.build({...ATLAS.scene,objects}).edges.some(e=>e.type==="connected")',cross)
        click('#junctionTools [data-cross-mode=scramble]')
        assert count('scramble')==1 and p.locator('#highlight [data-corner]').count()==4
        marked=capture()['objects']
        assert p.evaluate('''objects=>{
          const graph=AtlasAnalysis.build({...ATLAS.scene,objects})
          return graph.edges.filter(e=>e.type==='over-road'&&e.a.endsWith('/scramble')).length===2
        }''',marked)
        click('#undo')
        assert capture()['objects']==cross and not count('scramble')
        brush('road.straight')
        draw((0,-14400),(0,14400))
        assert capture()['objects']==cross
        click('#undo')
        assert capture()['objects']==tee
        click('#redo')
        assert capture()['objects']==cross
        click('#pointer')
        mouse.click(*pt(0,12500))
        if not p.is_visible('#roadClass'):
            click('#toggleProperties')
        p.select_option('#roadClass','major')
        assert '검토' in p.inner_text('#inspector')
        assert '14.4 m' in p.inner_text('#inspector')
        p.select_option('#roadClass','collector')
        assert '10 m' in p.inner_text('#inspector') and '검토' not in p.inner_text('#inspector')
        assert any(r['options'].get('roadClass')=='collector' for r in capture()['objects'])

        # Fold back in the same drag. The two parallel legs are only 4 m
        # apart on a 7.2 m road. Dropping must keep the tool ready to retry.
        reset()
        brush('road.straight')
        tight=[(-10000,-3000),(10000,-3000),(10000,1000),(-10000,1000)]
        draw(*tight)
        assert '겹쳐요' in p.inner_text('#obstacle')
        assert not capture()['objects']
        mouse.move(*pt(*tight[0]))
        mouse.down()
        for pair in tight[1:]:
            mouse.move(*pt(*pair),steps=10)
        p.wait_for_selector('#snapGuide polygon',state='attached')
        assert '겹쳐요' in p.inner_text('#obstacle')
        # Backtrack to the last corner before releasing, increase the
        # spacing, then complete the same U without lifting the pointer.
        for pair in [tight[-2],(10000,6400),(-10000,6400)]:
            mouse.move(*pt(*pair),steps=10)
        mouse.up()
        assert p.is_hidden('#obstacle') and not p.locator('#snapGuide polygon').count()
        corrected=capture()['objects']
        assert len(corrected)==3 and count('road-bend')==4
        click('#undo')
        assert not capture()['objects']
        click('#redo')
        assert capture()['objects']==corrected

        # A perpendicular road could previously hide both tiles in a
        # sidewalk group, leaving them in the export but unselectable.
        for n in (1500,6000):
            reset()
            click('#startWalk')
            click('#paveArea')
            draw((-n,0),(n,0))
            walk=capture()['objects']
            assert len(walk)==(2 if n==1500 else 5)
            click('[data-next=road]')
            draw((0,-8500),(0,8500))
            if n==1500:
                assert '전부 가려' in p.inner_text('#obstacle')
                assert capture()['objects']==walk
                for tile in walk:
                    assert p.locator(f'#draw .unit[data-id="{tile["instanceId"]}"]').count()
                draw((8500,-8500),(8500,8500))
            else:
                # Keep normal partial clipping of the longer group.
                middle=walk[len(walk)//2]
                assert not p.locator(f'#draw .unit[data-id="{middle["instanceId"]}"]').count()
            assert p.is_hidden('#obstacle')
            edited=capture()['objects']
            assert edited[:-1]==walk and edited[-1]['code']=='road.straight'
            click('#undo')
            assert capture()['objects']==walk
            click('#undo')
            assert not capture()['objects']

        reset()
        brush('road.straight')
        p.keyboard.press('r')
        draw(*path)
        assert len(capture()['objects'])==1 and count('road-bend')==0
        assert not errors,errors
        print('PASS',source,'· continuous bends, sidewalk and curb, T / X, class, overlap, undo, cancel, views, reopen, SVG')
    finally:
        if errors:
            print(errors[:3])
        p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome',headless=True)
        for src in ('index.html','Open-Urban-Atlas.html'):
            check(b,src)
        b.close()
