"""Local exchange and promotion of a single facility in an isolated repository."""
from functools import partial
from hashlib import sha256
from threading import Thread
from test_web import StaticFiles, WebServer
import json
from pathlib import Path
import shutil
from subprocess import run
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from studio import details, ready, save, step, views

ROOT = Path(__file__).resolve().parents[1]


def export(page, button):
    with page.expect_download() as event:
        page.click(button)
    return event.value.path().read_bytes()


def scene(page):
    page.click('#save')
    return json.loads(export(page, '#jsonOut'))


def file(data):
    return {'name': 'kiosk.facility.json', 'mimeType': 'application/json', 'buffer': data}


def exercise(page, path):
    page.goto(path.as_uri())
    before = scene(page)
    page.click('#newDrawing')
    page.click('[data-example=facility]')
    page.fill('#drawingName', '동네 매점 <b>표지</b>')
    step(page, 'size')
    details(page, 'Exact')
    page.uncheck('#drawingDetails')
    raw = save(page, 'Facility')[1]
    payload = json.loads(raw)
    assert set(payload) == {'format', 'schemaVersion', 'drawing'}
    model = payload['drawing']
    assert model['hideDetails'] and model['details']
    assert not any(token in raw for token in (b'base64', b'position', b'objects', b'approved'))
    page.keyboard.press('Escape')
    assert before == scene(page)
    page.set_input_files('#sceneFile', file(raw))
    ready(page)
    assert page.input_value('#drawingName') == model['nameKo']
    assert len(views(page)) == 4
    page.click('#drawingPlace')
    # It stands in the scene at once and moves nothing else.
    after = scene(page)
    *others, placed = after['objects']
    assert others == before['objects']
    (code, stored), = after['drawings'].items()
    assert stored == model and placed['code'] == code
    page.click('#undo')
    assert scene(page) == before
    page.click('#redo')
    assert scene(page) == after
    page.click('#newDrawing')
    page.set_input_files('#drawingImport', file(raw))
    ready(page)
    page.click('#drawingPlace')
    # The same file is the same thing: one drawing, two of it in the scene.
    twice = scene(page)
    assert twice['drawings'] == after['drawings'] and twice['objects'][:-1] == after['objects']
    assert twice['objects'][-1]['code'] == code and twice['objects'][-1]['position'] != placed['position']
    page.click('#undo')
    assert scene(page) == after
    page.click('#newDrawing')
    for bad in [b'{}', raw + b' '*65536, json.dumps(dict(payload,approved=True)).encode(),
                json.dumps(dict(payload,drawing=dict(model,profile=[[0,0]]))).encode()]:
        page.set_input_files('#drawingImport', file(bad))
        page.wait_for_selector('#drawingError:not([hidden])')
        assert page.is_visible('#drawingStart') and page.is_disabled('#drawingPlace')
        page.keyboard.press('Escape')
        assert scene(page) == after
        page.click('#newDrawing')
    page.keyboard.press('Escape')
    return raw


def review(page, root, raw):
    for folder in ('tools','contributions'):
        (root / folder).mkdir()
    shutil.copytree(ROOT / 'app', root / 'app')
    for relative in ['index.html','vercel.json','tools/portable.py','tools/build-web.mjs','tools/review-facility.mjs']:
        shutil.copy2(ROOT / relative, root / relative)
    # Keep the fixture independent of future catalogue additions.
    (root / 'app/approved.js').write_text('window.AtlasApproved={};\n')
    # The web build minifies with the checkout's esbuild.
    (root / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
    submitted = 'contributions/kiosk.facility.json'
    (root / submitted).write_bytes(raw)
    def build():
        run(['node','tools/build-web.mjs'], check=True, cwd=root, capture_output=True)
        return {f.name:f.read_bytes() for f in (root/'dist/static').glob('*.js')}
    initial = build()
    page.goto((root / 'index.html').as_uri())
    assert page.locator('#communityFilter').evaluate('button=>button.hidden')
    cmd = ['node','tools/review-facility.mjs',submitted]
    run(cmd, cwd=root, check=True, capture_output=True)
    assert initial == build()
    run(cmd + ['--approve',sha256(raw).hexdigest()], cwd=root, check=True, capture_output=True)
    assert initial != build()
    run(['python3','-B','tools/portable.py'], check=True, cwd=root)
    for entry in ('index.html','Open-Urban-Atlas.html'):
        page.goto((root / entry).as_uri())
        page.click('#blank')
        assert not scene(page).get('drawings')
        page.click('#filterToggle')
        page.click('#communityFilter')
        tile = page.locator('#tiles .tile')
        assert tile.count() == 1 and tile.locator('b').count() == 0
        tile.locator('svg:not([data-pending])').wait_for()
        tile.click()
        page.locator('#canvas').click(position={'x':520,'y':430})
        page.click('#pointer')
        saved = scene(page)
        assert saved['objects'][0]['code'] == 'drawing.1'
        assert saved['drawings']['drawing.1'] == json.loads(raw)['drawing']
        page.click('#filterToggle')
        page.click('#communityFilter')
        page.locator('#tiles .tile').click()
        assert scene(page) == saved
    # Check the bundled web editor too, including filters and angle updates.
    handler = partial(StaticFiles, directory=str(root/'dist'))
    with WebServer(('127.0.0.1',0), handler) as http:
        thread = Thread(target=http.serve_forever,daemon=True)
        thread.start()
        try:
            page.goto(f'http://127.0.0.1:{http.server_port}/')
            page.wait_for_load_state('networkidle')
            page.fill('#query','동네 매점')
            if page.is_hidden('#motionFilterButton'):
                page.click('#filterToggle')
            page.click('#motionFilterButton')
            page.click('#choiceList [data-value="fixed"]')
            assert page.locator('#tiles .tile').count() == 0
            if page.is_hidden('#motionFilterButton'):
                page.click('#filterToggle')
            page.click('#motionFilterButton')
            page.click('#choiceList [data-value="dynamic"]')
            tile = page.locator('#tiles [data-code^="community."]')
            for angle in [45,135,225,315]:
                page.click('#chooseView')
                page.click(f'#paletteDirections [data-angle="{angle}"]')
                tile.locator('svg:not([data-pending])').wait_for()
                assert tile.locator('svg').inner_html()
            tile.click()
            assert list(scene(page)['drawings'].values()) == [json.loads(raw)['drawing']]
        finally:
            http.shutdown()
            thread.join()
    page.goto((ROOT / 'index.html').as_uri())
    page.set_input_files('#sceneFile', {'name':'reviewed.json','mimeType':'application/json',
                                        'buffer':json.dumps(saved).encode()})
    page.wait_for_selector('.tile[data-code="drawing.1"]')
    assert scene(page) == saved


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',headless=True)
        page = browser.new_page(viewport={'width':1440,'height':960},accept_downloads=True)
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(6500)
        for entry in ('index.html','Open-Urban-Atlas.html'):
            raw = exercise(page, ROOT / entry)
        review(page, Path(tmp).resolve(), raw)
        assert not errors, errors
        print('PASS · local file, validation, undo, review, approved palette, standalone scene')
        browser.close()
