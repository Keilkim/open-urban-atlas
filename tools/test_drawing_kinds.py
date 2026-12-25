"""Exercise actual stored spaces, map outlines, height changes and undo, offline."""
import json
import sys
from playwright.sync_api import expect, sync_playwright
from studio import centre, details, drag, field, model, ready, step
from studio import save as export
from test_map_controls import save
from test_map_sites import block, world
from test_mapimport import ROOT, download, upload

PLAN = {'color': '#94bb79', 'details': [
    {'x': 0, 'y': .35, 'w': 1, 'h': .24, 'color': '#f4dbaf'},
    {'x': .38, 'y': 0, 'w': .18, 'h': 1, 'color': '#f4dbaf'},
    {'x': .32, 'y': .27, 'w': .3, 'h': .4, 'color': '#ddc9b7'},
    {'x': .35, 'y': .32, 'w': .24, 'h': .3, 'color': '#65b8ca'}]}
MODEL = {'format': 'open-urban-atlas.facility', 'schemaVersion': 1,
         'drawing': {'nameKo': '물빛 정원', 'widthMm': 12000, 'depthMm': 9000, 'heightMm': 100,
                     'profile': [[0, 0], [1, 0], [1, 1], [0, 1]], 'color': '#94bb79',
                     'details': [], 'faces': {'top': PLAN}}}


def point(p, x, y, z=0):
    return p.locator('#world').evaluate("""(n,[x,y,z])=>{
        const q=new DOMPoint((x-y)*.8660254,(x+y)*.5-z).matrixTransform(n.getScreenCTM())
        return [q.x,q.y]
    }""", [x, y, z])


def samples(p):
    for kind in ['facility', 'building', 'space']:
        p.click('#newDrawing')
        # Looking at an example is not work of one's own: nothing is offered again.
        expect(p.locator('#drawingStart')).to_be_visible()
        expect(p.locator('#drawingDraft')).to_be_hidden()
        p.click('#drawingSample' if kind == 'building' else f'[data-example={kind}]')
        ready(p)
        expect(p.locator(f'#drawingKinds [data-kind={kind}]')).to_have_attribute('aria-pressed', 'true')
        assert p.evaluate("sessionStorage.getItem('atlas.drawing.draft')") is None
        if kind == 'space':
            expect(p.locator('#drawingSteps li:visible')).to_have_count(3)
            step(p, 'plan')
            patch = p.locator('#drawingStage [data-space-patch="3"]')
            expect(p.locator('#drawingStage [data-space-patch]')).to_have_count(4)
            x, y = centre(patch)
            drag(p, [x, y], [x+24, y+15], 3)
            assert model(p)['faces']['top']['details'][3]['x'] > .35
            p.click('#drawingUndo')
            assert model(p)['faces']['top']['details'][3]['x'] == .35
        elif kind == 'building':
            # The windows repeat, and it stands ready to be placed.
            step(p, 'stretch')
            expect(p.locator('#drawingGrow [data-grow=repeat]')).to_have_attribute('aria-pressed', 'true')
            assert model(p)['stretch']['repeatDetails'] and model(p)['stretch']['bays'] > 1
            expect(p.locator('#drawingPlace')).to_be_enabled()
        else:
            step(p, 'light')
            expect(p.locator('#drawingStage g[data-grab=lamp]')).to_have_count(3)
        p.keyboard.press('Escape')
        expect(p.locator('#drawingDialog')).to_be_hidden()
        assert p.evaluate("sessionStorage.getItem('atlas.drawing.draft')") is None
    print('PASS · three offline examples, no draft overwrite, drag a region and undo')


def mapped(p, artifacts=None):
    block(p)
    p.click('#tiles [data-brush="site"]')
    p.mouse.click(*world(p, 0, 0))
    p.click('#finishPick')
    p.select_option('#mapBankSurface', 'earth')
    p.click('#mapBanks')
    p.click('#mapCreateSpace')
    # A lot is a floor already: only its picture and its plots are left to say.
    expect(p.locator('#drawingTitle')).to_have_text('내 바닥 만들기')
    expect(p.locator('#drawingSteps li:visible')).to_have_count(2)
    details(p, 'Manual')
    p.fill('#drawingAiJson', json.dumps(MODEL, ensure_ascii=False))
    p.click('#drawingReadAi')
    expect(p.locator('#drawingStage [data-space-patch]')).to_have_count(4)
    facility = export(p, 'Facility')[1]
    assert json.loads(facility)['drawing'] == {**MODEL['drawing'], 'kind': 'space'}
    if artifacts:
        (artifacts / 'garden.facility.json').write_bytes(facility)
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    patches = p.locator('#draw [data-map-site] [data-space-patch]')
    expect(patches).to_have_count(4)
    expect(p.locator('#mapSiteSurface')).to_have_value('plan')
    p.click('#mapEditSpace')
    p.mouse.click(*centre(p.locator('#drawingStage [data-space-patch="3"]')))
    expect(p.locator('#drawingBubble')).to_be_visible()
    expect(p.locator('#drawingTone')).to_have_value('#65b8ca')
    details(p, 'PatchSize')
    expect(field(p, 'PatchW', 31)).to_have_value('31')
    p.click('#drawingPatchAdd')
    expect(p.locator('#drawingStage [data-space-patch]')).to_have_count(5)
    p.click('#drawingRemove')
    expect(p.locator('#drawingStage [data-space-patch]')).to_have_count(4)
    # Closed instead of applied, the changes are there again next time.
    changed = model(p)
    p.click('#drawingDialog [data-close]')
    expect(p.locator('#hint')).to_have_text('고친 바닥은 아직 적용하지 않았어요. ‘바닥 구획 편집’을 누르면 이어서 할 수 있어요.')
    expect(p.locator('#drawingWaits + #mapEditSpace')).to_be_visible()
    p.click('#mapEditSpace')
    assert model(p) == changed and p.is_enabled('#drawingUndo')
    if artifacts:
        p.screenshot(path=artifacts / 'edit-garden.png')
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    p.click('#pointer')
    assert save(p)['objects'][-1]['options']['mapPreset']['spacePlan']['details'][3]['w'] == .31
    p.click('#undo')
    expect(patches).to_have_count(4)
    if artifacts:
        p.screenshot(path=artifacts / 'garden.png')
    scene = save(p)
    assert len(scene['objects']) == 5
    assert all(r['options']['walks']['right']['surface'] == 'earth' for r in scene['objects'][:4])
    site = scene['objects'][-1]['options']
    assert site['mapPreset']['spacePlan'] == {**PLAN, 'nameKo': '물빛 정원'}
    assert site['walkHeightMm'] == 150
    p.click('#save')
    svg = download(p, '#svgOut')
    assert b'data-space-patch' in svg and b'NaN' not in svg
    p.click('#undo')
    expect(patches).to_have_count(0)
    p.click('#redo')
    expect(patches).to_have_count(4)
    p.mouse.click(*world(p, 0, 0), button='right')
    p.select_option('#mapSiteSurface', 'grass')
    expect(patches).to_have_count(0)
    p.select_option('#mapStoredSpace', '0')
    expect(patches).to_have_count(4)
    p.click('#pointer')
    encoded = json.dumps(scene, ensure_ascii=False, indent=2).encode()
    if artifacts:
        (artifacts / 'garden-site.json').write_bytes(encoded)
    p.click('#blank')
    upload(p, '#sceneFile', 'garden.json', encoded)
    expect(patches).to_have_count(4)
    assert save(p)['objects'] == scene['objects']
    print('PASS · selected lot, shared perimeter, top pattern, saved library, undo, SVG and JSON')
    return facility


def placement(p, facility):
    p.click('#blank')
    upload(p, '#sceneFile', 'garden.facility.json', facility)
    expect(p.locator('#drawingKinds [data-kind=space]')).to_have_attribute('aria-pressed', 'true')
    p.click('#drawingPlace')
    # It lies in the scene at once.
    assert [o['position'] for o in save(p)['objects']] == [[0, 0, 0]]
    p.click('#pointer')
    expect(p.locator('#tiles [data-code="drawing.1"] small')).to_have_text('내 바닥')
    p.fill('#query', '벤치')
    p.click('#tiles [data-code="street_furniture.bench"]')
    p.mouse.click(*point(p, 0, 0, 100))
    p.click('#pointer')
    scene = save(p)
    floor, bench = scene['objects']
    assert floor['options']['drawingKind'] == 'space' and floor['position'][2] == 0
    assert bench['position'][2] == 100, scene['objects']
    p.mouse.click(*point(p, -3500, 0, 100), button='right')
    p.click('#editDrawing')
    step(p, 'size')
    details(p, 'Exact')
    field(p, 'Height', '.4')
    p.click('#drawingPlace')
    high = save(p)
    assert high['objects'][1]['position'][2] == 400
    p.click('#undo')
    assert save(p)['objects'] == scene['objects']
    p.click('#redo')
    assert save(p)['objects'] == high['objects']
    p.click('#blank')
    upload(p, '#sceneFile', 'terrace.json', json.dumps(high).encode())
    expect(p.locator('#tiles [data-code="drawing.1"] small')).to_have_text('내 바닥')
    assert save(p)['objects'] == high['objects']
    print('PASS · space as actual floor, supported bench, changed height, undo and reopening')


def check(browser, entry, artifacts=None):
    p = browser.new_page(viewport={'width': 1440, 'height': 920}, offline=True,
                         accept_downloads=True, reduced_motion='reduce')
    p.set_default_timeout(11000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    try:
        p.goto((ROOT / entry).as_uri())
        samples(p)
        placement(p, mapped(p, artifacts))
        assert not errors, errors
    except Exception:
        print('errors', errors, p.locator('#drawingError').inner_text())
        if artifacts:
            p.screenshot(path=artifacts / 'garden-check.png')
        raise
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            for source in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(chrome, source)
        finally:
            chrome.close()
