"""Try staggered side streets and a near miss at the end of a road."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport={'width': 1480, 'height': 960}, offline=True, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    click, mouse = page.click, page.mouse

    def point(x, y):
        return page.locator('#world').evaluate("""(world,[x,y])=>{
          const p = new DOMPoint((x-y)*.8660254,(x+y)*.5).matrixTransform(world.getScreenCTM())
          return [Math.round(p.x),Math.round(p.y)]
        }""", [x, y])

    def road(start, end, first=False):
        if first:
            click('#blank')
            if page.get_attribute('#snap', 'aria-pressed') != 'true':
                click('#snap')
            click('#startRoad')
        else:
            page.fill('#query', '직선 차도')
            click('#tiles [data-code="road.straight"]')
        mouse.move(*point(*start))
        mouse.down()
        mouse.move(*point(*end), steps=14)
        mouse.up()

    def verify(radii):
        with page.expect_download() as file:
            click('#save')
            click('#jsonOut')
        items = json.loads(file.value.path().read_bytes())['objects']
        assert len(items) == len(radii) + 1
        assert page.locator('#draw [data-ground=road-return]').count() == len(radii)*4
        nodes = page.evaluate('items=>AtlasRoadJoins.resolve(items).nodes', items)
        assert [(n['kind'],n['radius']) for n in nodes] == [('tee',r) for r in radii], nodes
        return items

    try:
        page.goto((ROOT / source).as_uri(), timeout=40000)
        road((-17300, 0), (17000, 0), first=True)
        road((-5500, 0), (-5500, -15300))
        verify([6000])
        road((5500, 0), (5500, 15300))
        original = verify([6000, 6000])
        click('#pointer')
        mouse.click(*point(5500, 11000))
        if not page.is_visible('#roadWidth'):
            click('#groundMode')
        page.select_option('#roadWidth', '13200')
        assert '삼거리 9 m' in page.inner_text('#hint')
        widened = verify([6000, 9000])
        click('#undo')
        assert verify([6000, 6000]) == original
        click('#redo')
        assert verify([6000, 9000]) == widened
        # The first road ends at 14.8 m. A crossing stroke centred near
        # 10.9 m would leave a 30 cm fourth arm without through snapping.
        road((-10400, 0), (9600, 0), first=True)
        road((10900, -10600), (10900, 10400))
        trunk, through = verify([6000])
        assert through['position'][0]+3600 == trunk['position'][0]+3600*trunk['options']['repeat']

        # An off-centre T without snapping can end inside the near half
        # of the through street. Widening its branch used to lose the T.
        click('#blank')
        if page.get_attribute('#snap', 'aria-pressed') == 'true':
            click('#snap')
        for _ in range(3):
            click('#decrease')
        road((-18000, 0), (1400, 0))
        road((1050, 6000), (1050, 16100))
        start = verify([2500])
        click('#pointer')
        mouse.click(*point(1050, 14000))
        click('#groundMode')
        page.select_option('#roadWidth', '13200')
        wide = verify([2500])
        assert wide[1]['options']['roadWidthMm'] == 13200
        page.select_option('#roadWidth', '3000')
        verify([6000])
        click('#undo')
        assert verify([2500]) == wide
        click('#undo')
        assert verify([2500]) == start
        assert not errors, errors
        print('PASS', source, 'staggered tees, widening, undo, redo and near-tip through snap')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, entry)
