"""Check the local dist/ build with production headers and isolated Chrome data."""
from base64 import b64encode
from functools import partial
from hashlib import sha384
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from test_drawing import illustration
from test_web import DIST, StaticFiles, WebServer


def fingerprint(path):
    return 'sha384-' + b64encode(sha384(path.read_bytes()).digest()).decode()


def check(browser, origin):
    page = browser.new_page(viewport=dict(width=1440, height=900))
    page.set_default_timeout(12000)
    errors, requests = [], []
    page.on('pageerror', lambda _: errors.append('page'))
    page.on('console', lambda m: errors.append(m.type) if m.type == 'error' else None)
    page.on('requestfailed', lambda _: errors.append('network'))
    allowed = {'/', '/favicon.ico'} | {'/static/' + f.name for f in (DIST / 'static').iterdir()}

    def guard(route):
        req = route.request
        url = urlsplit(req.url)
        safe = (req.method == 'GET' and req.url == origin + url.path and url.path in allowed
                and req.post_data is None)
        requests.append(safe)
        if safe:
            route.continue_()
        else:
            route.abort()

    page.route('**/*', guard)
    response = page.goto(origin + '/', wait_until='networkidle')
    assert response.status == 200
    headers = response.headers
    for key in ('cross-origin-opener-policy', 'cross-origin-resource-policy'):
        assert headers[key] == 'same-origin'
    policy = headers['content-security-policy']
    for directive in ('default-src', 'object-src', 'script-src-attr', 'worker-src',
                      'frame-src', 'frame-ancestors', 'form-action', 'base-uri'):
        assert directive + " 'none'" in policy
    assert "script-src 'self';" in policy and "connect-src 'self';" in policy
    assert headers['referrer-policy'] == 'no-referrer'
    assert headers['x-content-type-options'] == 'nosniff'
    meta = page.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute('content')
    assert meta == policy.replace("; frame-ancestors 'none'", '')
    static = page.evaluate("""() => ({
        ...Object.fromEntries(Array.from(document.querySelectorAll('script[src], link[rel=stylesheet]'),
             el => [el.getAttribute('src') || el.getAttribute('href'), el.integrity])),
        ...AtlasArtIntegrity
    })""")
    assert static == {'./static/' + file.name: fingerprint(file) for file in (DIST / 'static').iterdir()}

    # Simulate the editor shown in DevTools, then import, edit and export a local picture.
    page.click('[data-shelf=road]')
    page.locator('#tiles [data-code="road.straight"] svg [data-ground="asphalt"]').first.wait_for()
    page.click('#environment')
    page.click('[data-sky=night]')
    page.click('#closeLight')
    page.click('#blank')
    page.click('#newDrawing')
    page.set_input_files('#drawingFile', illustration(page))
    page.click('#drawingPlace')
    page.locator('#canvas').click(position=dict(x=480, y=320))
    page.click('#pointer')
    page.click('#save')
    with page.expect_download() as doc:
        page.click('#jsonOut')
    data = doc.value.path().read_bytes()
    assert json.loads(data)['objects'][0]['code'] == 'drawing.1'
    assert b'data:image' not in data
    page.set_input_files('#sceneFile', dict(name='local.json', mimeType='application/json', buffer=data))
    expect(page.locator('#hint')).to_contain_text('작업본을 열었습니다')
    page.set_input_files('#sceneFile', dict(name='large.facility.json', mimeType='application/json',
                                            buffer=b' ' * 65537))
    expect(page.locator('#hint')).to_contain_text('64 KB')
    assert page.locator('#draw .unit').count()
    # Use sparse, synthetic files so rejection can be checked before parsing.
    with TemporaryDirectory() as folder:
        large_json = Path(folder) / 'oversize.json'
        large_photo = Path(folder) / 'oversize.png'
        for file, limit in [(large_json, 15_000_000), (large_photo, 20_000_000)]:
            with file.open('wb') as output:
                output.truncate(limit + 1)
        page.set_input_files('#sceneFile', large_json)
        expect(page.locator('#hint')).to_contain_text('15 MB')
        page.click('#more')
        page.click('#manage')
        page.set_input_files('#ouam-file', large_json)
        expect(page.locator('.ouam-status')).to_contain_text('15 MB')
        page.click('[data-m=labels]')
        page.set_input_files('#ual-file', large_json)
        expect(page.locator('#ual-msg')).to_contain_text('15 MB')
        page.set_input_files('#ual-pick', large_photo)
        expect(page.locator('#ual-msg')).to_contain_text('20 MB')
    page.wait_for_load_state('networkidle')
    assert requests and all(requests) and not errors, errors
    print('PASS · CSP and isolation headers, integrity of all static resources, '
          'road preview and night mode, local import and save, no console errors or upload requests')
    page.close()


def check_art_retry(browser, origin):
    # Isolate the intentional integrity error from the normal UI console check.
    page = browser.new_page()
    page.set_default_timeout(10000)
    page.goto(origin + '/', wait_until='networkidle')
    code, file = page.evaluate("""() => Object.entries(AtlasArtFiles)
        .find(([key]) => !Object.hasOwn(VIEWS,key))""")
    original = (DIST / file).read_bytes()
    # The body is still valid JSON. An extra newline must invalidate its fingerprint.
    page.route(origin + file[1:], lambda route: route.fulfill(
        status=200, content_type='application/json', body=original + b'\n'), times=1)
    page.evaluate("""code => {
        const probe = document.createElement('span')
        probe.hidden = true
        document.body.append(probe)
        AtlasArtwork.bind(probe, code, () => probe.id = 'verified-art')
    }""", code)
    page.wait_for_selector('#retryArt')
    assert not page.evaluate('code => Object.hasOwn(VIEWS,code)', code)
    page.click('#retryArt')
    page.wait_for_selector('#verified-art', state='attached')
    assert page.evaluate('code => Object.hasOwn(VIEWS,code)', code)
    print('PASS · changed artwork rejected before rendering, intact retry successful')
    page.close()


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(DIST))) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            with sync_playwright() as pw:
                chrome = pw.chromium.launch(channel='chrome')
                base = f'http://127.0.0.1:{server.server_port}'
                check(chrome, base)
                check_art_retry(chrome, base)
                chrome.close()
        finally:
            server.shutdown()
            worker.join()
