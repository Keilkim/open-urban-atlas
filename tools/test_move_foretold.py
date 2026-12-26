"""What a move is about to delete, widen or hide is told before it is let go.

The label at the pointer has to name the same things as the drawing shows afterwards,
for a drag and for the button. Taking the move back changes nothing. All cases run,
and what was told wrongly is listed at the end. `--tree DIR` checks another copy.
"""
import json
import random
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(sys.argv[sys.argv.index('--tree') + 1]).resolve() if '--tree' in sys.argv else Path(__file__).resolve().parents[1]
ROAD, WALK, CROSSING, BIN, CAR = 'road.straight', 'sidewalk.paving', 'crossing.assembly', 'street_furniture.bin', 'vehicle.car'
HIDES, SAID = '신호등 숨김', '신호등 지주는 보도나 대지 위에만 서서 숨겼어요.'
NAMES = {BIN: '쓰레기통', 'street_furniture.bench': '벤치', 'landscape.ginkgo': '은행나무', CAR: '승용차'}
POSTS = """objects=>{
  const G=AtlasGround,layout=G.context(objects)
  return Object.fromEntries(objects.filter(o=>o.code==='crossing.assembly').map(o=>[o.instanceId,
    G.expand(G.attach(o,layout)).parts.filter(p=>p.code==='traffic_control.signal.pole').length]))
}"""


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors, wrong, told = [], [], 0
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    mouse, click, press = page.mouse, page.click, page.keyboard.press
    hint, label = page.locator('#hint'), page.locator('#readout')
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
        page.set_input_files('#sceneFile', dict(name='foretold.json', mimeType='application/json', buffer=json.dumps(data).encode()))
        page.wait_for_function('n=>document.querySelectorAll("#draw .unit").length>=n', arg=1)

    def reopen(items):
        made = page.evaluate("""items=>items.map(([code,x,y,rotation=0,options],i)=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create('t'+i,code,x,y,rotation,0,options),version,sha256}
        })""", items)
        click('#blank')
        load({**export(), 'objects': made})
        for button in ('#fit', '#decrease', '#decrease'):
            click(button)
        opened = objects()
        assert len(opened) == len(items), hint.inner_text()
        return opened

    def take(how, start, end):
        """Hold the thing over the new place without letting go."""
        press('Escape')
        mouse.click(*start)
        if how == 'drag':
            mouse.move(*start)
            mouse.down()
        else:
            click('#moveHere')
        mouse.move(*end, steps=7)
        page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        return '' if page.is_hidden('#readout') else label.inner_text()

    def let_go(how, end):
        mouse.up() if how == 'drag' else mouse.click(*end)

    def happened(before, after):
        left, had, has = {o['instanceId'] for o in after}, page.evaluate(POSTS, before), page.evaluate(POSTS, after)
        lots = lambda items: {o['instanceId'] for o in items if o['code'] == WALK and o['options'].get('site')}
        return dict(gone=[NAMES[o['code']] for o in before if o['instanceId'] not in left and o['code'] in NAMES],
                    wider=bool(lots(after) - lots(before)), hides=any(has[i] < n for i, n in had.items() if i in has))

    def compare(name, text, said, facts):
        """The label against the drawing afterwards, and against the sentence."""
        nonlocal told
        told += 1
        fits = (HIDES in text) == facts['hides'] and all(n in text for n in facts['gone']) and ('지움' in text) == bool(facts['gone'])
        fits = fits and (SAID in said) == facts['hides'] and all(n + ' 1개' in said for n in facts['gone'])
        if facts['wider'] and name.split()[-1] != 'random':
            fits = fits and '옆 대지 넓힘' in text
        what = '+'.join(facts['gone'] + ['wider lot'] * facts['wider'] + ['post hidden'] * facts['hides']) or 'nothing'
        if not fits or name.split()[-1] != 'random':
            print('  ', 'ok   ' if fits else 'WRONG', name, '|', what, '| label:', text, '| said:', said, flush=True)
        if not fits:
            wrong.append([name, what, text, said])
        return what

    lot = lambda y, x=0, n=10: [WALK, x, y, 0, dict(repeat=n, walkHeightMm=150, site=True, pavingGroup='yard')]
    street = [ROAD, 0, 0, 0, dict(repeat=5, roadWidthMm=7200)]
    crossing = [CROSSING, 6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]
    silent = [CROSSING, 6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=False)]
    yard, bin_ = [street, lot(5100), lot(8100)], lambda x, y: [BIN, x, y]
    # name: things, where the street goes (its middle), what follows from it
    cases = {
        'nothing': (yard, (0, -20000), 'nothing'),
        'deleted': (yard + [bin_(-6000, -20000)], (0, -20000), '쓰레기통'),
        'hidden': (yard + [crossing], (0, -20000), 'post hidden'),
        'deleted, hidden': (yard + [crossing, bin_(-6000, -20000)], (0, -20000), '쓰레기통+post hidden'),
        'wider': (yard + [crossing], (0, -10800), 'wider lot'),
        'wider, deleted': (yard + [crossing, bin_(-6000, -10800)], (0, -10800), '쓰레기통+wider lot'),
        'wider, hidden': (yard + [crossing], (7500, -10800), 'wider lot+post hidden'),
        'all three': (yard + [crossing, bin_(-6000, -10800)], (7500, -10800), '쓰레기통+wider lot+post hidden'),
        'no signals': (yard + [silent, bin_(-6000, -20000)], (0, -20000), '쓰레기통'),
    }
    saved = None
    for how in ('drag', 'button'):
        for case, (items, (x, y), expected) in cases.items():
            before = reopen(items)
            grip = (-9000, 0) if how == 'drag' else (0, 0)
            start, end = point(-9000, 0), point(x + grip[0], y)
            # Taken back with Escape, nothing has changed and there is nothing more to undo.
            could = page.is_disabled('#undo'), page.is_disabled('#redo')
            take(how, start, end)
            press('Escape')
            if how == 'drag':
                mouse.up()
            assert objects() == before and (page.is_disabled('#undo'), page.is_disabled('#redo')) == could, [how, case, 'Escape']
            assert page.is_hidden('#readout'), [how, case, 'the label goes with Escape']
            text = take(how, start, end)
            let_go(how, end)
            said, after = hint.inner_text(), objects()
            assert compare(how + ' ' + case, text, said, happened(before, after)) == expected, [how, case, after]
            press('Escape')
            press('Control+z')
            assert objects() == before, [how, case, 'undo']
            press('Control+y')
            assert objects() == after, [how, case, 'redo']
            if (how, case) == ('button', 'all three'):
                saved = export()
    load(saved)
    assert objects() == saved['objects']

    # Other reasons why a post finds no place: the ground beside the crossing is too
    # short, too shallow, or goes away itself.
    long = [WALK, 0, 5100, 0, dict(repeat=10, walkHeightMm=150)]
    for how in ('drag', 'button'):
        for case, items, grab, by, expected in (
                ('crossing past the end of the walk', [street, [WALK, -3000, 5100, 0, dict(repeat=6, walkHeightMm=150)], [CROSSING, -6000, 0, 0, crossing[4]]], (-6000, 0), (10500, 0), 'post hidden'),
                ('crossing along the walk', [street, long, [CROSSING, -6000, 0, 0, crossing[4]]], (-6000, 0), (9000, 0), 'nothing'),
                ('crossing on empty ground', [street, long, [CROSSING, -6000, 0, 0, crossing[4]]], (-6000, 0), (6000, -20000), None),
                ('lot taken away', [street, lot(5100), crossing], (-3000, 5100), (0, 9000), 'post hidden')):
            before = reopen(items)
            start, end = point(*grab), point(grab[0] + by[0], grab[1] + by[1])
            if how == 'button' and grab == (-3000, 5100):
                end = point(0, 14100)
            text = take(how, start, end)
            let_go(how, end)
            said, after = hint.inner_text(), objects()
            facts = happened(before, after)
            compare(f'{how} {case}', text, said, facts)
            assert after != before and (expected is None or facts['hides'] == (expected == 'post hidden')), [how, case, facts, after]
            press('Escape')
            press('Control+z')
            assert objects() == before

    # A stream is laid anew at every step, which is another way through the editor.
    for how in ('drag', 'button'):
        for case, more, y, expected in (('stream both', [crossing, [CAR, -6000, 9000]], 10000, '승용차+post hidden'), ('stream hidden', [crossing], 10000, 'post hidden'),
                                        ('stream deleted', [[CAR, -6000, 9000]], 10000, '승용차'), ('stream nothing', [crossing], 17000, 'nothing')):
            before = reopen([['water.stream', 0, 20000, 0, {}], street, lot(5100), *more])
            grip = -3000 if how == 'drag' else 0
            start, end = point(-3000, 20000), point(grip, y)
            text = take(how, start, end)
            let_go(how, end)
            said, after = hint.inner_text(), objects()
            assert compare(f'{how} {case}', text, said, happened(before, after)) == expected, [how, case, after]
            press('Escape')
            press('Control+z')
            assert objects() == before, [how, case, 'undo']

    # Turned by its handle: the crossing leaves the lot, the street comes to lie on the bin.
    left, below = [CROSSING, -6000, 0, 0, crossing[4]], bin_(200, -10000)
    for case, more, expected in (('both', [left, below], '쓰레기통+post hidden'), ('deleted', [below], '쓰레기통'), ('hidden', [left], 'post hidden'), ('nothing', [], 'nothing')):
        before = reopen(yard + more)
        press('Escape')
        mouse.click(*point(9000, 0))
        box, (x, y) = page.locator('#turnObject').bounding_box(), point(0, 0)
        grip = [box['x'] + box['width'] / 2, box['y'] + box['height'] / 2]
        mouse.move(*grip)
        mouse.down()
        end = [x - (grip[1] - y), y + (grip[0] - x)]
        mouse.move(*end, steps=9)
        text = label.inner_text()
        mouse.up()
        said, after = hint.inner_text(), objects()
        assert after[0]['rotation'] % 180 == 90, [case, after[0]]
        assert compare('turn ' + case, text, said, happened(before, after)) == expected, [case, after]
        press('Escape')
        press('Control+z')
        assert objects() == before, ['turn', case, 'undo']

    # The word goes again where nothing is hidden, as at the start.
    before = reopen(yard + [crossing])
    start, far = point(-9000, 0), point(-9000, -20000)
    for how in ('drag', 'button'):
        shown = [take(how, start, far)]
        for place in ([start[0] + 1, start[1]], far, point(-9000, -10800)):
            mouse.move(*place, steps=5)
            shown.append('' if page.is_hidden('#readout') else label.inner_text())
        press('Escape')
        mouse.up()
        print('   ', how, 'there and back:', shown)
        if [HIDES in text for text in shown] != [True, False, True, False]:
            wrong.append([how, 'there and back', shown])
        assert objects() == before

    # Things moved about at random in a small quarter: the label and the drawing agree.
    quarter = [[ROAD, 0, 0, 0, dict(repeat=7, roadWidthMm=7200)], [ROAD, 1500, 0, 90, dict(repeat=6, roadWidthMm=7200)]] + \
        [[WALK, x, y, 0, dict(repeat=n, walkHeightMm=150)] for x, n in ((-13600, 7), (15100, 6)) for y in (-5100, 5100)] + \
        [lot(y, -13600, 5) for y in (8100, 11100)] + [
            [CROSSING, 12000, 0, 0, crossing[4]], [CROSSING, -12000, 0, 0, crossing[4]], [BIN, 12500, -5600],
            ['street_furniture.bench', 9200, 5700], ['landscape.ginkgo', -9000, 5900], [CAR, -5000, 1800]]
    state, hand, seen = reopen(quarter), random.Random(7), dict(moved=0, hidden=0, deleted=0)
    for step in range(int(sys.argv[sys.argv.index('--steps') + 1]) if '--steps' in sys.argv else 24):
        how, item = ('drag', 'button')[step % 2], hand.choice(state)
        l, t, r, b = page.evaluate('o=>AtlasConstraints.bounds(o)', item)
        start = point(l + (r - l) * hand.uniform(.3, .7), t + (b - t) * hand.uniform(.3, .7), item['options'].get('walkHeightMm', 0))
        end = [start[0] + hand.uniform(-240, 240), start[1] + hand.uniform(-160, 160)]
        if not all(340 < p[0] < 1130 and 200 < p[1] < 800 for p in (start, end)):
            click('#fit')
            click('#decrease')
            continue
        press('Escape')
        mouse.click(*start)
        if page.is_hidden('#moveHere'):
            continue
        text = take(how, start, end)
        let_go(how, end)
        said = hint.inner_text()
        press('Escape')
        after = objects()
        if after != state:
            facts = happened(state, after)
            compare(f'{how} step {step} {item["code"]} random', text, said, facts)
            seen['moved'] += 1
            seen['hidden'] += facts['hides']
            seen['deleted'] += bool(facts['gone'])
        state = after
    print(f'   {told} moves compared, {len(wrong)} told wrongly; at random {seen}')
    assert not errors, errors
    assert not wrong, json.dumps(wrong, ensure_ascii=False)
    page.close()
    print('PASS the label before letting go names what the move deletes, widens and hides')


if __name__ == '__main__':
    with sync_playwright() as api:
        chrome = api.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
