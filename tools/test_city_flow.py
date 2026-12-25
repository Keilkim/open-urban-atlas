"""Offline Chrome, starting empty. Use the controls and inspect real file exports after mistakes."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport={'width': 1440, 'height': 930}, accept_downloads=True, offline=True)
    page.set_default_timeout(6500)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    click, mouse = page.click, page.mouse

    def begin(tool):
        click('#blank')
        click({'Road': '#tiles [data-code="road.straight"]', 'Walk': '#tiles [data-code="sidewalk.paving"]',
               'Site': '#tiles [data-brush="site"]'}[tool])
        click('#decrease')

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM())
          return [Math.round(p.x),Math.round(p.y)]
        }""", [x, y, z])

    def drag(*path, steps=12, leave=False):
        mouse.move(*point(*path[0]))
        mouse.down()
        for xy in path[1:]:
            mouse.move(*point(*xy), steps=steps)
        if leave:
            mouse.move(95, 431, steps=10)
        mouse.up()

    def tap(*xyz):
        mouse.click(*point(*xyz))

    def objects():
        click('#save')
        with page.expect_download() as event:
            click('#jsonOut')
        return json.loads(event.value.path().read_bytes())['objects']

    def road():
        click('[data-shelf=road]')
        click('#tiles [data-code="road.straight"]')

    def choose(query, code):
        page.fill('#query', query)
        click(f'#tiles [data-code="{code}"]')

    try:
        page.goto((ROOT / source).as_uri(), timeout=30000)
        begin('Road')
        # A stroke that ends over the list is kept as far as the paper goes. It once
        # ran on below the list, where nobody saw it.
        drag((-5300, 0), (4100, 0), leave=True)
        drawn = objects()
        assert drawn and all(o['code'] == 'road.straight' for o in drawn), drawn
        ends = [point(o['position'][0] + side * o['options']['lengthMm'] / 2, o['position'][1])[0]
                for o in drawn if o['rotation'] % 180 == 0 for side in (-1, 1)]
        room = page.evaluate("document.querySelector('#library').getBoundingClientRect().right")
        lane = point(7200, 0)[0] - point(0, 0)[0]
        assert room - lane < min(ends) < room + lane, (ends, room, lane)
        click('#undo')
        assert objects() == []
        drag((-7200, 0), (7200, 0))
        original = objects()
        assert len(original) == 1
        road()
        drag((-5300, 300), (5200, 500))
        # A stroke along a street lays a second one flush beside it, never on it.
        assert '바로 옆에 붙여' in page.inner_text('#hint'), page.inner_text('#hint')
        both = [o['position'][1] for o in objects()]
        assert len(both) == 2 and abs(both[1] - both[0]) == 7200, both
        click('#undo')
        assert objects() == original
        click('#pointer')
        tap(0, 1500)
        click('#groundMode')
        click('#sectionStart')
        tap(0, 10300)
        assert page.is_disabled('#sectionApply')
        drag((-3500, 0), (3500, 0))
        click('#sectionMore')
        click('#sectionApply')
        widened = objects()
        assert [o['options'].get('roadWidthMm', 7200) for o in widened] == [7200, 9600, 7200]
        click('#undo')
        assert objects() == original
        click('#redo')
        assert objects() == widened

        # Dropped on the asphalt a bench stands at the kerb, off the street,
        # and that is one undo step, however fast the hand was.
        begin('Road')
        drag((-7200, 0), (7200, 0))
        choose('벤치', 'street_furniture.bench')
        tap(0, 9800)
        click('#pointer')
        initial = objects()
        assert len(initial) == 2
        for steps in (1, 30):
            drag((0, 9800, 240), (0, -300), steps=steps)
            assert page.is_hidden('#obstacle') and '빈자리' in page.inner_text('#hint')
            street, bench = objects()
            assert street == initial[0] and bench['rotation'] == initial[1]['rotation']
            x, y, _ = bench['position']
            assert abs(x) < 300 and 3600 < abs(y) < 4300, bench
            click('#undo')
            assert objects() == initial
        click('#undo')
        assert objects() == initial[:1], 'A drag took more than one undo step'

        # Release directly over the road without a move sample there.
        # Chromium normally coalesces these samples on fast gestures.
        choose('보도블록', 'sidewalk.paving')
        # Far enough from the street not to be pulled to its kerb.
        tap(0, 9400)
        click('#finishPick')
        tile = objects()
        assert len(tile) == 2
        cdp = page.context.new_cdp_session(page)
        mouse.move(*point(0, 9400, 150))
        mouse.down()
        mouse.move(*point(0, 5450, 150), steps=6)
        x, y = point(0, -500)
        cdp.send('Input.dispatchMouseEvent', dict(type='mouseReleased', button='left',
                                                 x=x, y=y, clickCount=1, buttons=0))
        mouse.up()
        cdp.detach()
        # It comes to lie at the kerb nearest to the release, not to the last sample.
        moved = objects()
        assert moved[0] == tile[0] and moved[1]['position'][1] == -5100, moved
        assert '겹치지 않게' in page.inner_text('#hint')
        click('#undo')
        assert objects() == tile
        click('#undo')
        assert objects() == tile[:1]

        begin('Road')
        drag((-8000, 0), (8700, 0))
        road()
        drag((-8100, 9300), (8700, 9200))
        click('#pointer')
        pair = objects()
        assert len(pair) == 2
        drag((0, 9200), (0, 4100), steps=32)
        assert objects() == pair

        begin('Road')
        drag((-7400, 0), (7300, 0))
        click('[data-next=walk]')
        drag((-6000, 5100), (6000, 5100))
        # The brush stays armed for the next strip until 완료.
        assert page.get_attribute('#pointer', 'aria-pressed') == 'false'
        click('#finishPick')
        assert page.get_attribute('#pointer', 'aria-pressed') == 'true'
        walk = objects()
        group = {o['options']['pavingGroup'] for o in walk[1:]}
        assert len(walk) == 6 and len(group) == 1
        click('[data-next=lower]')
        tap(0, 5100, 150)
        cut = objects()
        assert len(cut) == 7 and cut[-1]['code'] == 'curb.ramp'
        tap(0, 5100, 150)
        assert '이미 낮춘' in page.inner_text('#obstacle') and objects() == cut
        click('#undo')
        assert objects() == walk

        # Sidewalk-first creation must offer a useful next step before
        # there is any road, then notice the shared edge on re-selection.
        begin('Walk')
        drag((-3000, 0), (3000, 0))
        assert not page.is_visible('[data-next=lower]')
        click('[data-next=road]')
        drag((-7400, -5100), (7300, -5100))
        click('#pointer')
        tap(0, 0, 150)
        assert page.is_visible('[data-next=lower]')

        begin('Site')
        drag((-6000, -3000), (6000, 3000))
        page.keyboard.press('Escape')
        site = objects()
        # As large as the drag, two rows of 12 m.
        assert [(o['position'], o['options']['repeat']) for o in site] == [([0, -1500, 0], 4), ([0, 1500, 0], 4)]
        # The ground stays put until it is selected, so that looking around
        # cannot push it away. 완료 leaves the new lot selected.
        page.keyboard.press('Escape')
        drag((3000, 0, 150), (3000, 3000, 150))
        assert objects() == site
        click('#fit')
        tap(3000, 0, 150)
        drag((3000, 0, 150), (3000, 3000, 150))
        shifted = objects()
        deltas = {tuple(b-a for a,b in zip(old['position'], new['position'])) for old,new in zip(site, shifted)}
        assert len(shifted) == 2 and len(deltas) == 1 and (0, 0, 0) not in deltas
        click('#undo')
        assert objects() == site
        click('#redo')
        assert objects() == shifted

        click('#blank')
        for query, code in [('정류장','transit.bus_stop.assembly'), ('벤치','street_furniture.bench'),
                            ('나무','landscape.tree'), ('신호','traffic_control.signal.assembly')]:
            choose(query, code)
            tap(0, 0)
        # The bench fits under the shelter. The tree and the signal stand right
        # beside the platform, and nothing stands in anything else.
        rows = objects()
        assert [o['code'] for o in rows] == ['transit.bus_stop.assembly', 'street_furniture.bench', 'landscape.tree', 'traffic_control.signal.assembly']
        assert page.evaluate('list=>list.every(o=>!AtlasConstraints.check(list.filter(q=>q!==o),null,o))', rows), rows
        assert all(max(map(abs, o['position'][:2])) < 5000 for o in rows), rows
        assert not errors, errors
        print('PASS', source, '· invalid drops, draw order, duplicate taps, width, site grouping, saved geometry and undo')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, entry)
        chrome.close()
