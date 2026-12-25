"""Exercise the opt-in offline recorder through the actual editor controls."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from playwright.sync_api import sync_playwright

from portable import build
from test_portable_security import check_policy


FORMAT = 'open-urban-atlas-trace/1'
QUERY = 'query-pine-75194'
NAME = 'private-window-43961'


def wait_for(page, expression, arg=None):
    # The portable file forbids eval(), including Playwright's default wait poller.
    deadline = monotonic() + 10
    while monotonic() < deadline:
        if page.evaluate(expression, arg):
            return
        page.wait_for_timeout(40)
    raise AssertionError(expression)


def open_panel(page):
    if not page.is_visible('#traceDialog'):
        page.click('#traceBadge')
    page.wait_for_selector('#traceDialog[open]')


def close_panel(page):
    if page.is_visible('#traceDialog'):
        page.click('#traceClose')
        page.wait_for_selector('#traceDialog', state='hidden')


def check_report(report):
    assert report['format'] == FORMAT
    text = json.dumps(report, ensure_ascii=False)
    for private in (QUERY, NAME, 'file://', 'data:image/png', '<svg'):
        assert private not in text, private
    events, frames = report['events'], report['frames']
    assert 0 < len(events) <= 240 and 0 < len(frames) <= 16
    issues = {issue['code']: event for event in events for issue in event['issues']}
    assert {'curb', 'quick-undo', 'empty'} <= issues.keys(), sorted(issues)
    assert not issues['curb']['edited'] and issues['curb']['after']['objects'] == 0
    assert issues['quick-undo']['before']['objects'] == 1
    assert issues['quick-undo']['after']['objects'] == 0
    assert issues['empty']['type'] == 'search'
    assert any(e.get('edited') and e['before']['objects'] == 0 and e['after']['objects'] == 1
               for e in events)
    ids = {e['id'] for e in events}
    for frame in frames:
        assert frame['event'] in ids
        assert frame['image'].startswith('data:image/jpeg;base64,') and len(frame['image']) < 98000
    for event in events:
        path = event.get('path', [])
        assert len(path) <= 64
        assert all(dt >= 0 and 0 <= x <= 1000 and 0 <= y <= 1000 for dt, x, y in path)


def visual_checks(p):
    # Simulate defects separately from the ordinary editing flows.
    assert p.evaluate("AtlasTraceChecks.inspect()") == []
    found = p.evaluate("""()=>{
        const checks = () => AtlasTraceChecks.inspect().map(i=>i.code)
        const view=document.getElementById('draw'), node=view.lastElementChild
        const old=node.getAttribute('transform')
        node.setAttribute('transform','translate(NaN,0)')
        const found=checks()
        if(old===null)node.removeAttribute('transform')
        else node.setAttribute('transform',old)
        const guide=document.createElementNS('http://www.w3.org/2000/svg','path')
        for(const id of ['snapGuide','ghost']){
            document.getElementById(id).append(guide)
            found.push(...checks())
            guide.remove()
        }
        const cover=document.createElement('div')
        const r=document.getElementById('pointer').getBoundingClientRect()
        Object.assign(cover.style,{position:'fixed',left:r.x+'px',top:r.y+'px',
          width:r.width+'px',height:r.height+'px',zIndex:9999})
        document.body.append(cover)
        found.push(...checks())
        cover.remove()
        found.push(...AtlasTraceChecks.inspect(999).map(i=>i.code))
        return found
    }""")
    assert {'guide-left', 'ghost-left', 'button-covered', 'svg-invalid', 'scene-mismatch'} <= set(found), found
    assert p.evaluate("AtlasTraceChecks.inspect()") == []


def live_log(p):
    # Test the optional rolling report without asking the system for a real folder.
    p.evaluate("""()=>{
        let name='',content=''
        window.fileWrites=[]
        const file={
            getFile:async()=>new Blob([content]),
            createWritable:async()=> {
                let pending=''
                return {write:async data=>{pending=data},close:async()=>{
                    content=pending
                    const {events,frames}=JSON.parse(content)
                    fileWrites.push({name,events:events.length,frames:frames.length})
                }}
            }
        }
        window.showDirectoryPicker=async()=>({
            async getFileHandle(n,{create}={}){
                if(create)name=n
                if(n!==name)throw new DOMException('missing','NotFoundError')
                return file
            }
        })
    }""")
    open_panel(p)
    p.uncheck('#tracePictures')
    p.click('#traceFolder')
    wait_for(p, 'fileWrites.length===1')
    close_panel(p)
    p.click('#blank')
    p.click('#tiles [data-brush="road.straight"]')
    canvas = p.locator('#canvas').bounding_box()
    x, y = canvas['x']+canvas['width']/2, canvas['y']+canvas['height']/2
    p.mouse.move(x-90, y-52)
    p.mouse.down()
    p.mouse.move(x, y, steps=12)
    p.wait_for_timeout(810)
    p.mouse.move(x+90, y+52, steps=12)
    p.mouse.up()
    wait_for(p, """AtlasDiagnostics.snapshot().events.some(e=>e.type==='drag'&&e.edited)""")
    wait_for(p, """AtlasDiagnostics.snapshot().frames.some(f=>f.phase==='during')""")
    wait_for(p, 'fileWrites.length>1 && fileWrites.at(-1).events===AtlasDiagnostics.snapshot(false).events.length')
    writes=p.evaluate('fileWrites')
    assert all(w['name'].startswith('atlas-trace-') and not w['frames'] for w in writes)
    report=p.evaluate('AtlasDiagnostics.snapshot()')
    drag=next(e for e in report['events'] if e['type']=='drag')
    assert drag['target']=='차도 그리기' and len(drag['path'])>=3, drag
    assert any(f['event']==drag['id'] and f['phase']=='during' for f in report['frames'])
    open_panel(p)
    p.click('#traceFolder')
    p.click('#tracePlay')
    assert p.inner_text('#tracePlay')=='일시 정지'
    p.click('#tracePlay')
    p.click('#traceClear')
    close_panel(p)


def property_changes(p):
    p.click('#blank')
    for code in ['sidewalk.paving', 'road.straight']:
        p.click(f'#tiles [data-brush="{code}"]')
        p.locator('#canvas').click()
        p.click('#pointer')
        p.locator('#canvas').click()
        p.click('#groundMode')
        if code == 'sidewalk.paving':
            for value in ['245.09123', '0.01735']:
                p.fill('#walkWidth', value)
                p.press('#walkWidth', 'Tab')
        else:
            p.select_option('#roadWidth', '9600')
        p.click('#exitInspect')
        p.click('#blank')
    report = p.evaluate('AtlasDiagnostics.snapshot(false)')
    properties = [e for e in report['events'] if e['type'] == 'property']
    assert [e['target'] for e in properties] == ['보도 폭', '보도 폭', '차도 폭']
    assert all(e['edited'] for e in properties)
    assert all(e['issues'][0]['code'] == 'size-limit' for e in properties[:2])
    assert not properties[2]['issues']
    assert all(value not in json.dumps(report) for value in ['245.09123', '0.01735'])
    # Keep clear of the empty-scene start panel in the center.
    for _ in range(2):
        p.locator('#canvas').click(position={'x': 100, 'y': 210})
    wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.issues.some(i=>i.code==='repeat'))")
    open_panel(p)
    p.click('#traceClear')
    assert p.get_attribute('#traceBadge', 'data-state') == 'active'
    close_panel(p)


def desktop(p):
    visual_checks(p)
    property_changes(p)
    live_log(p)
    p.click('#blank')
    p.click('[data-shelf=road]')
    p.click('#tiles [data-brush="curb.ramp"]')
    canvas = p.locator('#canvas')
    canvas.click()
    p.wait_for_selector('#obstacle')
    wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.issues.some(i=>i.code==='curb'))")
    p.click('#tiles [data-brush="road.straight"]')
    canvas.click()
    p.keyboard.press('Control+z')
    wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.issues.some(i=>i.code==='quick-undo'))")
    assert not p.locator('#draw .unit').count()

    p.click('#query')
    p.keyboard.type(QUERY)
    wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.issues.some(i=>i.code==='empty'))")
    wait_for(p, "AtlasDiagnostics.snapshot().frames.length > 0")
    p.click('#newDrawing')
    p.click('#drawingSample')
    p.fill('#drawingName', '')
    p.keyboard.type(NAME)
    assert p.input_value('#drawingName') == NAME
    p.click('#drawingDialog [data-close]')
    p.wait_for_selector('#drawingDialog', state='hidden')
    open_panel(p)
    snapshot = p.evaluate('AtlasDiagnostics.snapshot()')
    check_report(snapshot)
    p.click('#traceIssues')
    assert p.locator('#traceList button').count() == sum(bool(row['issues']) for row in snapshot['events'])
    p.check('#tracePictures')
    with p.expect_download() as output:
        p.click('#traceDownload')
    check_report(json.loads(output.value.path().read_bytes()))
    p.uncheck('#tracePictures')
    with p.expect_download() as output:
        p.click('#traceDownload')
    without_frames = json.loads(output.value.path().read_bytes())
    assert without_frames == {**snapshot, 'frames': []}
    p.click('#traceLead')
    assert p.inner_text('#tracePlay') == '일시 정지'
    p.click('#tracePlay')

    open_panel(p)
    p.click('#tracePause')
    wait_for(p, 'AtlasDiagnostics.paused')
    close_panel(p)
    before = p.evaluate('AtlasDiagnostics.snapshot()')
    p.click('#increase')
    p.click('#decrease')
    open_panel(p)
    assert p.evaluate('AtlasDiagnostics.snapshot()') == before
    p.click('#tracePause')
    wait_for(p, '!AtlasDiagnostics.paused')
    close_panel(p)

    # Wait for individual completed samples, independent of the capture throttle.
    previous = before['events'][-1]['id']
    for i in range(17):
        p.click('#decrease' if i % 2 else '#increase')
        wait_for(p, 'id => AtlasDiagnostics.snapshot().frames.at(-1)?.event > id', arg=previous)
        previous = p.evaluate('AtlasDiagnostics.snapshot().frames.at(-1).event')
    assert p.evaluate('AtlasDiagnostics.snapshot().frames.length') == 16
    for _ in range(245):
        p.keyboard.press('r')
    wait_for(p, 'AtlasDiagnostics.snapshot(false).events[0].id > 1')
    assert p.evaluate('AtlasDiagnostics.snapshot(false).events.length') == 240
    wait_for(p, 'AtlasDiagnostics.snapshot().frames.length > 0')
    assert p.evaluate('''() => {
        const {events, frames} = AtlasDiagnostics.snapshot()
        return frames.every(f => events.some(e => e.id === f.event))
    }''')
    open_panel(p)
    p.click('#traceClear')
    wait_for(p, '!AtlasDiagnostics.snapshot().events.length && !AtlasDiagnostics.snapshot().frames.length')
    assert p.is_disabled('#traceDownload')


def exercise(browser, file, touch=False):
    p = browser.new_page(viewport=dict(width=320, height=690) if touch else dict(width=1366, height=900),
                         has_touch=touch, offline=True, accept_downloads=True)
    p.set_default_timeout(10000)
    errors, network = [], []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: network.append(r.method) if r.url.startswith(('http:', 'https:')) else None)
    p.on('websocket', lambda _: network.append('websocket'))
    p.add_init_script("""window.violations = []
        document.addEventListener('securitypolicyviolation', e => violations.push(e.effectiveDirective))""")
    try:
        p.goto(file.as_uri(), timeout=40000)
        p.wait_for_selector('#draw .unit')
        p.wait_for_selector('#traceBadge')
        if touch:
            p.tap('#blank')
            wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.type==='tap' && e.source==='touch')")
            p.tap('#kitFilter')
            p.tap('#tiles [data-code="road.intersection.four_way"]')
            p.tap('#pickJunction [data-cross-mode=scramble]')
            p.tap('#finishPick')
            p.tap('#environment')
            p.tap('#lightPanel [data-sky=night]')
            wait_for(p, "AtlasDiagnostics.snapshot(false).events.some(e=>e.target==='밤')")
            taps = {e['target']: e['result'] for e in p.evaluate('AtlasDiagnostics.snapshot(false).events')
                    if e['type'] == 'tap'}
            for key in ['분류 · 세트', '사거리', '스크램블', '배치 취소', '빛 조절 펼치기', '밤']:
                assert taps[key] != '변화 없음', taps
            p.tap('#traceBadge')
            p.wait_for_selector('#traceDialog[open]')
            assert p.locator('#traceDialog').evaluate("""d => {
                const r = d.getBoundingClientRect()
                return r.left >= 0 && r.right <= innerWidth && d.scrollWidth <= d.clientWidth + 1
            }""")
        else:
            desktop(p)
        assert not network and not errors, (network, errors)
        assert p.evaluate('violations') == []
    finally:
        p.close()


if __name__ == '__main__':
    normal = build()
    assert all(marker not in normal for marker in (FORMAT, 'traceBadge', 'traceDialog', 'AtlasTraceFrame'))
    source = build(diagnostics=True)
    check_policy(source)
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        file = Path(folder) / 'personal.html'
        file.write_text(source, encoding='utf-8')
        browser = pw.chromium.launch(channel='chrome')
        try:
            exercise(browser, file)
            exercise(browser, file, touch=True)
        finally:
            browser.close()
    print('PASS · personal offline recorder, blocked placement, undo, privacy, limits, controls, touch and CSP')
