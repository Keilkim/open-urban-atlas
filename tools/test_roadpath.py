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

        # One tee, then extend the same stem through the joint. The same stroke
        # once more lays a second street right beside the one that is there.
        reset()
        brush('road.straight')
        draw((-14400,0),(14400,0))
        brush('road.straight')
        draw((0,-14400),(0,0))
        tee=capture()['objects']
        assert len(tee)==2 and count('road-return')==4,tee
        click('#finishPick')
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
        p.keyboard.press('Escape')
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
        twin=capture()['objects']
        assert len(twin)==3 and twin[:2]==cross,twin
        assert abs(twin[2]['position'][0])==7200 and twin[2]['position'][1]==0 and twin[2]['options']['repeat']==5,twin[2]
        click('#undo')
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
        assert '작아요' in p.inner_text('#inspector')
        assert '14.4 m' in p.inner_text('#inspector')
        p.select_option('#roadClass','collector')
        assert '10 m' in p.inner_text('#inspector') and '작아요' not in p.inner_text('#inspector')
        assert any(r['options'].get('roadClass')=='collector' for r in capture()['objects'])

        # Fold back in the same drag. The two parallel legs are only 4 m
        # apart on a 7.2 m road. The later side moves out until both fit.
        reset()
        brush('road.straight')
        tight=[(-10000,-3000),(10000,-3000),(10000,1000),(-10000,1000)]
        draw(*tight)
        assert p.is_hidden('#obstacle') and not p.locator('#snapGuide polygon').count()
        folded=capture()['objects']
        assert len(folded)==3 and count('road-bend')==4
        assert folded[2]['position'][1]-folded[0]['position'][1]==7200,folded
        click('#undo')
        assert not capture()['objects']
        click('#redo')
        assert capture()['objects']==folded

        # The brush stays armed for the next street and through an undo.
        # Pressing its card again also means one more street.
        reset()
        brush('road.straight')
        draw((-14400,-9000),(9000,-9000))
        draw((-14400,9000),(9000,9000))
        assert len(capture()['objects'])==2
        p.keyboard.press('Control+z')
        brush('road.straight')
        draw((-14400,5000),(9000,5000))
        rows=capture()['objects']
        assert [o['position'][1] for o in rows]==[-9000,5000],rows
        # A slanted stroke without a turn of the hand is one straight street, along
        # the side that it follows further. It ends level with the hand.
        reset()
        brush('road.straight')
        draw((-11000,-9000),(9000,8000))
        slant=capture()['objects']
        assert [o['rotation'] for o in slant]==[0] and not count('road-bend'),slant
        assert slant[0]['position']==[-1000,-9000,0] and slant[0]['options']['lengthMm']==27200,slant
        reset()
        brush('road.straight')
        draw((-9000,-11000),(8000,9000))
        assert [o['rotation']%180 for o in capture()['objects']]==[90]

        # R holds the brush to one direction, then the other, then lets go.
        reset()
        brush('road.straight')
        label=lambda:p.inner_text('#turnPick').strip()
        assert label().endswith('자유'),label()
        turned=[]
        for angle in (0,90):
            p.keyboard.press('r')
            assert not label().endswith('자유')
            draw((-11000,-9000),(9000,8000))
            only=capture()['objects']
            assert len(only)==1 and not count('road-bend'),only
            turned.append(only[0]['rotation']%180)
            click('#undo')
            assert not capture()['objects']
        assert sorted(turned)==[0,90],turned
        p.keyboard.press('r')
        assert label().endswith('자유')
        # A turn of the hand is a turn of the street.
        draw((-11000,-9000),(9000,-9000),(9000,8000))
        assert [o['rotation'] for o in capture()['objects']]==[0,90] and count('road-bend')==2

        # A chosen width stays with the brush, also beside a street of
        # another width and after the brush was put down.
        reset()
        brush('road.straight')
        draw((-14400,-9000),(9000,-9000))
        click('#pickSettings')
        p.select_option('#roadWidth','13200')
        click('#exitInspect')
        draw((-14400,9000),(9000,9000))
        p.keyboard.press('Escape')
        brush('road.straight')
        draw((-3000,-9000),(-3000,3000))
        wide=[o['options'].get('roadWidthMm',7200) for o in capture()['objects']]
        assert wide==[7200,13200,13200],wide

        # Held at the edge of the window the brush pulls the paper along the
        # street, which goes on straight. Starting at the edge does not.
        reset()
        brush('road.straight')
        box=p.locator('#canvas').bounding_box()
        right,middle=box['x']+box['width'],box['y']+box['height']/2
        shift=lambda:p.evaluate("()=>document.querySelector('#world').getScreenCTM().e")
        still=shift()
        mouse.move(right-8,middle)
        mouse.down()
        mouse.move(right-14,middle+6,steps=4)
        p.wait_for_timeout(250)
        assert shift()==still
        p.keyboard.press('Escape')
        mouse.up()
        assert not capture()['objects'] and p.is_visible('#pickTools')
        x,y=pt(0,0)
        mouse.move(x,y)
        mouse.down()
        mouse.move(right-4,y-(right-4-x)*.57735,steps=9)
        p.wait_for_function("x=>document.querySelector('#world').getScreenCTM().e<x-60",arg=still)
        mouse.up()
        long=capture()['objects']
        assert not count('road-bend') and len({(o['rotation'],o['position'][0]) for o in long})==1,long

        # A perpendicular road could previously hide a whole sidewalk,
        # leaving it in the export but unselectable.
        # What the street covers completely now gives way to it.
        for n in (3000,6000):
            reset()
            click('#tiles [data-code="sidewalk.paving"]')
            click('#paveArea')
            draw((-n,0),(n,0))
            walk=capture()['objects']
            assert len(walk)==(2 if n==3000 else 4),walk
            click('#finishPick')
            click('[data-next=road]')
            draw((0,-8500),(0,8500))
            assert p.is_hidden('#obstacle')
            edited=capture()['objects']
            assert edited[-1]['code']=='road.straight' and abs(edited[-1]['position'][0])<=100,edited
            if n==3000:
                # Nothing of the sidewalk would be left to see or to select.
                assert len(edited)==1 and '보도 2칸' in p.inner_text('#hint'),edited
            else:
                # Keep normal partial clipping of the longer group.
                middle=walk[len(walk)//2]
                assert not p.locator(f'#draw .unit[data-id="{middle["instanceId"]}"]').count()
                assert edited[:-1]==walk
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
