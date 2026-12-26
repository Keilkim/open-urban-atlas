"""What a move deleted and what it hid are both told, however the thing was moved.

A bin under the new place of a street goes, and the post of a signal goes when the
street leaves the ground it stood on. Drag, button, arrow keys and turning each say
one, the other, both or neither, and one undo brings all of it back. All cases run,
and what was told wrongly is listed at the end. `--tree DIR` checks another copy.
"""
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(sys.argv[sys.argv.index('--tree') + 1]).resolve() if '--tree' in sys.argv else Path(__file__).resolve().parents[1]
ROAD, WALK, CROSSING, BIN = 'road.straight', 'sidewalk.paving', 'crossing.assembly', 'street_furniture.bin'
CAR = 'vehicle.car'
NAMES = {BIN: '쓰레기통', CAR: '승용차'}
HID, UNDO = '신호등 지주는 보도나 대지 위에만 서서 숨겼어요.', '실행 취소로 되돌릴 수 있어요.'


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors, wrong, cases_run = [], [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    mouse, click, press = page.mouse, page.click, page.keyboard.press
    hint = page.locator('#hint')
    page.goto((ROOT / 'index.html').as_uri(), timeout=40000)

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(node,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(node.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def export():
        click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())

    def objects():
        return export()['objects']

    def load(data):
        page.set_input_files('#sceneFile', dict(name='moved.json', mimeType='application/json', buffer=json.dumps(data).encode()))
        page.wait_for_function('n=>document.querySelectorAll("#draw .unit").length>=n', arg=1)

    def reopen(items):
        made = page.evaluate("""items=>items.map(([code,x,y,rotation=0,options],i)=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create('t'+i,code,x,y,rotation,0,options),version,sha256}
        })""", items)
        click('#blank')
        load({**export(), 'objects': made})
        click('#fit')
        click('#decrease')
        click('#decrease')
        opened = objects()
        assert len(opened) == len(items), hint.inner_text()
        return opened

    def shown():
        """Posts on the drawing."""
        return page.evaluate("""()=>{
          const objects=JSON.parse(JSON.stringify(window.__objects)),G=AtlasGround,layout=G.context(objects)
          return objects.filter(o=>o.code==='crossing.assembly').reduce((n,o)=>n+
            G.expand(G.attach(o,layout)).parts.filter(p=>p.code==='traffic_control.signal.pole').length,0)
        }""")

    def posts(items):
        page.evaluate('o=>{window.__objects=o}', items)
        return shown()

    def choose(x, y):
        press('Escape')
        mouse.click(*point(x, y))

    def drag(start, end):
        choose(*start)
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=9)
        mouse.up()

    def button(start, end):
        choose(*start)
        click('#moveHere')
        mouse.move(*point(*end), steps=5)
        mouse.click(*point(*end))

    def told(label, before, after, said=None):
        """The words name what is gone from the drawing, and only that."""
        said = hint.inner_text() if said is None else said
        left = {o['instanceId'] for o in after}
        gone = [NAMES[o['code']] for o in before if o['instanceId'] not in left]
        hid = posts(after) < posts(before)
        named = re.findall(r'(\S+) (\d+)개를 지웠어요\.', said)
        fits = (named == [(name, '1') for name in gone] and (HID in said) == hid and said.count(UNDO) <= 1
                and (UNDO in said or not gone) and ('횡단보도 옆에 보도를 깔면' in said) == (hid and not gone))
        box, room = hint.bounding_box(), page.viewport_size
        fits = fits and box['x'] >= 0 and box['x'] + box['width'] <= room['width'] and box['y'] + box['height'] <= room['height']
        what = '+'.join(gone + ['post'] * hid) or 'nothing'
        cases_run.append(label)
        print('  ', 'ok   ' if fits else 'WRONG', label, '| gone or hidden:', what, '| said:', said, flush=True)
        if not fits:
            wrong.append([label, what, said])
        return what

    def back_and_forth(label, before, after):
        press('Escape')
        press('Control+z')
        assert objects() == before, [label, 'one undo brings all of it back']
        assert '지웠어요' not in hint.inner_text() and HID not in hint.inner_text(), [label, 'old words after undo', hint.inner_text()]
        press('Control+y')
        assert objects() == after, [label, 'redo']
        press('Control+z')
        assert objects() == before, [label, 'second undo']

    lot = lambda y: [WALK, 0, y, 0, dict(repeat=10, walkHeightMm=150, site=True, pavingGroup='yard')]
    street = [ROAD, 0, 0, 0, dict(repeat=5, roadWidthMm=7200)]
    crossing = [CROSSING, 6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]
    ground = [street, lot(5100), lot(8100)]
    # As far as this the lot in front does not grow along. At 12 m it does, and keeps the post.
    far, near = -20000, -12000
    cases = dict(both=([crossing, [BIN, -6000, far]], far), bin=([[BIN, -6000, far]], far), post=([crossing], far),
                 none=([], far), grown=([crossing, [BIN, -6000, near]], near))
    expected = dict(both='쓰레기통+post', bin='쓰레기통', post='post', none='nothing', grown='쓰레기통')
    saved = None
    for how, move in dict(drag=drag, button=button).items():
        for case, (more, to) in cases.items():
            label = how + ' ' + case
            before = reopen(ground + more)
            assert (posts(before) > 0) == (case in ('both', 'post', 'grown')), label
            move((-9000, 0), (-9000, to))
            said, after = hint.inner_text(), objects()
            assert after[0]['position'][1] < -9000 and told(label, before, after, said) == expected[case], [label, after]
            back_and_forth(label, before, after)
            if label == 'drag both':
                press('Control+y')
                saved = export()

    # Turning takes the crossing off the lot, and the street comes to lie on the bin.
    left = [CROSSING, -6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]
    bin_ = [BIN, 200, -10000]
    for case, more in dict(both=[left, bin_], bin=[bin_], post=[left], none=[]).items():
        label = 'turn ' + case
        before = reopen(ground + more)
        choose(9000, 0)
        press('r')
        said, after = hint.inner_text(), objects()
        assert after[0]['rotation'] == 90 and told(label, before, after, said) == expected[case], [label, after]
        back_and_forth(label, before, after)

    # Arrow keys take small steps, and one undo takes back a quick row of them. So the
    # words count from the first step: what the fourth deleted is still told at the ninth.
    def arrows(label, items, at, steps, what):
        before = reopen(items)
        choose(*at)
        said = []
        for key, count in steps:
            for _ in range(count):
                press(key)
            said.append(hint.inner_text())
        stopped = page.inner_text('#obstacle') if page.is_visible('#obstacle') else ''
        after = objects()
        assert after != before and told(label, before, after, said[-1]) == what, [label, after]
        back_and_forth(label, before, after)
        return said, stopped

    stream = lambda *more: [['water.stream', 0, 20000, 0, {}], street, lot(5100), *more]
    car, up, down = [CAR, -6000, 9000], 'Shift+ArrowUp', 'Shift+ArrowDown'
    said, _ = arrows('arrows both', stream(crossing, car), (-3000, 20000), [(up, 4), (up, 4)], '승용차+post')
    if not ('승용차 1개를 지웠어요.' in said[0] and HID not in said[0]):
        wrong.append(['arrows both, after four steps', said[0]])
    arrows('arrows deleted', stream(car), (-3000, 20000), [(up, 8)], '승용차')
    arrows('arrows post', [street, lot(5100), crossing], (-3000, 5100), [(down, 2)], 'post')
    arrows('arrows none', stream(crossing, car), (-3000, 20000), [(up, 2)], 'nothing')
    # A thing that would come back into place while the steps go on is not told as gone.
    arrows('arrows there and back', stream(crossing, car), (-3000, 20000), [(up, 8), (down, 8), ('Shift+ArrowRight', 1)], 'nothing')
    # A street stops in front of a bin instead of deleting it, and says why.
    _, stopped = arrows('arrows stopped', ground + [crossing, [BIN, -6000, -6000]], (-9000, 0), [('Shift+ArrowRight', 5)], 'nothing')
    assert '쓰레기통' in stopped, stopped

    # What was saved after the move opens as it was, with one post less, and the copy
    # that the browser keeps does too.
    load(saved)
    assert objects() == saved['objects'] and posts(saved['objects']) == 0
    press('Escape')
    choose(-9000, -20000)
    press('Shift+ArrowUp')
    kept = objects()
    page.wait_for_function("()=>document.querySelector('#saveStatus').textContent==='브라우저 저장됨'")
    page.reload(timeout=40000)
    page.wait_for_function('n=>document.querySelectorAll("#draw .unit").length>=n', arg=1)
    if page.is_visible('#resumeLast'):
        page.click('#resumeLast')
    page.wait_for_function("n=>document.querySelectorAll('#draw .unit').length>=n", arg=len(kept) - 1)
    assert objects() == kept, 'the copy of the browser'
    print(f'   {len(cases_run)} cases, {len(wrong)} told wrongly')
    assert not errors, errors
    assert not wrong, json.dumps(wrong, ensure_ascii=False)
    page.close()
    print('PASS a move tells what it deleted and what it hid: drag, button, turning, arrow keys, undo, redo, file and reload')


if __name__ == '__main__':
    with sync_playwright() as api:
        chrome = api.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
