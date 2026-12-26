"""Try staggered side streets, a near miss at the end of a road and houses at its corners."""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import upload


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
            click('#tiles [data-code="road.straight"]')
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
        road((-17300, 0), (18700, 0), first=True)
        road((-5500, 0), (-5500, -15300))
        verify([6000])
        road((5500, 0), (5500, 15300))
        original = verify([6000, 6000])
        click('#pointer')
        mouse.click(*point(5500, 11000))
        if not page.is_visible('#roadWidth'):
            click('#groundMode')
        page.select_option('#roadWidth', '13200')
        assert '삼거리 반경 9 m' in page.inner_text('#inspector')
        widened = verify([6000, 9000])
        click('#undo')
        assert verify([6000, 6000]) == original
        click('#redo')
        assert verify([6000, 9000]) == widened
        # The first road ends at 13.2 m. A crossing stroke centred near
        # 9.3 m would leave a 30 cm fourth arm without through snapping.
        road((-10400, 0), (9600, 0), first=True)
        road((9300, -8000), (9300, 10400))
        trunk, through = verify([6000])
        assert through['position'][0]+3600 == page.evaluate('o=>AtlasConstraints.bounds(o)[2]', trunk)

        # An off-centre T without snapping can end inside the near half
        # of the through street. Widening its branch used to lose the T.
        click('#blank')
        if page.get_attribute('#snap', 'aria-pressed') == 'true':
            click('#snap')
        for _ in range(3):
            click('#decrease')
        road((-18000, 0), (3600, 0))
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


# What the ground looks like: every street and lot of the scene as it is drawn.
LAND = """()=>[...document.querySelectorAll('#draw>[data-id]')].filter(n=>/^(ew|ns|lot)/.test(n.dataset.id)).map(n=>n.dataset.id+n.innerHTML).sort()"""
# Radii of the four corners, and how many points of a house lie on the asphalt of one.
CORNERS = """objects=>{
  const {corners}=AtlasGround.context(objects).network,radii=corners.map(c=>c.r)
  let over=0
  for(const o of objects.filter(o=>AtlasConstraints.isBuilding(o))){
    const [l,t,r,b]=AtlasConstraints.bounds(o)
    for(let i=1;i<40;i++)for(let j=1;j<40;j++)if(AtlasSideCorners.level([l+(r-l)*i/40,t+(b-t)*j/40,0],corners)==='road')over++
  }
  return {radii,over}
}"""


class Corner(View):
    def open(self, rows, view=45):
        p = self.page
        data = p.evaluate("""([rows,view])=>({...ATLAS.scene,...AtlasInks.preset('diagram'),view,objects:rows.map(([id,code,x,y,rotation,z,options])=>{
          const {version,sha256}=ATLAS.items[code]
          return {...Recipes.create(id,code,x,y,rotation,z,options),version,sha256}
        })})""", [rows, view])
        upload(p, '#sceneFile', 'corner.json', json.dumps(data).encode())
        self.rests(view)
        assert [o['instanceId'] for o in self.rows()] == [row[0] for row in rows]

    def pick(self, title, code):
        self.page.fill('#query', title)
        self.page.click(f'#tiles [data-code="{code}"]')

    def land(self):
        return self.page.evaluate(LAND)

    def rows(self):
        # Chrome drops a download after ten within one second.
        self.page.wait_for_timeout(110)
        return save(self.page)['objects']

    def corners(self):
        return self.page.evaluate(CORNERS, self.rows())


def houses(browser, source):
    """The kerb gives way to a house at a corner, already while the house is in the hand, and is round again without it."""
    v = Corner(browser, (ROOT / source).as_uri())
    p, mouse = v.page, v.page.mouse
    # One lot of 48 m, stored in pieces, below two streets.
    ground = lambda high: [
        *([f'lot{i}', 'sidewalk.paving', i % 4 * 12000 - 18000, i // 4 * 12000 - 18000, 0, 0,
           dict(site=True, pavingGroup='site', lengthMm=12000, walkWidthMm=12000, walkHeightMm=high)] for i in range(16)),
        ['ew', 'road.straight', 0, 0, 0, 0, dict(lengthMm=56000)], ['ns', 'road.straight', 0, 0, 90, 0, dict(lengthMm=56000)]]
    for high, view in ((150, 45), (3000, 135), (3000, 225), (150, 315)):
        v.open(ground(high), view)
        free, start = v.land(), v.rows()
        assert v.corners() == dict(radii=[6000]*4, over=0)
        at, away = v.pixel(8300, 8500, high), v.pixel(14500, 15500, high)
        v.pick('빌라', 'building.villa')
        mouse.move(at[0] + 4, at[1])
        mouse.move(*at)
        p.wait_for_function("()=>document.querySelector('#ghost').childElementCount")
        shown = v.land()
        assert shown != free, 'the corner is ready for the house'
        if view == 45:
            # The hand goes elsewhere or is put away: nothing has happened.
            mouse.move(*away)
            assert v.land() == free
            mouse.move(*at)
            assert v.land() == shown
            p.keyboard.press('Escape')
            assert v.land() == free
            v.pick('빌라', 'building.villa')
            mouse.move(*away)
            mouse.move(*at)
        mouse.down()
        mouse.up()
        p.keyboard.press('Escape')
        assert v.land() == shown, 'what was shown is what is there'
        done, now = v.rows(), v.corners()
        assert now['over'] == 0 and sorted(now['radii'])[1:] == [6000]*3 and 0 < min(now['radii']) < 6000, now
        p.keyboard.press('Control+z')
        assert v.rows() == start and v.land() == free, 'one step back'
        p.keyboard.press('Control+Shift+z')
        assert v.rows() == done and v.land() == shown
        # Pulled away from the corner by its wall, the house leaves a round one behind.
        [house] = [o for o in done if o['code'] == 'building.villa']
        x, y, z = house['position']
        mouse.move(*v.pixel(x, y, z + 5000))
        mouse.down()
        mouse.move(*v.pixel(x + 6000, y + 7000, z + 5000), steps=8)
        held = v.land()
        mouse.up()
        assert v.land() == held == free
        assert v.corners() == dict(radii=[6000]*4, over=0)
        p.keyboard.press('Control+z')
        assert v.rows() == done and v.land() == shown
    # A street pulled wider pushes the house at its kerb back and says so. Pulled
    # narrower it leaves the lot and the house.
    house = ['house', 'building.villa', 0, 7100, 0, 150, dict(buildingType='piloti', widthMm=9000, depthMm=7000, floors=3)]
    for by in (1500, -1500):
        v.open(ground(150)[:-1] + [house])
        start = v.rows()
        mouse.click(*v.pixel(-20000, 1000))
        grip = p.evaluate("""()=>[...document.querySelectorAll('#highlight [data-grip=roadWidthMm]')].map(n=>{const r=n.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}).sort((a,b)=>b[1]-a[1])[0]""")
        x, y, *_ = v.plan(grip)
        a, b = v.pixel(x, y), v.pixel(x, y + by)
        mouse.move(*grip)
        mouse.down()
        mouse.move(grip[0] + b[0] - a[0], grip[1] + b[1] - a[1], steps=6)
        mouse.up()
        rows = {o['instanceId']: o for o in v.rows()}
        edge = p.evaluate('o=>AtlasConstraints.bounds(o)[3]', rows['ew'])
        assert (edge > 4500) if by > 0 else (edge < 3000), edge
        assert [o for i, o in rows.items() if i.startswith('lot')] == start[:16]
        assert rows['house']['position'][1] == max(3600, edge) + 3500, (by, edge, rows['house']['position'])
        if by > 0:
            expect(p.locator('#hint')).to_have_text('옆 건물도 함께 옮겼어요. 실행 취소로 되돌릴 수 있어요.')
        p.keyboard.press('Control+z')
        assert v.rows() == start
    assert not v.errors, v.errors
    p.close()
    print('PASS', source, 'houses at round corners: shown, placed, undone, moved away; streets pulled beside a house')


if __name__ == '__main__':
    with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(chrome, entry)
            houses(chrome, entry)
