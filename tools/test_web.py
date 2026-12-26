"""Run `python3 tools/test_web.py` against an existing dist/ with Playwright and Chrome."""
from collections import Counter
from functools import partial
import gzip
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError, sync_playwright

DIST = Path(__file__).resolve().parents[1] / 'dist'


# Chrome can open multiple connections at once as the first tiles enter view.
class WebServer(ThreadingHTTPServer):
    request_queue_size = 128


class StaticFiles(SimpleHTTPRequestHandler):
    release_headers = json.loads((DIST.parent / 'vercel.json').read_text())['headers']

    def end_headers(self):
        for rule in self.release_headers:
            if rule['source'] == '/(.*)' or (rule['source'] == '/static/(.*)' and self.path.startswith('/static/')):
                for header in rule['headers']:
                    self.send_header(header['key'], header['value'])
        super().end_headers()

    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


def startup_bytes(page):
    # Resource timing includes the responses consumed by the initial viewport.
    # The test server serves uncompressed files. Estimate gzip per HTTP response.
    entries = page.evaluate("""() => ['navigation', 'resource'].flatMap(kind =>
        performance.getEntriesByType(kind).filter(e => e.decodedBodySize && e.name.startsWith(location.origin + '/'))
        .map(e => [new URL(e.name).pathname, e.decodedBodySize]))""")
    assert entries, 'No same-origin response sizes recorded'
    decoded = zipped = 0
    for path, size in entries:
        body = (DIST / (path.lstrip('/') or 'index.html')).read_bytes()
        assert len(body) == size, (path, len(body), size)
        decoded += size
        zipped += len(gzip.compress(body, compresslevel=6, mtime=0))
    return decoded, zipped


def check(page, base):
    errors, responses = [], []
    page.set_default_timeout(12000)
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('requestfailed', lambda req: errors.append((req.url, req.failure)))
    page.on('response', lambda res: responses.append((res.url, res.status)))
    page.goto(base)
    page.wait_for_selector('#draw .unit', state='attached')
    page.wait_for_load_state('networkidle')

    def wait_for_art():
        try:
            page.wait_for_function("""() => !document.documentElement.hasAttribute('data-art-loading')
                && !document.querySelector('[data-art-pending]') && document.querySelector('#artIssue').hidden""")
        except PlaywrightTimeoutError:
            pending = page.locator('[data-art-pending]').evaluate_all('els => els.map(el => el.dataset.artPending)')
            print('Pending artwork', pending, 'errors', errors, 'HTTP errors', [r for r in responses if r[1] >= 400])
            raise

    wait_for_art()

    manifest = page.evaluate("""() => {
        if (!window.AtlasArtwork?.lazy) throw Error('Expected lazy web artwork')
        return Object.fromEntries(Object.entries(AtlasArtFiles).map(([code, file]) =>
            [code, new URL(file, document.baseURI).href]))
    }""")
    assert set(manifest) == set(page.evaluate("Object.keys(ATLAS.items).filter(c => ATLAS.items[c].views)"))
    files = set(manifest.values())
    loaded = set(page.evaluate('Object.keys(VIEWS)'))
    initial = {url for url, status in responses if url in files and status == 200}
    assert 0 < len(initial) < len(files), (len(initial), len(files))
    assert loaded == {code for code, url in manifest.items() if url in initial}
    decoded, zipped = startup_bytes(page)
    print(f'Startup · {len(loaded)}/{len(manifest)} assets · {len(initial)}/{len(files)} artwork files · '
          f'{decoded:,} bytes decoded · {zipped:,} bytes estimated gzip')

    # Fail a previously unseen file on demand, after measuring a clean startup.
    # A retry must update the waiting element without another bind or a reload.
    code = next(c for c in manifest if c not in loaded)
    fault = manifest[code]
    # It asks twice more by itself before it tells anybody.
    page.route(fault, lambda route: route.fulfill(status=503, body='Unavailable'), times=3)
    page.evaluate("""code => {
        const probe = document.createElement('span')
        probe.hidden = true
        probe.id = 'test-retry'
        document.body.append(probe)
        AtlasArtwork.bind(probe, code, () => probe.textContent += 'ready')
    }""", code)
    page.wait_for_selector('#retryArt', state='visible')
    assert page.get_attribute('#test-retry', 'data-art-pending') == code
    assert not page.evaluate('c => !!VIEWS[c]', code)
    page.click('#retryArt')
    wait_for_art()
    assert page.text_content('#test-retry') == 'ready'
    assert [status for url, status in responses if url == fault] == [503, 503, 503, 200]

    # The original preview must resolve to the local SVG blob for each view.
    # Retired palette cards still have artwork for saved scenes and the manager.
    retired = {'curb.straight.high', 'curb.transition.left', 'sidewalk.corner_cut', 'sidewalk.driveway'}
    assert retired <= manifest.keys()
    assert retired.isdisjoint(page.locator('#tiles .tile').evaluate_all('els=>els.map(el=>el.dataset.code)'))
    page.click('#more')
    page.click('#manage')
    # The hosted build fetches the manager on first use.
    page.wait_for_selector('.ouam-entry')
    assert retired <= set(page.locator('.ouam-entry').evaluate_all('els=>els.map(el=>el.dataset.code)'))
    page.click('[data-m="preview"][data-preview="original"]')
    wait_for_art()
    other = page.evaluate('Object.keys(AtlasArtFiles).find(c => !VIEWS[c])')
    assert other, 'Opening the manager eagerly fetched the entire catalogue'
    page.fill('#ouam-q', other)
    page.click(f'.ouam-entry[data-code="{other}"]')
    for angle in (45, 135, 225, 315):
        page.click(f'[data-m="view"][data-angle="{angle}"]')
        img = page.locator(f'.ouam-art img[data-original="{other}"][data-view="{angle}"][src^="blob:"]')
        assert img.evaluate("""async el => {
            await el.decode()
            return el.naturalWidth > 0 && el.src === AtlasArtwork.original(el.dataset.original, el.dataset.view)
        }""")
    page.keyboard.press('Escape')
    # Photo labelling also loads on first use, from a verified file.
    page.click('#more')
    page.click('#label')
    page.wait_for_selector('#ual-dialog', state='visible')
    assert page.evaluate("""() => [...document.scripts].filter(s => s.src.includes('/static/')).every(s => s.integrity.startsWith('sha384-'))""")
    page.keyboard.press('Escape')

    # Bind all codes concurrently. Codes sharing a file should share a request.
    page.evaluate("""() => {
        for (const code of Object.keys(AtlasArtFiles)) {
            const probe = document.createElement('span')
            probe.hidden = true
            document.body.append(probe)
            AtlasArtwork.bind(probe, code, () => probe.dataset.testArtBound = code)
        }
    }""")
    wait_for_art()
    bound = page.evaluate("Array.from(document.querySelectorAll('[data-test-art-bound]'), el => el.dataset.testArtBound)")
    assert sorted(bound) == sorted(manifest)
    views = page.evaluate("""() => {
        let count = 0
        for (const code of Object.keys(AtlasArtFiles)) {
            for (const angle of [45,135,225,315]) {
                if (!VIEWS[code][angle].startsWith('<g') || !OUTLINES[code][angle].startsWith('M')
                    || !INNER_EDGES[code][angle]) throw Error(code + ' ' + angle)
                count++
            }
        }
        return count
    }""")
    successes = Counter(url for url, status in responses if url in files and status == 200)
    assert successes == Counter(files), (set(files) - successes.keys(), successes.most_common(3))
    assert [(url, status) for url, status in responses if status >= 400] == [(fault, 503)]*3
    assert not errors, errors
    print(f'PASS · lazy HTTP startup, 503 retry, manager originals, {views} views and shared request caching')


if __name__ == '__main__':
    if not (DIST / 'index.html').is_file():
        raise SystemExit('Missing dist/index.html. Run node tools/build-web.mjs first.')
    with WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(DIST))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel='chrome', headless=True)
                try:
                    check(browser.new_page(viewport={'width': 1440, 'height': 900}),
                          f'http://127.0.0.1:{server.server_port}/')
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()
