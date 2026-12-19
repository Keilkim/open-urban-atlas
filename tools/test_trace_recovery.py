"""Verify recovery on file:// without opening a user's browser profile or files."""
import json
from pathlib import Path
from shutil import copyfile, copytree
from subprocess import run
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from portable import ROOT, build
from test_trace import QUERY, close_panel, open_panel, wait_for


def open_file(context, file):
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(file.as_uri(), timeout=40000)
    page.wait_for_selector('#traceBadge')
    return page


def cache(page, state):
    expect(page.locator('#traceBadge')).to_have_attribute('data-cache', state, timeout=10000)


def try_curb(page):
    page.click('#blank')
    page.click('#categories [data-shelf=road]')
    page.click('#tiles [data-brush="curb.ramp"]')
    page.locator('#canvas').click()
    page.wait_for_selector('#obstacle')
    wait_for(page, """()=>{
        const {events,frames} = AtlasDiagnostics.snapshot()
        return events.some(e=>e.issues.some(i=>i.code==='curb') && frames.some(f=>f.event===e.id))
    }""")


def download(page):
    with page.expect_download() as output:
        page.click('#traceDownload')
    data = output.value.path().read_bytes()
    assert QUERY.encode() not in data and b'file://' not in data
    return json.loads(data)


def review(page, index, code):
    page.wait_for_selector(f'#traceSession option:nth-child({index + 1})', state='attached')
    page.select_option('#traceSession', index=index)
    page.click('#traceIssues')
    expect(page.locator('#traceList button')).not_to_have_count(0)
    report = download(page)
    match = next(e for e in report['events'] if any(i['code'] == code for i in e['issues']))
    if code == 'curb':
        assert match['path'] and not match['edited']
        assert any(f['event'] == match['id'] and f['image'].startswith('data:image/jpeg;base64,')
                   for f in report['frames'])
        expect(page.locator('#traceImage')).to_be_visible()
    return report['startedAt']


def recover(context, file):
    # No folder, download, or opening the diagnostics UI before reloading.
    page = open_file(context, file)
    try_curb(page)
    cache(page, 'saved')
    page.reload(timeout=40000)
    open_panel(page)
    expect(page.locator('#tracePersist')).to_be_checked()
    assert page.input_value('#traceSession') == 'current'
    first = review(page, 1, 'curb')
    close_panel(page)

    # A different action identifies the second run, even with the same file URL.
    page.fill('#query', QUERY)
    wait_for(page, "AtlasDiagnostics.snapshot(false).events.some(e=>e.issues.some(i=>i.code==='empty'))")
    cache(page, 'saved')
    page.close()
    page = open_file(context, file)
    open_panel(page)
    second = review(page, 1, 'empty')
    assert first != second and review(page, 2, 'curb') == first
    close_panel(page)
    # Only the newest three previous sessions are available after four runs.
    for button in ('#increase', '#decrease'):
        page.click(button)
        wait_for(page, 'AtlasDiagnostics.snapshot(false).events.some(e=>e.type==="click")')
        cache(page, 'saved')
        page.reload(timeout=40000)
    open_panel(page)
    expect(page.locator('#traceSession option')).to_have_count(4)
    assert review(page, 3, 'empty') == second
    page.select_option('#traceSession', value='current')
    page.click('#tracePause')
    wait_for(page, 'AtlasDiagnostics.paused')
    page.reload(timeout=40000)
    wait_for(page, 'AtlasDiagnostics.paused')
    before = page.evaluate('AtlasDiagnostics.snapshot(false)')
    page.click('#increase')
    assert before == page.evaluate('AtlasDiagnostics.snapshot(false)')

    open_panel(page)
    expect(page.locator('#traceSession option')).not_to_have_count(1)
    page.click('#traceClear')
    expect(page.locator('#traceSession option')).to_have_count(1)
    expect(page.locator('#traceDownload')).to_be_disabled()
    page.reload(timeout=40000)
    wait_for(page, 'AtlasDiagnostics.paused')
    open_panel(page)
    expect(page.locator('#traceSession option')).to_have_count(1)
    expect(page.locator('#tracePersist')).to_be_checked()
    page.close()


def opt_out(context, file):
    page = open_file(context, file)
    try_curb(page)
    cache(page, 'saved')
    page.reload(timeout=40000)
    open_panel(page)
    page.wait_for_selector('#traceSession option:nth-child(2)', state='attached')
    page.uncheck('#tracePersist')
    cache(page, 'off')
    expect(page.locator('#traceSession option')).to_have_count(1)
    close_panel(page)
    try_curb(page)
    cache(page, 'off')
    page.close()
    page = open_file(context, file)
    cache(page, 'off')
    open_panel(page)
    expect(page.locator('#tracePersist')).not_to_be_checked()
    expect(page.locator('#traceSession option')).to_have_count(1)
    page.check('#tracePersist')
    close_panel(page)
    page.click('#decrease')
    cache(page, 'saved')
    page.reload(timeout=40000)
    open_panel(page)
    expect(page.locator('#traceSession option')).to_have_count(2)
    page.close()


def unavailable(context, file):
    # Deny only diagnostic storage so the editor's own database still works.
    context.add_init_script("""{
        const original = IDBFactory.prototype.open
        IDBFactory.prototype.open = function(name,...args) {
            if (name === 'open-urban-atlas-trace') throw new DOMException('Unavailable','SecurityError')
            return original.call(this,name,...args)
        }
    }""")
    page = open_file(context, file)
    cache(page, 'error')
    try_curb(page)
    cache(page, 'error')
    open_panel(page)
    expect(page.locator('#traceSession option')).to_have_count(1)
    assert any(i['code'] == 'curb' for e in download(page)['events'] for i in e['issues'])
    close_panel(page)
    page.click('#tiles [data-brush="road.straight"]')
    page.locator('#canvas').click()
    expect(page.locator('#saveStatus')).to_have_attribute('data-state', 'saved', timeout=10000)
    page.close()


def checkout(context, file):
    # Simulate a clean clone and a developer's explicitly opted-in checkout.
    repo = file.parent/'checkout'
    repo.mkdir()
    copytree(ROOT/'app', repo/'app')
    for path in ('index.html', 'vercel.json', 'tools/build-web.mjs'):
        (repo/path).parent.mkdir(exist_ok=True)
        copyfile(ROOT/path, repo/path)
    # The web build minifies with the checkout's esbuild.
    (repo/'node_modules').symlink_to(ROOT/'node_modules', target_is_directory=True)
    index = repo/'index.html'
    page = context.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text[:110]) if m.type == 'error' else None)
    page.goto(index.as_uri())
    page.wait_for_selector('#draw .unit')
    assert not page.locator('#traceBadge').count() and not errors, errors
    (repo/'.atlas-diagnostics-enabled.txt').write_text('enabled')
    page.reload()
    wait_for(page, "window.AtlasDiagnostics?.snapshot?.(false).events.some(e=>e.type==='start'&&e.after.objects)")
    try_curb(page)
    cache(page, 'saved')
    other = open_file(context, index)
    open_panel(other)
    review(other, 1, 'curb')
    open_panel(page)
    page.click('#traceClear')
    expect(other.locator('#traceSession option')).to_have_count(1)
    expect(other.locator('#traceDownload')).to_be_disabled()
    assert not errors, errors
    page.close()
    other.close()

    # The public builder must work even when these sources aren't uploaded.
    for path in (repo/'app').glob('trace*'):
        path.unlink()
    (repo/'app/localdiagnostics.js').unlink()
    run(['node', 'tools/build-web.mjs'], cwd=repo, check=True, capture_output=True)
    for path in (repo/'dist').rglob('*'):
        if path.is_file():
            assert not any(token in path.read_bytes() for token in
                           (b'localdiagnostics.js', b'traceBadge', b'open-urban-atlas-trace'))


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder)/'personal.html'
        file.write_text(build(diagnostics=True), encoding='utf-8')
        browser = pw.chromium.launch(channel='chrome')
        try:
            for scenario in (recover, opt_out, unavailable, checkout):
                context = browser.new_context(offline=True, accept_downloads=True)
                errors = []
                context.on('page', lambda page: page.on('pageerror', lambda error: errors.append(str(error))))
                try:
                    scenario(context, file)
                    assert not errors, errors
                    print('PASS · local diagnostic recovery ·', scenario.__name__)
                finally:
                    context.close()
        finally:
            browser.close()
