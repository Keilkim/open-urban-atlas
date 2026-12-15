"""Check the single-file editor's allowlist and offline behavior in Chrome."""
import base64
import hashlib
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from portable import build
from test_drawing import illustration


def check_policy(source):
    meta = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', source)
    assert meta and meta.end() < min(source.index('<script>'), source.index('<style>'), source.index('<link'))
    rules = {key: values for key, *values in (field.split() for field in meta[1].split(';'))}
    for key in ('default-src', 'base-uri', 'form-action', 'connect-src', 'worker-src',
                'object-src', 'script-src-attr'):
        assert rules[key] == ["'none'"], key
    assert set(rules['img-src']) == {'data:', 'blob:'}
    assert 'script-src-elem' not in rules
    bodies = re.findall(r'<script>(.*?)</script>', source, re.S)
    assert bodies and len(bodies) == source.count('<script>')
    assert rules['script-src'] == [
        "'sha256-" + base64.b64encode(hashlib.sha256(body.encode('utf-8')).digest()).decode('ascii') + "'"
        for body in bodies
    ]


def check_browser(file):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        page = browser.new_page(offline=True, accept_downloads=True)
        page.set_default_timeout(10000)
        errors, network = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: network.append(req.method) if req.url.startswith(('http:', 'https:')) else None)
        page.add_init_script("""
            window.violations = []
            document.addEventListener('securitypolicyviolation', event => {
                violations.push(event.effectiveDirective)
            })
        """)
        page.goto(file.as_uri())
        page.wait_for_selector('#draw .unit')
        page.click('#blank')
        page.click('#newDrawing')
        page.set_input_files('#drawingFile', illustration(page))
        page.click('#drawingPlace')
        page.locator('#canvas').click(position={'x': 470, 'y': 350})
        page.click('#pointer')
        page.wait_for_selector('#draw .unit')
        for button, signature in (('#svgOut', b'<svg'), ('#pngOut', b'\x89PNG')):
            page.click('#save')
            with page.expect_download() as result:
                page.click(button)
            assert signature in result.value.path().read_bytes()[:200]
        assert not errors and not network, (errors, network)
        assert page.evaluate('violations') == []

        # Both probes are local and harmless. In particular the fetch uses no host.
        page.evaluate("""async () => {
            const marker = document.createElement('script')
            marker.textContent = 'window.unlistedScriptRan = true'
            document.head.append(marker)
            await fetch('data:text/plain,offline').catch(()=>{})
        }""")
        page.wait_for_function("""() => violations.includes('script-src-elem')
            && violations.includes('connect-src')""")
        assert not page.evaluate('Boolean(window.unlistedScriptRan)')
        browser.close()


if __name__ == '__main__':
    with TemporaryDirectory() as tmp:
        editor = Path(tmp) / 'editor.html'
        editor.write_text(build(), encoding='utf-8')
        check_policy(editor.read_text(encoding='utf-8'))
        check_browser(editor)
        print('PASS · portable script hashes, CSP enforcement, offline PNG import and SVG/PNG export')
