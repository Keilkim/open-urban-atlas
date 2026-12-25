"""Exercise local recovery and folder saves in a fresh Chrome profile per case.

Only showDirectoryPicker is simulated. Two tabs select the same private OPFS
directory, so writes, interleaved reads and external edits use real files
without asking for access to the user's disk.
"""
import json
from pathlib import Path
import re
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
    if not folder and path.parent != ROOT / 'dist':
        return path.as_uri()
    # Chrome denies OPFS and cross-file script integrity checks on file://.
    # Use a synthetic secure origin for folder saves and the web build.
    origin = 'https://atlas.invalid/'

    def local(route):
        requested = unquote(urlsplit(route.request.url).path.lstrip('/'))
        target = (path.parent / requested).resolve()
        if requested == 'api/trial':
            route.fulfill(json={'state': 'disabled'})
        elif target == path or (target.parent in (path.parent / 'app', path.parent / 'static')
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
    expect(page.locator('#saveStatus')).to_have_text('저장 · 최근 작업')
    page.click('#saveStatus')
    expect(page.locator('#saveMenu')).to_be_visible()
    expect(page.locator('#draftMenu')).to_be_hidden()
    page.click('#browseDrafts')
    expect(page.locator('#draftMenu')).to_be_visible()
    expect(page.locator('#saveMenu')).to_be_hidden()
    page.locator('#draftList [data-resume]').first.click()
    expect(page.locator('#draftMenu')).not_to_be_visible()
    restored = export(page)
    assert restored['grid']['visible']
    assert [o['code'] for o in restored['objects']] == ['landscape.sapling', 'street_furniture.bench']
    assert {o['instanceId'] for o in restored['objects']} == set(ids)


def keep_example(open_tab):
    page = open_tab()
    click = page.click
    # Opening or dismissing the offer must not create a draft.
    click('#keepExample')
    expect(page.locator('#draftName')).to_have_value('서울 사거리 작업본')
    expect(page.locator('#saveNamed')).to_have_text('내 작업으로 저장')
    page.keyboard.press('Escape')
    click('#gridBtn')
    initial = export(page)
    def warns():
        return page.evaluate("!window.dispatchEvent(new Event('beforeunload', {cancelable:true}))")
    assert not warns()
    place(page, '벤치', 545, 255)
    assert warns()
    click('#undo')
    assert not warns()
    click('#redo')
    assert warns()
    edited = export(page)
    assert not warns()
    assert len(edited['objects']) == len(initial['objects']) + 1
    assert not page.evaluate('AtlasDrafts.list()')
    page.keyboard.press('Control+s')
    page.fill('#draftName', '   ')
    assert page.is_disabled('#saveNamed')
    title = '사거리 <벤치> 1안'
    page.fill('#draftName', '  ' + title + '  ')
    click('#saveNamed')
    state(page)
    expect(page.locator('#sceneTitle')).to_have_text(title)
    assert page.is_hidden('#exampleNote') and page.is_hidden('#saveMenu')
    assert title not in page.evaluate('JSON.stringify(history.state)')
    assert export(page) == edited
    # Saving did not reset the drawing, change the view or consume an undo step.
    click('#undo')
    state(page)
    assert export(page) == initial
    click('#redo')
    state(page)
    assert export(page) == edited
    original, = page.evaluate('AtlasDrafts.list()')
    assert original['title'] == title
    page.reload()
    state(page)
    assert export(page)['objects'] == edited['objects']

    # A name belongs only to this browser's draft, never to exported JSON.
    # Reloading before the first edit of a recent copy must not unlock the source.
    other = open_tab()
    expect(other.locator('#saveStatus')).to_have_text('저장 · 최근 작업')
    state(other, 'example')
    other.click('#saveStatus')
    expect(other.locator('#saveMenu')).to_be_visible()
    other.click('#browseDrafts')
    expect(other.locator('#draftList strong')).to_have_text(title)
    other.click('[data-resume]')
    state(other)
    other.reload()
    state(other)
    other.click('#save')
    expect(other.locator('#draftName')).to_have_value(title)
    assert other.is_disabled('#saveNamed')
    other.fill('#draftName', '사거리 2안')
    other.press('#draftName', 'Enter')
    state(other)
    assert export(other)['objects'] == edited['objects']
    copy, first = other.evaluate('AtlasDrafts.list()')
    assert first == original and copy['title'] == '사거리 2안'
    assert copy['id'] != first['id']
    other.click('#gridBtn')
    state(other)
    renamed, first = other.evaluate('AtlasDrafts.list()')
    assert first == original and renamed['id'] == copy['id'] and renamed['title'] == copy['title']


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
        click('[data-sky=night]')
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
    # The note says it already, so an example has no second save state.
    assert page.is_hidden('#saveStatus')
    click('#save')
    click('#startBlank')
    assert page.is_hidden('#exampleNote') and page.is_visible('#saveStatus')
    fresh = export(page)
    assert not fresh['objects'] and fresh['ink']['mode']=='diagram'
    assert fresh['environment']==page.evaluate('AtlasDaylight.presets.day')
    click('#undo')
    state(page, 'example')
    click('#redo')
    click('#saveStatus')
    click('#chooseFolder')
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
    expect(a.locator('#saveStatus')).to_have_text('자동 저장')
    assert a.evaluate('window.picks') == 0
    a.evaluate('window.cancelPicker = true')
    a.keyboard.press('Control+s')
    a.click('#chooseFolder')
    assert a.evaluate('window.picks') == 1
    if a.is_visible('#saveMenu'):
        a.keyboard.press('Escape')
    assert not files(a)
    a.evaluate('window.cancelPicker = false')
    a.keyboard.press('Control+s')
    a.click('#chooseFolder')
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
    # Renaming alone updates local metadata, with no write to the linked folder.
    a.click('#save')
    a.fill('#draftName', '나무 배치')
    a.click('#saveNamed')
    state(a)
    assert files(a)[first] == marker
    assert a.evaluate('AtlasDrafts.list()')[0]['title'] == '나무 배치'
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
    page.click('#saveStatus')
    page.click('#chooseFolder')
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
        if (request.url == 'https://atlas.invalid/api/trial' and request.method == 'POST' and
                request.post_data_json == {'action': 'status'} and request.headers.get('x-atlas-request') == 'trial'):
            return
        if request.method != 'GET' or (target.scheme in ('http', 'https') and
                                       target.netloc != urlsplit(url).netloc):
            errors.append((request.method, target.netloc))

    context.on('request', audit_request)

    def open_tab():
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url, timeout=40000)
        # Hidden for an untouched example, but the page is ready once it is set.
        expect(page.locator('#saveStatus')).to_have_attribute('data-state', re.compile('.'))
        return page

    try:
        task(open_tab)
        assert not errors, errors
        print('PASS', source, '·', {
            examples: 'three example scenes, manual download, new project, undo, redo and local import',
            keep_example: 'keep an edited example, undo, redo, reload and name a separate recent copy',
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
            for task in (examples, keep_example, recover, stale, folders, interrupted, forget):
                check(chrome, entry, task)
        chrome.close()
