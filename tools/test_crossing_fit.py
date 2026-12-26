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
        # The light stands at the bottom right, where this test clicks beside the street.
        page.click('#closeLight')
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
        page.mouse.click(*point(12000, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        # Grid toggles must not bypass the surface requirement.
        page.click('#snap')
        page.mouse.click(*point(-6500, 0))
        page.wait_for_selector('#obstacle')
        assert len(objects()) == 2
        page.click('#snap')
        # Beside the street, here on its sidewalk, still means the street.
        page.mouse.click(*point(5700, 0))
        page.click('#pointer')
        placed = objects()
        crossing = placed[-1]
        assert crossing['code'] == 'crossing.assembly'
        assert crossing['options']['roadWidthMm'] == 8400 and crossing['rotation'] == 90
        assert crossing['position'] == [0, 0, 0]
        # A hand that leaves the street still leads the crossing along it, up to
        # the end of the street and no farther.
        for hand, y in (((12000, 4400), 4400), ((3000, 19000), 12300)):
            page.mouse.move(*point(0, 0))
            page.mouse.down()
            page.mouse.move(*point(0, 2400), steps=8)
            page.mouse.move(*point(*hand), steps=8)
            page.mouse.up()
            assert page.is_hidden('#obstacle')
            along = objects()
            assert along == placed[:-1] + [{**crossing, 'position': [0, y, 0]}], along
            page.click('#undo')
            assert objects() == placed
        page.click('#undo')
        assert len(objects()) == 2
        page.click('#redo')
        assert objects() == placed
        page.mouse.click(*point(0, 0))
        if not page.is_visible('#copy'):
            page.click('#toggleProperties')
        page.click('#copy')
        # Two crossings of 4.2 m with their posts need more than 6 m between their middles.
        page.mouse.click(*point(12000, -7200))
        copied = objects()
        assert len(copied) == 4 and copied[-1]['position'] == [0, -7200, 0], copied
        assert copied[-1]['options']['roadWidthMm'] == 8400
        page.click('#moveHere')
        page.mouse.click(*point(-10000, 9500))
        assert objects() == copied[:-1] + [{**copied[-1], 'position': [0, 9500, 0]}]
        page.click('#moveHere')
        page.mouse.click(*point(1100, 8000))
        moved = objects()
        assert len(moved) == 4 and moved[-1]['position'] == [0, 8000, 0], moved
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
            assert band['options']['widthMm'] == 9000 and abs(band['position'][1] - 2400) <= 1, band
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
            # Two bands of 4.2 m may touch. One that is put too close to the first goes
            # right beside it. A wider stripe must preserve the last state.
            page.mouse.click(*point(0, 3900))
            two = objects()
            assert len(two) == 3 and two[-1]['code'] == second, two
            assert abs(two[-1]['position'][1] - 4200) < 1 and page.is_hidden('#obstacle'), two[-1]
            page.click('#pointer')
            page.mouse.click(*point(0, 4200))
            if not page.is_visible('#widen'):
                page.click('#toggleProperties')
            page.click('#widen')
            assert '겹쳐' in page.inner_text('#obstacle') and objects() == two
            # Where it stands is the nearest room there is for it.
            page.click('#moveHere')
            page.mouse.click(*point(0, 900))
            assert '지금 있는 자리' in page.inner_text('#hint')
            page.keyboard.press('Escape')
            assert objects() == two
            drag((0, 4200), (0, 8000))
            separated = objects()
            assert abs(separated[-1]['position'][1] - 8000) < 1
            drag((0, 8000), (0, 900))
            assert objects() == two
            # A copy that is put on the original lies beside it, too.
            if not page.is_visible('#copy'):
                page.click('#toggleProperties')
            page.click('#copy')
            page.mouse.click(*point(0, 4600))
            copied = objects()
            assert copied[:-1] == two and copied[-1]['code'] == second, copied
            assert copied[-1]['position'][1] >= 8400-1, copied[-1]
            page.click('#undo')
            assert objects() == two

        # Shortening from one end shifts the host's local origin. Its
        # mounted stripe must not slide onto the fixed kit as a side effect.
        page.click('#blank')
        choose('연속 차도', 'road.straight')
        drag((0, -11500), (0, 11500))
        for code, station in [(kit, 3500), (stripe, 8300)]:
            choose('횡단보도', code)
            page.mouse.click(*point(0, station))
        before = objects()
        assert len(before) == 3
        page.click('#pointer')
        page.mouse.click(*point(0, -3400))
        grip = page.locator('[data-grip="lengthMm"][data-side="1"]').bounding_box()
        page.mouse.move(grip['x'] + grip['width']/2, grip['y'] + grip['height']/2)
        page.mouse.down()
        page.mouse.move(*point(0, 6000), steps=10)
        page.mouse.up()
        assert '겹쳐' in page.inner_text('#obstacle') and objects() == before

        # Two kits can have disjoint stripes and still put a mast on the
        # other automatic landing. Retry farther away, then widen in place.
        page.click('#blank')
        page.click('#tiles [data-code="road.straight"]')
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
        # The second one keeps the room that the masts of both need.
        page.mouse.click(*point(3200, 0))
        page.click('#pointer')
        two = objects()
        assert two[:-1] == one and two[-1]['code'] == kit and two[-1]['position'] == [7200, 0, 0], two[-1]
        page.mouse.click(*point(7100, 0))
        if not page.is_visible('#widen'):
            page.click('#toggleProperties')
        page.click('#widen')
        assert '턱낮춤' in page.inner_text('#obstacle') and objects() == two
        page.click('#undo')
        assert objects() == one

        # Reversing the order of drawing must not let an intersection grow
        # over a valid kit. The kit moves along its street to the new corner.
        choose('연속 차도', 'road.straight')
        drag((0, -16000), (0, 16000))
        assert page.is_hidden('#obstacle') and '횡단보도를 교차로 앞으로' in page.inner_text('#hint')
        crossed = objects()
        kits = [o for o in crossed if o['code'] == kit]
        assert len(kits) == 1 and kits[0]['instanceId'] == one[-1]['instanceId'], crossed
        assert abs(kits[0]['position'][0]) > 3600 + 1500 and kits[0]['position'][1] == one[-1]['position'][1], kits
        page.click('#undo')
        assert objects() == one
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
        page.click('#tiles [data-code="road.straight"]')
        drag((-14400, 0), (14400, 0))
        choose('횡단보도', kit)
        page.mouse.click(*point(0, 0))
        page.click('#pointer')
        one = objects()
        choose('횡단보도', kit)
        page.mouse.click(*point(3200, 0))
        assert objects()[:-1] == one and objects()[-1]['position'] == [7200, 0, 0]
        page.click('#undo')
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

        # In a junction a crossing takes the nearest arm instead of nothing.
        page.click('#blank')
        page.click('#tiles [data-code="road.straight"]')
        drag((-16000, 0), (16000, 0))
        drag((0, -16000), (0, 16000))
        for spot, side in (((2500, 900), 1), ((-5200, 4600), -1)):
            choose('횡단보도', kit)
            page.mouse.click(*point(*spot))
            x, y, _ = objects()[-1]['position']
            assert objects()[-1]['code'] == kit and y == 0 and 5100 < x*side < 14000, (x, y)
            page.click('#undo')
        page.click('#pointer')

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
