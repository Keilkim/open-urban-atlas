"""What a new thing or a copy is about to hide is told before it is put down.

A street, a stream, an alley or a junction may take the ground from the posts of a
crossing that is there already. The hint before the press, the label during it and the
sentence afterwards have to agree with the drawing. All cases run, and what was told
wrongly is listed at the end. `--tree DIR` checks another copy, `--steps N` sets how
many things are put down at random.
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

    STREAM, ALLEY, FORK, BENCH = 'water.stream', 'road.alley', 'road.intersection.three_way', 'street_furniture.bench'
    frames = lambda: page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
    shown = lambda: '' if page.is_hidden('#readout') else label.inner_text()

    def choose(code):
        press('Escape')
        page.click('[data-shelf="road"]')
        page.click(f'#tiles [data-code="{code}"]')

    def lost(before, after):
        """Whether a crossing that is still there has fewer posts, and what was deleted."""
        had, has = page.evaluate(POSTS, before), page.evaluate(POSTS, after)
        left = {o['instanceId'] for o in after}
        return any(has[i] < n for i, n in had.items() if i in has), [NAMES[o['code']] for o in before if o['instanceId'] not in left and o['code'] in NAMES]

    def compare(name, before, after, said, **told_before):
        nonlocal told
        told += 1
        hides, gone = lost(before, after)
        fits = (SAID in said) == hides and all((HIDES in text) == hides for text in told_before.values())
        fits = fits and all(n in text for n in gone for text in [said, *told_before.values()])
        if not fits or 'random' not in name:
            print('  ', 'ok   ' if fits else 'WRONG', name, '|', '+'.join(gone + ['post hidden'] * hides) or 'nothing', '|', ' | '.join(f'{k}: {v}' for k, v in told_before.items()), '| said:', said, flush=True)
        if not fits:
            wrong.append([name, hides, gone, told_before, said])
        return hides

    def there_and_back(name, before, after):
        press('Escape')
        press('Control+z')
        assert objects() == before, [name, 'undo']
        press('Control+y')
        assert objects() == after, [name, 'redo']
        press('Control+z')

    lot = lambda y, x=0, n=10: [WALK, x, y, 0, dict(repeat=n, walkHeightMm=150, site=True, pavingGroup='yard')]
    street = [ROAD, 0, 0, 0, dict(repeat=5, roadWidthMm=7200)]
    crossing = [CROSSING, 6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=True)]
    silent = [CROSSING, 6000, 0, 0, dict(roadWidthMm=7200, widthMm=3000, signals=False)]
    grounds = dict(lot=[street, lot(5100), lot(8100)], walk=[street, *([WALK, 0, y, 0, dict(repeat=10, walkHeightMm=150)] for y in (-5100, 5100))])
    saved = None
    for ground, floor in grounds.items():
        for case, more in dict(hidden=[crossing], both=[crossing, [BENCH, 3000, 5600]], silent=[silent]).items():
            before = reopen(floor + more)
            for code, near in ((ROAD, (6000, 5600)), (STREAM, (6000, 5600)), (ALLEY, (6000, 5600)), (FORK, (6000, 5600))):
                choose(code)
                far = point(-3000, 24000)
                mouse.move(*point(*near), steps=3)
                frames()
                close = hint.inner_text()
                # Away from there the hint does not go on about it.
                mouse.move(*far, steps=3)
                frames()
                if HIDES in hint.inner_text():
                    wrong.append([ground, case, code, 'the hint stays', hint.inner_text()])
                mouse.move(*point(*near), steps=3)
                frames()
                assert objects() == before, 'hovering changes nothing'
                mouse.move(*point(*near))
                frames()
                if hint.inner_text() != close:
                    wrong.append([ground, case, code, 'the hint comes back', close, hint.inner_text()])
                mouse.down()
                frames()
                text = shown()
                mouse.up()
                said, after = hint.inner_text(), objects()
                assert after != before, [ground, case, code]
                compare(f'{ground} {case} {code} press', before, after, said, hint=close, **(dict(label=text) if text else {}))
                there_and_back(code, before, after)
                if code == ALLEY:
                    continue
                # Drawn along the street, taken back once with Escape before it is let go.
                for leave in (True, False):
                    choose(code)
                    mouse.move(*point(-3000, 6200))
                    mouse.down()
                    mouse.move(*point(12000, 6200), steps=6)
                    frames()
                    text = shown()
                    if leave:
                        press('Escape')
                    mouse.up()
                    if leave:
                        assert objects() == before, [code, 'Escape']
                said, after = hint.inner_text(), objects()
                compare(f'{ground} {case} {code} drawn', before, after, said, label=text)
                there_and_back(code, before, after)

    # A copy with the button of the properties. The original stays, only the copy hides.
    for case, more in dict(hidden=[crossing], both=[crossing, [CAR, -9000, 9000]]).items():
        for code, item, grab in ((STREAM, [STREAM, 0, -20000, 0, {}], (-3000, -20000)), (ROAD, [ROAD, 0, 26000, 0, dict(repeat=5, roadWidthMm=7200)], (-9000, 26000)),
                                 (ALLEY, [ALLEY, 0, 26000], (0, 26000))):
            before = reopen([*grounds['lot'], item, *more])
            near, away = {STREAM: ((0, 6500), (0, 42000)), ROAD: ((0, 7500), (0, -24000)), ALLEY: ((6000, 5600), (0, -24000))}[code]
            for to, name in ((near, 'near'), (away, 'far')):
                press('Escape')
                mouse.click(*point(*grab))
                if page.is_hidden('#copy'):
                    page.click('#toggleProperties')
                page.click('#copy')
                mouse.move(*point(*to), steps=5)
                frames()
                text = shown()
                mouse.click(*point(*to))
                said, after = hint.inner_text(), objects()
                assert after != before, [code, name, said]
                hides = compare(f'copy {case} {code} {name}', before, after, said, label=text)
                assert hides == (name == 'near'), [code, name, after]
                if hides and not saved:
                    saved = export()
                there_and_back(code, before, after)
    # Where a copy may not stand the label only says so.
    before = reopen([*grounds['lot'], crossing, [STREAM, 0, 26000, 0, {}]])
    mouse.click(*point(-3000, 26000))
    if page.is_hidden('#copy'):
        page.click('#toggleProperties')
    page.click('#copy')
    mouse.move(*point(0, 6500), steps=4)
    frames()
    text = shown()
    print('    not allowed there:', text, '|', page.inner_text('#obstacle'))
    if HIDES in text or 'blocked' not in label.get_attribute('class'):
        wrong.append(['not allowed there', text])
    press('Escape')
    assert objects() == before
    load(saved)
    assert objects() == saved['objects']

    # A card that is pulled out of the palette onto the drawing.
    before = reopen([*grounds['lot'], crossing])
    for code in (ROAD, STREAM, ALLEY, FORK):
        press('Escape')
        page.click('[data-shelf="road"]')
        card = page.locator(f'#tiles [data-code="{code}"]')
        card.scroll_into_view_if_needed()
        card = card.bounding_box()
        mouse.move(card['x'] + card['width'] / 2, card['y'] + card['height'] / 2)
        mouse.down()
        mouse.move(*point(6000, 5600), steps=12)
        frames()
        # Some are held over the drawing as if pressed already, with the label at the hand.
        close = shown() or hint.inner_text()
        mouse.up()
        said, after = hint.inner_text(), objects()
        assert after != before, [code, 'card', close, said, page.inner_text('#obstacle')]
        compare(f'card {code}', before, after, said, hint=close)
        there_and_back(code, before, after)

    # At random in a small quarter, where streets, walks, lots and crossings meet.
    quarter = [[ROAD, 0, 0, 0, dict(repeat=7, roadWidthMm=7200)], [ROAD, 1500, 0, 90, dict(repeat=6, roadWidthMm=7200)]] + \
        [[WALK, x, y, 0, dict(repeat=n, walkHeightMm=150)] for x, n in ((-13600, 7), (15100, 6)) for y in (-5100, 5100)] + \
        [lot(y, -13600, 5) for y in (8100, 11100)] + [[CROSSING, 12000, 0, 0, crossing[4]], [CROSSING, -12000, 0, 0, crossing[4]], [BENCH, 9200, 5700]]
    before, hand, seen = reopen(quarter), random.Random(5), dict(put=0, hidden=0)
    for step in range(int(sys.argv[sys.argv.index('--steps') + 1]) if '--steps' in sys.argv else 24):
        code, at = [ROAD, STREAM, ALLEY, FORK][step % 4], (hand.uniform(-18000, 18000), hand.uniform(-9000, 12000))
        choose(code)
        mouse.move(*point(*at), steps=2)
        frames()
        close = hint.inner_text()
        mouse.down()
        frames()
        text = shown()
        mouse.up()
        said, after = hint.inner_text(), objects()
        press('Escape')
        if after == before:
            continue
        seen['hidden'] += compare(f'random {step} {code} {[round(n) for n in at]}', before, after, said, hint=close, **(dict(label=text) if text else {}))
        seen['put'] += 1
        press('Control+z')
        assert objects() == before, [step, 'undo']
    print(f'   {told} things put down, {len(wrong)} told wrongly; at random {seen}')
    assert not errors, errors
    assert not wrong, json.dumps(wrong, ensure_ascii=False)
    page.close()
    print('PASS what a new thing or a copy hides is told before the press, during it and afterwards')


if __name__ == '__main__':
    with sync_playwright() as api:
        chrome = api.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
