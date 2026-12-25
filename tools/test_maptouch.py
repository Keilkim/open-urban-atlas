"""Check Chrome's touch targeting where a catalogue item sits on an imported road."""
import json

from playwright.sync_api import expect, sync_playwright

from test_mapimport import ROOT, upload


def run(browser):
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True,
                            is_mobile=True, offline=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / 'index.html').as_uri())
    scene = page.evaluate("""()=>{
        const item=ATLAS.items['vehicle.taxi']
        const objects=[[1800,-2400],[16500,-2400],[-38000,2400]].map(([x,y],i)=>({
            ...Recipes.create('car-'+i,'vehicle.taxi',x,y,180),version:item.version,sha256:item.sha256}))
        return {...ATLAS.scene,sceneId:'SC-LOCAL',objects,view:315,mapShapes:[
            {kind:'road',widthMm:9600,points:[[-55000,0],[0,0],[55000,0]]},
            {kind:'road',widthMm:7200,points:[[0,0],[3000,-41000]]},
            {kind:'building',style:'retail',floors:2,
             points:[[-27000,-20000],[-11000,-22000],[-11000,-8000],[-24000,-8500]]}
        ]}
    }""")
    upload(page, '#sceneFile', 'touch.json', json.dumps(scene).encode())
    expect(page.locator('#draw .mapUnit')).to_have_count(3)
    cdp = page.context.new_cdp_session(page)

    def drag(x, y, dx=18, dy=13):
        for phase, points in [('Start', [dict(x=x, y=y)]), ('Move', [dict(x=x+dx, y=y+dy)]), ('End', [])]:
            cdp.send('Input.dispatchTouchEvent', dict(type='touch'+phase, touchPoints=points))

    def drag_handle(selector, dx, dy, beside=(0, 0)):
        box = page.locator(selector).bounding_box()
        drag(box['x'] + box['width']/2 + beside[0], box['y'] + box['height']/2 + beside[1], dx, dy)

    def saved():
        page.tap('#save')
        with page.expect_download() as result:
            page.tap('#jsonOut')
        raw = json.loads(result.value.path().read_text())
        assert 'mapShapes' not in raw
        presets = [o for o in raw['objects'] if 'mapPreset' in o['options']]
        assert [o['code'] for o in presets] == ['road.straight', 'road.straight', 'building.commercial']
        loaded = page.evaluate('data => AtlasScene.decode(data)', raw)
        assert [o['instanceId'] for o in presets] == [s['assetId'] for s in loaded['mapShapes']]
        for shape in loaded['mapShapes']:
            # A legacy file acquires persistent placement IDs and sizing axes on export.
            for key in ('assetId', 'sourceAngleDeg', 'axisDeg'):
                shape.pop(key, None)
        return loaded

    # This point on the asphalt is close enough to the second taxi for Chrome
    # to redirect a finger press to the car when using only event.target.
    road = page.locator('[data-id="mapshape/0"] [data-ground="asphalt"]').first
    x, y, visible = road.evaluate("""path=>{
        const p=path.getPointAtLength(path.getTotalLength()*.62).matrixTransform(path.getScreenCTM())
        return [p.x,p.y,document.elementFromPoint(p.x,p.y).closest('[data-id]').dataset.id]
    }""")
    assert visible == 'mapshape/0'
    page.touchscreen.tap(x, y)
    expect(page.locator('#objectTools #mapPoints')).to_be_visible()
    expect(page.locator('#mapMeasure')).to_have_text('폭 9.6 m')
    drag_handle('[data-grip="roadWidthMm"][data-side="1"]', 14, 8)
    assert saved()['mapShapes'][0]['widthMm'] > 9600
    page.tap('#undo')
    page.touchscreen.tap(x, y)
    page.tap('#toggleProperties')
    expect(page.locator('#map-widthMm')).to_have_value('9.6')
    page.tap('#mapMore')
    expect(page.locator('#mapMeasure')).to_have_text('폭 9.8 m')
    page.tap('#exitInspect')
    page.tap('#pointer')
    taxi = page.locator('#draw .unit[data-id="car-1"]').first.bounding_box()
    tx, ty = taxi['x'] + taxi['width']/2, taxi['y'] + taxi['height']/2
    page.touchscreen.tap(tx, ty)
    expect(page.locator('#turnObject')).to_be_visible()
    page.tap('#mapMenuButton')
    page.tap('#mapRoadView')
    page.touchscreen.tap(tx, ty)
    expect(page.locator('#mapMeasure')).to_be_visible()
    expect(page.locator('#mapMeasure')).to_have_text('폭 9.8 m')
    page.tap('#mapMenuButton')
    page.tap('#mapRoadView')
    page.tap('#mapPoints')
    expect(page.locator('#mapPoints')).to_have_attribute('aria-pressed', 'true')
    # A finger that lands beside the point means the point, not the street below it.
    for beside in ((-11, -11), (0, 15)):
        drag_handle('[data-map-vertex="1"]', 18, 13, beside)
        near = saved()['mapShapes']
        assert near[0]['points'][1] == near[1]['points'][0] != [0, 0], (beside, near[:2])
        assert near[0]['points'][::2] == scene['mapShapes'][0]['points'][::2], (beside, near[0])
        page.tap('#undo')
        if page.get_attribute('#mapPoints', 'aria-pressed') != 'true':
            page.touchscreen.tap(x, y)
            page.tap('#mapPoints')
    drag_handle('[data-map-vertex="1"]', 18, 13)
    moved = saved()
    main, branch, building = moved['mapShapes']
    assert main['points'][1] == branch['points'][0] != [0, 0]
    assert main['points'][::2] == scene['mapShapes'][0]['points'][::2]
    assert branch['points'][1] == [3000, -41000] and main['widthMm'] == 9800
    page.tap('#undo')
    restored = saved()
    assert restored['mapShapes'] == [dict(scene['mapShapes'][0], widthMm=9800), *scene['mapShapes'][1:]]
    assert restored['objects'] == moved['objects']
    page.tap('#redo')
    assert saved()['mapShapes'] == moved['mapShapes']
    page.tap('#pointer')
    page.tap('.mapUnit[data-kind="building"]')
    expect(page.locator('#mapMeasure')).to_have_text('2층')
    page.tap('#toggleProperties')
    expect(page.locator('#map-floors')).to_have_value('2')
    page.tap('#mapMore')
    expect(page.locator('#map-floors')).to_have_value('3')
    page.tap('#exitInspect')
    # The floating toolbar sits just above this handle at phone width.
    # Lifting over its old position still commits the new floor count.
    drag_handle('[data-grip="floors"]', 0, -30)
    assert saved()['mapShapes'][2]['floors'] > 3
    page.tap('#undo')
    page.tap('#pointer')
    page.tap('#pan')
    before = road.bounding_box()
    drag(x, y)
    assert road.bounding_box()['x'] > before['x'] + 10
    panned = saved()
    assert panned['mapShapes'] == [main, branch, dict(building, floors=3)]
    assert panned['objects'] == moved['objects']
    assert not errors, errors
    page.close()
    print('PASS · phone width and floor grips, shared vertex, undo, vehicle and pan')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            run(chrome)
        finally:
            chrome.close()
