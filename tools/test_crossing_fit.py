"""Check crossing placement, feedback and cancelled moves on the actual canvas."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

from portable import build

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source, diagnostics=False):
    page = browser.new_page(viewport=dict(width=1400, height=900), offline=True, accept_downloads=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def point(x, y):
        return page.locator('#world').evaluate("""(n,[x,y])=>{
            const p=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(n.getScreenCTM())
            return [p.x,p.y]
        }""", [x, y])

    def objects():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())['objects']

    def pick_crossing():
        if not page.locator('#tiles [data-code="crossing.assembly"]').count():
            page.click('[data-shelf=road]')
        page.click('#tiles [data-code="crossing.assembly"]')

    def drag(start, end):
        page.mouse.move(*point(*start))
        page.mouse.down()
        page.mouse.move(*point(*end), steps=12)
        page.mouse.up()

    def choose(query, code):
        page.fill('#query', query)
        page.click(f'#tiles [data-code="{code}"]')

    try:
        page.goto(source.as_uri(), timeout=30000)
        page.click('#blank')
        pick_crossing()
        page.mouse.click(*point(0, 0))
        page.wait_for_selector('#obstacle')
        assert '차도' in page.inner_text('#obstacle') and '먼저' in page.inner_text('#obstacle')
        assert not page.locator('#draw .unit').count()
        page.click('#tiles [data-code="sidewalk.paving"]')
        page.locator('#canvas').click()
        pick_crossing()
        page.mouse.move(*point(0, 0))
        page.wait_for_selector('#snapGuide polygon[stroke="#e03238"]')
        page.mouse.click(*point(0, 0))
        page.wait_for_selector('#obstacle')
        assert [o['code'] for o in objects()] == ['sidewalk.paving']
        if diagnostics:
            assert page.evaluate("""AtlasDiagnostics.snapshot(false).events.some(
               e=>!e.edited&&e.issues.some(i=>i.code==='crossing'))""")

        fixture = page.evaluate("""()=>{
            const item=(id,code,x,y,rotation,options)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y,rotation,0,options),version,sha256}
            }
            return {...ATLAS.scene,sceneId:'SC-LOCAL',view:45,objects:[
                item('street','road.straight',0,0,90,{lengthMm:28800,roadWidthMm:8400}),
                item('walk','sidewalk.paving',5700,0,90,{repeat:8})
            ]}
        }""")
        page.set_input_files('#sceneFile', dict(name='street.json', mimeType='application/json',
                                                buffer=json.dumps(fixture).encode()))
        page.wait_for_selector('#draw [data-id=street]')
        pick_crossing()
        assert not page.is_visible('#turnPick')
        page.mouse.click(*point(5700, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        # Grid toggles must not bypass the surface requirement.
        page.click('#snap')
        page.mouse.click(*point(-6500, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        page.click('#snap')
        page.mouse.click(*point(2600, 0))
        page.click('#pointer')
        placed = objects()
        crossing = placed[-1]
        assert crossing['code'] == 'crossing.assembly'
        assert crossing['options']['roadWidthMm'] == 8400 and crossing['rotation'] == 90
        assert crossing['position'] == [0, 0, 0]
        # Passing through a valid location before dropping on a sidewalk
        # must not silently commit the last valid intermediate frame.
        page.mouse.move(*point(0, 0))
        page.mouse.down()
        page.mouse.move(*point(0, 4400), steps=8)
        page.mouse.move(*point(5700, 4400), steps=8)
        page.wait_for_selector('#snapGuide polygon[stroke="#e03238"]')
        page.mouse.up()
        page.wait_for_selector('#obstacle')
        assert objects() == placed
        page.click('#undo')
        assert len(objects()) == 2
        page.click('#redo')
        assert objects() == placed
        page.mouse.click(*point(0, 0))
        if not page.is_visible('#copy'):
            page.click('#toggleProperties')
        page.click('#copy')
        page.mouse.click(*point(5700, -6000))
        page.wait_for_selector('#obstacle')
        page.mouse.click(*point(0, -6000))
        copied = objects()
        assert len(copied) == 4 and copied[-1]['position'] == [0, -6000, 0]
        assert copied[-1]['options']['roadWidthMm'] == 8400
        page.click('#moveHere')
        page.mouse.click(*point(-6500, 7500))
        page.wait_for_selector('#obstacle')
        page.mouse.click(*point(1100, 6000))
        moved = objects()
        assert len(moved) == 4 and moved[-1]['position'] == [0, 6000, 0]
        # A single length edit cannot leave the second kit on empty space.
        page.mouse.click(*point(0, -10000))
        grip = page.locator('[data-grip="lengthMm"][data-side="1"]').bounding_box()
        page.mouse.move(grip['x'] + grip['width']/2, grip['y'] + grip['height']/2)
        page.mouse.down()
        page.mouse.move(*point(0, 3000))
        page.mouse.up()
        assert '횡단보도' in page.inner_text('#obstacle')
        assert objects() == moved
        # The crossing kit, including generated slopes, signals and markings,
        # disappears with its road. The two edits share a single undo entry.
        page.mouse.click(*point(0, -10000))
        page.keyboard.press('Delete')
        assert objects() == [moved[1]]
        assert not page.locator('#draw [data-ground=zebra]').count()
        page.click('#undo')
        assert objects() == moved
        page.click('#redo')
        assert objects() == [moved[1]]
        # Free-standing crossings in an old file still load and can be
        # adjusted in place. New copies continue to require pavement.
        legacy = dict(fixture, objects=[crossing])
        page.set_input_files('#sceneFile', dict(name='old.json', mimeType='application/json',
                                                buffer=json.dumps(legacy).encode()))
        page.wait_for_selector('#draw [data-ground=zebra]')
        assert objects() == [crossing]
        page.mouse.click(*point(0, 0))
        if not page.is_visible('#widen'):
            page.click('#toggleProperties')
        page.click('#widen')
        assert objects()[0]['options']['widthMm'] > crossing['options']['widthMm']
        page.click('#copy')
        page.mouse.click(*point(0, 5000))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 1
        page.keyboard.press('Escape')

        # Reproduce a second tap with a small miss, then try using the other
        # palette item to paint the same crossing. Start with a drawn road.
        kit, stripe = 'crossing.assembly', 'crossing.zebra'
        for code in [kit, stripe]:
            page.click('#blank')
            choose('연속 차도', 'road.straight')
            drag((0, -16500), (0, 16500))
            choose('횡단보도', code)
            drag((0, 0), (0, 4800))
            road, band = objects()
            assert band['options']['widthMm'] == 7800 and abs(band['position'][1] - 2400) <= 1, band
            if code == stripe:
                assert band['options']['mount']['id'] == road['instanceId']
            saved = dict(fixture, objects=[road, band])
            assert page.evaluate('o=>AtlasScene.decode(o).objects[1]', saved) == band
            page.click('#undo')
            assert objects() == [road]
            page.click('#redo')
            assert objects() == [road, band]
        for first, second in [(kit, stripe), (stripe, kit)]:
            page.click('#blank')
            choose('연속 차도', 'road.straight')
            drag((0, -16500), (0, 16500))
            choose('횡단보도', first)
            page.mouse.click(*point(0, 0))
            page.mouse.click(*point(0, -300))
            one = objects()
            assert [o['code'] for o in one] == ['road.straight', first], one
            assert page.is_visible('#moveHere')
            for other, offset in [(first, 600), (second, 0), (second, 600)]:
                choose('횡단보도', other)
                page.mouse.click(*point(0, offset))
                assert page.is_visible('#moveHere') and objects() == one
            choose('횡단보도', second)
            page.mouse.click(*point(0, 2700))
            assert '겹쳐' in page.inner_text('#obstacle') and objects() == one
            # Two 3 m bands may touch. A wider stripe or a move back across
            # the first must preserve the last committed state.
            page.mouse.click(*point(0, 3000))
            two = objects()
            assert len(two) == 3 and two[-1]['code'] == second, two
            page.click('#pointer')
            page.mouse.click(*point(0, 3000))
            if not page.is_visible('#widen'):
                page.click('#toggleProperties')
            page.click('#widen')
            assert '겹쳐' in page.inner_text('#obstacle') and objects() == two
            page.click('#moveHere')
            page.mouse.click(*point(0, 900))
            page.wait_for_selector('#obstacle')
            page.keyboard.press('Escape')
            assert objects() == two
            drag((0, 3000), (0, 6300))
            separated = objects()
            assert abs(separated[-1]['position'][1] - 6300) < 1
            drag((0, 6300), (0, 900))
            assert objects() == separated

        # Shortening from one end shifts the host's local origin. Its
        # mounted stripe must not slide onto the fixed kit as a side effect.
        page.click('#blank')
        choose('연속 차도', 'road.straight')
        drag((0, -11500), (0, 11500))
        for code, station in [(kit, 4000), (stripe, 8300)]:
            choose('횡단보도', code)
            page.mouse.click(*point(0, station))
        before = objects()
        assert len(before) == 3
        page.click('#pointer')
        page.mouse.click(*point(0, -3400))
        grip = page.locator('[data-grip="repeat"][data-side="1"]').bounding_box()
        page.mouse.move(grip['x'] + grip['width']/2, grip['y'] + grip['height']/2)
        page.mouse.down()
        page.mouse.move(*point(0, 6000), steps=10)
        page.mouse.up()
        assert '겹쳐' in page.inner_text('#obstacle') and objects() == before

        # Two kits can have disjoint stripes and still put a mast on the
        # other automatic landing. Retry farther away, then widen in place.
        page.click('#blank')
        page.click('#startRoad')
        for _ in range(3):
            page.click('#decrease')
        drag((-18500, 0), (18000, 0))
        for y in (-5100, 5100):
            choose('보도블록', 'sidewalk.paving')
            drag((-13200, y), (13200, y))
        choose('횡단보도', kit)
        page.mouse.click(*point(0, 0))
        page.click('#pointer')
        one = objects()
        assert one[-1]['code'] == kit
        choose('횡단보도', kit)
        page.mouse.click(*point(3200, 0))
        assert '신호기' in page.inner_text('#obstacle') and objects() == one
        page.mouse.click(*point(6000, 0))
        page.click('#pointer')
        two = objects()
        assert two[:-1] == one and two[-1]['code'] == kit
        page.mouse.click(*point(5900, 0))
        if not page.is_visible('#widen'):
            page.click('#toggleProperties')
        page.click('#widen')
        assert '턱낮춤' in page.inner_text('#obstacle') and objects() == two
        page.click('#undo')
        assert objects() == one

        # Reversing the order of drawing must not let an intersection
        # grow over a valid kit. Moving the branch clear still works.
        choose('연속 차도', 'road.straight')
        drag((0, -16000), (0, 16000))
        assert '횡단보도' in page.inner_text('#obstacle') and objects() == one
        drag((12300, -16000), (12300, 16000))
        joined = objects()
        assert joined[:-1] == one and joined[-1]['code'] == 'road.straight'
        page.click('#undo')
        assert objects() == one
        page.click('#redo')
        assert objects() == joined

        # With sidewalks added last, reserve the mast locations too.
        # Two explicitly unsignalled crossings need no such reservation.
        page.click('#blank')
        page.click('#startRoad')
        drag((-11500, 0), (11500, 0))
        choose('횡단보도', kit)
        page.mouse.click(*point(0, 0))
        page.click('#pointer')
        one = objects()
        choose('횡단보도', kit)
        page.mouse.click(*point(3200, 0))
        assert '신호기' in page.inner_text('#obstacle') and objects() == one
        page.click('#pointer')
        page.mouse.click(*point(0, 0))
        if not page.is_visible('#signals'):
            page.click('#toggleProperties')
        page.uncheck('#signals')
        choose('횡단보도', kit)
        if not page.is_visible('#signals'):
            page.click('#pickSettings')
        page.uncheck('#signals')
        if page.is_visible('#exitInspect'):
            page.click('#exitInspect')
        page.mouse.click(*point(3200, 0))
        unlit = objects()
        assert len(unlit) == 3 and all(o['options']['signals'] is False for o in unlit[1:])

        # Preserve old overlapping crossings until the user edits them.
        duplicate = dict(crossing, instanceId='old-copy', position=[0, 600, 0])
        old = dict(fixture, objects=[fixture['objects'][0], crossing, duplicate])
        page.set_input_files('#sceneFile', dict(name='overlap.json', mimeType='application/json',
                                                buffer=json.dumps(old).encode()))
        page.wait_for_selector('#draw [data-id="old-copy"]')
        assert objects() == old['objects']
        assert not errors, errors
        print('PASS', source.name, 'crossing fit, repeat taps, mixed bands, drag rollback, road removal, undo/redo, legacy')
    finally:
        page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder) / 'diagnostics.html'
        file.write_text(build(diagnostics=True), encoding='utf-8')
        browser = pw.chromium.launch(channel='chrome')
        try:
            check(browser, ROOT / 'index.html')
            check(browser, file, diagnostics=True)
        finally:
            browser.close()
