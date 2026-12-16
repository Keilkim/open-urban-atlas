"""Exercise local recovery and folder saves in a fresh Chrome profile per case.

Only showDirectoryPicker is simulated. Two tabs select the same private OPFS
directory, so writes, interleaved reads and external edits use real files
without asking for access to the user's disk.
"""
import json
from pathlib import Path
import sys
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PICKER = """
window.testFolder = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle('street', {create:true})
window.picks = 0
window.showDirectoryPicker = async () => {
  window.picks++
  if(window.cancelPicker) throw new DOMException('Cancelled','AbortError')
  return window.testFolder()
}
"""


def url_for(context, source, folder):
    if source.startswith(('https://', 'http://')):
        return source
    path = (Path(unquote(urlsplit(source).path)) if source.startswith('file:') else ROOT / source).resolve()
    if not folder:
        return path.as_uri()
    # Chrome allows IndexedDB but denies OPFS on file://. Serve the same
    # build on a synthetic secure origin, entirely inside the test context.
    origin = 'https://atlas.invalid/'

    def local(route):
        requested = unquote(urlsplit(route.request.url).path.lstrip('/'))
        target = (path.parent / requested).resolve()
        if target == path or (target.parent in (path.parent / 'app', path.parent / 'static')
                              and target.suffix in ('.js', '.css', '.json') and target.is_file()):
            route.fulfill(path=target)
        else:
            route.fulfill(status=404, body='')

    context.route(origin + '**', local)
    return origin + path.name


def state(page, value='saved'):
    expect(page.locator('#saveStatus')).to_have_attribute('data-state', value, timeout=10000)


def place(page, query, x, y):
    page.fill('#query', query)
    page.keyboard.press('Enter')
    page.mouse.click(x, y)
    page.click('#pointer')


def export(page):
    page.click('#save')
    with page.expect_download() as download:
        page.click('#jsonOut')
    return json.loads(download.value.path().read_bytes())


def recover(open_tab):
    page = open_tab()
    page.click('#blank')
    page.click('#gridBtn')
    place(page, '수목 지지대', 750, 430)
    place(page, '벤치', 950, 530)
    state(page)
    ids = page.locator('#draw .unit').evaluate_all('nodes=>nodes.map(n=>n.dataset.id)')
    assert len(set(ids)) == 2
    # No manual save, download or export before leaving the editor.
    page.goto('about:blank')
    page.go_back(timeout=40000)
    state(page)
    expect(page.locator('#draw .unit')).to_have_count(2)
    page.go_forward(timeout=40000)
    assert page.url == 'about:blank'
    page.go_back(timeout=40000)
    page.reload(timeout=40000)
    state(page)
    assert page.locator('#draw .unit').evaluate_all('nodes=>nodes.map(n=>n.dataset.id)') == ids
    assert page.get_attribute('#gridBtn', 'aria-pressed') == 'true'
    # A fresh tab can also explicitly resume from the list.
    page = open_tab()
    page.click('#saveStatus')
    if page.is_visible('#chooseFolder'):
        assert page.is_disabled('#chooseFolder')
    page.click('#browseDrafts')
    page.locator('#draftList [data-resume]').first.click()
    expect(page.locator('#draftMenu')).not_to_be_visible()
    restored = export(page)
    assert restored['grid']['visible']
    assert [o['code'] for o in restored['objects']] == ['landscape.sapling', 'street_furniture.bench']
    assert {o['instanceId'] for o in restored['objects']} == set(ids)


def files(page):
    return page.evaluate("""async()=>{
        const entries = {}
        for await (const [name,handle] of await window.testFolder()) {
            if(handle.kind==='file') entries[name] = await (await handle.getFile()).text()
        }
        return entries
    }""")


def connect(page):
    page.click('#save')
    page.click('#chooseFolder')
    expect(page.locator('#saveMenu')).not_to_be_visible()
    state(page)


def import_copy(page, name, text):
    page.set_input_files('#sceneFile', {'name': name, 'mimeType': 'application/json', 'buffer': text.encode()})
    expect(page.locator('#draw .unit')).to_have_count(1)


def examples(open_tab):
    page = open_tab()
    click = page.click

    def demo(title):
        state(page, 'example')
        expect(page.locator('#sceneTitle')).to_have_text(title)
        expect(page.locator('#exampleNote')).to_be_visible()
        expect(page.locator('#blank.suggested')).to_have_text('새 화면')
        assert page.is_hidden('#offerFolder')
        click('#gridBtn')
        click('#environment')
        click('[data-sky=night]')
        click('#closeLight')
        click('#save')
        assert page.is_hidden('#chooseFolder') and page.is_hidden('#browserOnly')
        assert '자동 저장되지' in page.inner_text('#saveWhere')
        page.keyboard.press('Escape')
        assert page.evaluate('window.picks') == 0 and not files(page)
        assert not page.evaluate('AtlasDrafts.list()')

    demo('서울 사거리')
    snapshot = export(page)
    assert snapshot['environment']['time'] == 100
    for code, selector, title in [('landscape.sapling', '#avenueExample', '역 앞 거리'),
                                  ('building.villa', '#frontExample', '건물 앞 거리')]:
        page.evaluate('code=>pickAsset(code)', code)
        if page.is_hidden(selector):
            click('#pickSettings')
        click(selector)
        demo(title)
    click('#saveStatus')
    click('#startBlank')
    assert page.is_hidden('#exampleNote') and page.is_visible('#startFolder')
    fresh = export(page)
    assert not fresh['objects'] and fresh['ink']['mode']=='diagram'
    assert fresh['environment']==page.evaluate('AtlasDaylight.presets.day')
    click('#undo')
    state(page, 'example')
    click('#redo')
    click('#startFolder')
    state(page)
    original = files(page)
    assert len(original) == 1
    click('#more')
    click('#reset')
    click('#gridBtn')
    state(page, 'example')
    assert files(page) == original and len(page.evaluate('AtlasDrafts.list()')) == 1
    # An explicitly imported copy must never inherit the example's storage mode.
    page.set_input_files('#sceneFile', {'name': 'saved.json', 'mimeType': 'application/json',
                                        'buffer': json.dumps(snapshot).encode()})
    # File reads complete asynchronously after set_input_files returns.
    expect(page.locator('#exampleNote')).to_be_hidden()
    click('#gridBtn')
    state(page)
    assert files(page) == original and len(page.evaluate('AtlasDrafts.list()')) == 2


def folders(open_tab):
    a = open_tab()
    a.click('#blank')
    expect(a.locator('#startFolder')).to_be_visible()
    assert a.evaluate('window.picks') == 0
    a.evaluate('window.cancelPicker = true')
    a.keyboard.press('Control+s')
    a.click('#chooseFolder')
    assert a.evaluate('window.picks') == 1
    if a.is_visible('#saveMenu'):
        a.keyboard.press('Escape')
    assert not files(a)
    a.evaluate('window.cancelPicker = false')
    a.click('#startFolder')
    state(a)
    first, = files(a)
    assert json.loads(files(a)[first])['objects'] == []
    place(a, '수목 지지대', 760, 420)
    state(a)
    original = files(a)[first]
    planted = json.loads(original)['objects']
    assert first.endswith('.json') and [o['code'] for o in planted] == ['landscape.sapling']
    a.click('#undo')
    state(a)
    assert json.loads(files(a)[first])['objects'] == []
    a.click('#redo')
    state(a)
    assert json.loads(files(a)[first])['objects'] == planted

    # Import a file bearing the original name in another tab and deliberately
    # choose the same directory. The original must never become its target.
    b = open_tab()
    import_copy(b, first, original)
    connect(b)
    second, = files(b).keys() - {first}
    place(b, '벤치', 950, 540)
    state(b)
    saved = files(b)
    assert saved[first] == original
    pair = json.loads(saved[second])['objects']
    assert pair[:1] == planted and len(pair) == 2 and pair[1]['code'] == 'street_furniture.bench'
    assert export(b)['objects'] == pair

    # Loading another scene while linked must not replace the previous file.
    import_copy(b, first, original)
    place(b, '벤치', 645, 390)
    state(b)
    other = export(b)['objects']
    assert len(other) == 2 and other != pair and files(b)[second] == saved[second]
    b.click('#blank')
    place(b, '벤치', 700, 395)
    state(b)
    assert files(b)[second] == saved[second] and files(b)[first] == original
    a.bring_to_front()
    a.click('#gridBtn')
    state(a)
    assert json.loads(files(a)[first])['grid']['visible']

    # A file changed outside this editor must survive the next autosave.
    marker = '{"editedElsewhere":true}'
    b.evaluate("""async ([name,text])=>{
        const file=await (await window.testFolder()).getFileHandle(name)
        const stream=await file.createWritable()
        await stream.write(text)
        await stream.close()
    }""", [first, marker])
    place(a, '벤치', 920, 500)
    state(a, 'error')
    assert files(a)[first] == marker
    assert len(export(a)['objects']) == 2


def interrupted(open_tab):
    page = open_tab()
    page.click('#blank')
    place(page, '벤치', 930, 450)
    state(page)
    # Freeze the transaction before leaving. The tab fallback must contain
    # the last completed edit, not just the first persisted snapshot.
    page.evaluate("()=>{AtlasDrafts.put=()=>new Promise(()=>{})}")
    place(page, '수목 지지대', 740, 405)
    state(page, 'pending')
    page.on('dialog', lambda dialog: dialog.accept())
    page.reload(timeout=40000)
    state(page)
    expected = export(page)['objects']
    assert [o['code'] for o in expected] == ['street_furniture.bench', 'landscape.sapling']
    assert not page.evaluate("Object.keys(sessionStorage).some(k=>k.startsWith('atlas.pending.'))")

    # Failing local storage cannot silently claim success or block download.
    page.evaluate("""()=>{AtlasDrafts.put=async()=>{throw new DOMException('full','QuotaExceededError')}}""")
    page.click('#gridBtn')
    state(page, 'error')
    assert export(page)['objects'] == expected


def forget(open_tab):
    page = open_tab()
    page.click('#blank')
    page.click('#startFolder')
    state(page)
    place(page, '벤치', 780, 440)
    state(page)
    stored = files(page)
    page.click('#save')
    page.click('#browseDrafts')
    page.once('dialog', lambda dialog: dialog.accept())
    page.click('#draftList button:not([data-resume])')
    expect(page.locator('#draftList [data-resume]')).to_have_count(0)
    assert not page.evaluate('AtlasDrafts.list()')
    page.keyboard.press('Escape')
    page.click('#save')
    page.click('#browserOnly')
    state(page)
    assert len(page.evaluate('AtlasDrafts.list()')) == 1
    place(page, '수목 지지대', 960, 510)
    state(page)
    assert files(page) == stored
    page.reload(timeout=40000)
    state(page)
    assert len(export(page)['objects']) == 2


def stale(open_tab):
    # Exercise actual IndexedDB transactions using two old copies of the same
    # metadata. No user action can reliably force the interleaving needed here.
    a, b = open_tab(), open_tab()
    assert a.evaluate('AtlasDrafts.list()') == [], 'Another profile leaked its draft'
    row = a.evaluate("AtlasDrafts.put(null, {}, 'original')")
    current = a.evaluate("row=>AtlasDrafts.put(row, {}, 'first')", row)
    fork = b.evaluate("row=>AtlasDrafts.put(row, {}, 'second')", row)
    assert current['id'] == row['id'] and current['id'] != fork['id']
    assert b.evaluate('row=>AtlasDrafts.remove(row).then(()=>false,()=>true)', row)
    assert b.evaluate('id=>AtlasDrafts.read(id)', current['id'])['text'] == 'first'
    assert a.evaluate('id=>AtlasDrafts.read(id)', fork['id'])['text'] == 'second'
    assert a.evaluate('row=>AtlasDrafts.remove(row)', current)
    assert b.evaluate('id=>AtlasDrafts.read(id)', current['id']) is None
    assert a.evaluate('AtlasDrafts.list()') == [fork]


def check(browser, source, task):
    folder = task in (examples, folders, forget)
    context = browser.new_context(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    context.set_default_timeout(10000)
    errors = []
    context.add_init_script(PICKER if folder else 'delete window.showDirectoryPicker')
    url = url_for(context, source, folder)

    def audit_request(request):
        target = urlsplit(request.url)
        if request.method != 'GET' or (target.scheme in ('http', 'https') and
                                       target.netloc != urlsplit(url).netloc):
            errors.append((request.method, target.netloc))

    context.on('request', audit_request)

    def open_tab():
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url, timeout=40000)
        expect(page.locator('#saveStatus')).to_be_visible()
        return page

    try:
        task(open_tab)
        assert not errors, errors
        print('PASS', source, '·', {
            examples: 'three example scenes, manual download, new project, undo, redo and local import',
            recover: 'automatic draft, back/forward, reload, fresh tab, ID and grid recovery',
            interrupted: 'interrupted save, reload, storage quota and JSON fallback',
            forget: 'remove browser copy, stop folder, recreate local draft',
            stale: 'profile isolation, stale writes fork and stale deletes fail',
            folders: 'shared folder, cancel, undo/redo, import, external edit'
        }[task])
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            for task in (examples, recover, stale, folders, interrupted, forget):
                check(chrome, entry, task)
        chrome.close()
