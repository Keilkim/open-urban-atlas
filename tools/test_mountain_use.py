"""Mountains in the real page: joining, drawing from corner to corner, what stays off them, moving, undo, saving, export."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HILL, WALK = 'landscape.mountain', 'sidewalk.paving'


def check(browser, source, phone=False):
    size = dict(width=390, height=844) if phone else dict(width=1400, height=860)
    context = browser.new_context(viewport=size, accept_downloads=True, has_touch=phone, is_mobile=phone)
    p = context.new_page()
    p.set_default_timeout(7000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto((ROOT / source).as_uri(), timeout=40000)
    p.wait_for_function("window.ATLAS&&document.querySelector('#save')")

    def at(x, y, z=0):
        return p.locator('#world').evaluate("""(w,[x,y,z])=>{
          const q=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(w.getScreenCTM());return [q.x,q.y]}""", [x, y, z])

    def fetch(button):
        p.click('#save')
        with p.expect_download() as d:
            p.click(button)
        return d.value.path().read_bytes()

    scene = lambda: json.loads(fetch('#jsonOut'))
    objects = lambda: scene()['objects']
    hills = lambda: [o for o in objects() if o['code'] == HILL]
    tap = lambda x, y, z=0: p.touchscreen.tap(*at(x, y, z)) if phone else p.mouse.click(*at(x, y, z))

    def blank():
        p.click('#blank')
        for _ in range(3):
            p.click('#decrease')

    def choose(words, card):
        p.fill('#query', words)
        p.click(f'#tiles {card}')

    def load(*rows):
        doc = {**empty, 'objects': [dict(p.evaluate("""([i,c,x,y,o])=>{const {version,sha256}=ATLAS.items[c]
          return {...Recipes.create('t'+i,c,x,y,0,0,o),version,sha256}}""", [i, *row])) for i, row in enumerate(rows)]}
        p.set_input_files('#sceneFile', dict(name='hills.json', mimeType='application/json', buffer=json.dumps(doc).encode()))
        p.wait_for_selector('#draw .unit', state='attached')
        # It is shown as large as it fits. Make room to begin beside it.
        for _ in range(3):
            p.click('#decrease')

    def undo():
        p.click('#undo')

    blank()
    empty = scene()
    choose('산', f'[data-code="{HILL}"]')
    tap(-8000, 0)
    # The next one goes right against the first, in line, however carelessly it is aimed.
    first, = hills()
    x, y, _ = first['position']
    choose('산', f'[data-code="{HILL}"]')
    tap(x+12900, y+500)
    second = hills()[1]
    assert second['position'][:2] == [x+12000, y], second
    choose('산', f'[data-code="{HILL}"]')
    tap(x+300, y+5200)
    third = hills()[2]
    assert max(abs(a-b) for a, b in zip(third['position'], first['position'])) == 12000, third
    assert p.evaluate('list=>AtlasMountains.groups(list).length', hills()) == 1
    undo()
    undo()
    assert hills() == [first]

    if not phone:
        # From corner to corner. The first corner is where the hand went down.
        blank()
        choose('산', f'[data-code="{HILL}"]')
        p.mouse.move(*at(-9000, -6000))
        p.mouse.down()
        p.mouse.move(*at(11000, 8000), steps=8)
        p.mouse.up()
        p.keyboard.press('Escape')
        drawn, = hills()
        assert (drawn['options']['widthMm'], drawn['options']['depthMm']) == (20000, 14000), drawn
        assert max(abs(a-b) for a, b in zip(drawn['position'], (1000, 1000))) <= 100, drawn

        def stroke(words, card, start, end):
            choose(words, card)
            p.mouse.move(*at(*start))
            p.mouse.down()
            p.mouse.move(*at(*end), steps=10)
            p.wait_for_timeout(100)
            told = p.inner_text('#readout')
            p.mouse.up()
            said = p.inner_text('#hint')
            p.keyboard.press('Escape')
            p.keyboard.press('Escape')
            return told, said

        # A lot leaves it out, and people and cars keep off.
        load([HILL, 0, 0, {}])
        _, said = stroke('대지', '[data-brush="site"]', (-16000, 2000), (16000, 10000))
        assert '산 자리는 비우고' in said, said
        peak, *rest = objects()
        assert rest and p.evaluate('([a,list])=>list.every(b=>!(AtlasConstraints.overlapArea(a,b)>1))', [peak, rest]), rest
        # It blocks nothing that goes on: a street, a sidewalk and a stream part it, and it
        # closes again with one step back.
        shown = lambda: p.locator('#draw .unit').evaluate_all('us=>us.map(u=>u.innerHTML).sort().join("")')
        for words, card, half, says in (('차도', '[data-code="road.straight"]', 3600, '산을 갈라 길을 냈어요'),
                                        ('보도', f'[data-code="{WALK}"]', 1500, '산을 갈라 보도를 냈어요'),
                                        ('하천', '[data-code="water.stream"]', 5000, '산을 갈라 물길을 냈어요')):
            load([HILL, 0, 0, dict(widthMm=30000, depthMm=30000)])
            before, was = objects(), shown()
            told, said = stroke(words, card, (-24000, 0), (24000, 0))
            assert says in said, (words, told, said)
            after = objects()
            assert after[0] == before[0] and len(after) > 1, (words, after)
            left = p.evaluate('list=>AtlasMountains.left(list[0],list)', after)
            assert len(left) == 2 and all(b[2]-b[0] == 30000 and min(abs(b[1]), abs(b[3])) >= half for b in left), (words, left)
            assert shown() != was
            undo()
            assert objects() == before and shown() == was, words
        # A wider street takes more of it and does not push it away.
        load([HILL, 0, 9700, {}], ['road.straight', 0, 0, dict(lengthMm=40000)])
        p.mouse.click(*at(-17500, -900))
        p.evaluate("""()=>{const n=document.querySelector('#roadWidth');n.value='13200';n.dispatchEvent(new Event('change',{bubbles:true}))}""")
        hill, street = objects()
        assert street['options']['roadWidthMm'] == 13200 and hill['position'][:2] == [0, 9700], (hill, street)
        # One put in front of the end of a street says that the street can go on.
        load(['road.straight', -16000, 0, dict(lengthMm=30000)])
        choose('산', f'[data-code="{HILL}"]')
        p.mouse.move(*at(4900, 0))
        p.mouse.click(*at(5000, 0))
        assert '산을 갈라 지나가요' in p.inner_text('#hint'), p.inner_text('#hint')
        p.keyboard.press('Escape')
        # A river takes its course over the end of a street, which then ends at the bank.
        load(['road.straight', -12000, 0, dict(lengthMm=30000)], ['vehicle.car', -20000, 1700, {}])
        before = objects()
        told, said = stroke('하천', '[data-code="water.stream"]', (3000, -22000), (3000, 22000))
        assert '물가에서' in told and '물가에서 끝냈어요' in said, (told, said)
        street, car, river = objects()
        bank = river['position'][0] - p.evaluate('o=>AtlasStreams.shape(o).half', river)
        end = street['position'][0] + street['options']['lengthMm']/2
        assert abs(end-bank) < 20 and river['options']['widthMm'] >= 43000 and car == before[1], (street, river)
        undo()
        assert objects() == before
        for words, code in (('보행자', 'people.walking'), ('승용차', 'vehicle.car')):
            load([HILL, 0, 0, {}])
            choose(words, f'[data-code="{code}"]')
            p.mouse.move(*at(300, 200))
            p.mouse.move(*at(500, 400))
            p.mouse.click(*at(500, 400))
            inside = [o for o in objects()[1:] if max(abs(n) for n in o['position'][:2]) < 6000]
            assert not inside, inside
            p.keyboard.press('Escape')
        # Drawn from inside a lot it is refused, and the reason can be read.
        load(*[[WALK, 0, y, dict(repeat=4, site=True, pavingGroup='lot')] for y in (-4500, -1500, 1500, 4500)])
        before = objects()
        choose('산', f'[data-code="{HILL}"]')
        p.mouse.move(*at(-3000, -3000))
        p.mouse.down()
        p.mouse.move(*at(12000, 9000), steps=8)
        assert '대지 위에는 산을' in p.inner_text('#obstacle')
        p.mouse.up()
        p.keyboard.press('Escape')
        assert objects() == before
        # What stands where it is put down goes, and comes back with one step.
        load(['people.walking', 2000, 2000, {}], ['landscape.tree', -2000, -2000, {}], ['people.walking', 14000, 0, {}])
        before = objects()
        choose('산', f'[data-code="{HILL}"]')
        p.mouse.move(*at(-200, 0))
        p.mouse.click(*at(0, 0))
        after = objects()
        assert [o['code'] for o in after] == ['people.walking', HILL] and '지웠어요' in p.inner_text('#hint'), after
        undo()
        assert objects() == before
        p.keyboard.press('Escape')

        # Moved away from its neighbour both close. One step brings them together again.
        load([HILL, 0, 0, {}], [HILL, 12000, 0, {}])
        pair = objects()
        shapes = lambda: p.locator('#draw .unit').evaluate_all("us=>us.map(u=>u.innerHTML).sort().join('')")
        joined = shapes()
        p.mouse.click(*at(12000, 0, 2500))
        p.mouse.move(*at(12000, 0, 2500))
        p.mouse.down()
        p.mouse.move(*at(26000, 0, 2500), steps=10)
        p.mouse.up()
        p.keyboard.press('Escape')
        apart = objects()
        assert apart[0] == pair[0] and apart[1]['position'][0] >= 25000 and shapes() != joined, apart
        undo()
        assert objects() == pair and shapes() == joined

    # A saved one opens as it was, with nothing of the picture in the file.
    load([HILL, 0, 0, dict(widthMm=30000, depthMm=20000, wood='pine')], [HILL, 21000, 0, dict(wood='autumn')])
    kept = scene()
    assert not {'hill', 'joined'} & {k for o in kept['objects'] for k in o['options']}, kept
    assert kept['objects'][0]['options'] == dict(widthMm=30000, depthMm=20000, wood='pine')
    p.set_input_files('#sceneFile', dict(name='again.json', mimeType='application/json', buffer=json.dumps(kept).encode()))
    p.wait_for_function("()=>document.querySelector('#hint').textContent.includes('작업본을 열었어요')")
    assert objects() == kept['objects']
    svg = fetch('#svgOut').decode()
    assert 'NaN' not in svg and len(svg) > 60000
    assert fetch('#pngOut')[:4] == b'\x89PNG'
    assert not errors, errors
    context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for source, phone in (('index.html', False), ('index.html', True), ('Open-Urban-Atlas.html', False)):
            check(browser, source, phone)
        browser.close()
    print('PASS: mountains join, are drawn from corner to corner, keep off lots, are parted by streets, sidewalks and rivers, move, undo, save and export')
