"""Draw, place, move and resize from any side: the same strokes on the ground give the same plan at every camera."""
from math import dist
import sys

from playwright.sync_api import sync_playwright
from test_camera import Editor

# A street with a walk along it, a lot behind the walk and a house on the lot.
STREET = [(-12000, -4000), (12000, -4000)]
WALK = [(-11000, 1000), (11000, 1000)]
LOT = [(-9000, 3900), (4000, 14000)]
HOUSE = (-3000, 9000)
CAMERAS = [(heading, tilt) for heading in (45, 70, 100, 200) for tilt in (25, 60)]


class Turned(Editor):
    def look(self, heading, tilt):
        """The exact camera, as somebody types it into the menu beside the zoom."""
        page = self.page
        page.click('#chooseView')
        for field, value in (('#viewHeading', heading), ('#viewPitch', tilt)):
            page.fill(field, str(value))
            page.press(field, 'Enter')
        page.keyboard.press('Escape')
        assert page.inner_text('#degrees') == f'{heading}°'
        # The whole plan has to fit between the bars, also from high above.
        page.click('#fit')
        while not self.fits():
            page.click('#decrease')

    def fits(self):
        spots = [self.point(*q) for q in STREET + WALK + LOT + [(-9000, 14000), (4000, 3900)]]
        return self.page.evaluate("spots=>spots.every(([x,y])=>document.elementFromPoint(x,y)?.closest('#canvas'))",
                                  [list(q) for q in spots])

    def point(self, x, y, z=0):
        return tuple(self.page.evaluate("""([x,y,z])=>{
          const B=AtlasBearing,[a,b]=B.rot([x,y],Number(document.getElementById('viewHeading').value)-45)
          const p=new DOMPoint((a-b)*.8660254,(a+b)/2*B.g-z*B.h).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z]))

    def plan(self):
        """What was drawn: the rectangles on the ground, the height and the direction of the house."""
        return self.page.evaluate("""objects=>{
          const out={}
          for(const o of AtlasScene.decode({...ATLAS.scene,objects}).objects){
            const kind=o.code==='road.straight'?'street':o.code==='sidewalk.paving'?o.options.site?'lot':'walk':o.code.startsWith('building.')?'house':o.code
            const b=AtlasConstraints.bounds(o)
            out[kind]=out[kind]?out[kind].map((v,i)=>(i<2?Math.min:Math.max)(v,b[i])):b
            if(kind==='house')out.height=[o.options.floors||0,o.rotation]
          }
          return out
        }""", self.save())

    def stroke(self, points):
        a, b = (self.point(*q) for q in points)
        self.drag(a, (b[0] - a[0], b[1] - a[1]), steps=12)

    def grip(self, key, side, by):
        """Pull a grip of the selection along the ground, or up when `by` is a height."""
        grip = self.page.locator(f'#highlight [data-grip="{key}"]' + (f'[data-side="{side}"]' if side else '')).first
        box = grip.bounding_box()
        start = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        a, b = self.point(0, 0), self.point(0, 0, by) if isinstance(by, int) else self.point(*by)
        self.drag(start, (b[0] - a[0], b[1] - a[1]), steps=10)


def build(e, heading, tilt):
    """One street corner, drawn from this side. Returns the plan after every step."""
    page, seen = e.page, []
    page.evaluate('()=>blank.click()')
    e.look(heading, tilt)
    def step(name):
        seen.append((name, e.plan()))
    e.arm('road.straight')
    e.stroke(STREET)
    step('street')
    e.arm('sidewalk.paving')
    e.stroke(WALK)
    step('walk')
    page.click('#tiles [data-brush="site"]')
    e.stroke(LOT)
    step('lot')
    e.arm('building.villa')
    e.click(e.point(*HOUSE))
    page.click('#pointer')
    step('house')
    # The house is taken at its foot, where nothing stands in front of it.
    left, top, right, bottom = seen[-1][1]['house']
    at = e.point((left + right) / 2, (top + bottom) / 2, 3000)
    e.click(at)
    assert e.chosen().startswith('building') or page.get_attribute('#inspector', 'data-code') == 'building.villa', e.chosen()
    a, b = e.point(0, 0), e.point(1500, 1200)
    e.drag(at, (b[0] - a[0], b[1] - a[1]))
    step('moved')
    e.grip('widthMm', 1, (1500, 0))
    step('wider')
    e.grip('floors', 0, 6000)
    step('higher')
    assert page.inner_text('#degrees') == f'{heading}°'
    return seen


def check(browser, source='index.html'):
    e = Turned(browser, source)
    known = build(e, 45, 35)
    street, lot = known[0][1]['street'], known[2][1]['lot']
    assert street[0] <= -12000 and street[2] >= 12000 and street[1] == -7600, street
    assert all(abs(a - b) <= 1100 for a, b in zip(lot, [*LOT[0], *LOT[1]])), lot
    assert [name for name, _ in known] == ['street', 'walk', 'lot', 'house', 'moved', 'wider', 'higher']
    assert all(a != b for (_, a), (_, b) in zip(known, known[1:])), known
    for heading, tilt in CAMERAS:
        steps = build(e, heading, tilt)
        for (name, wanted), (_, now) in zip(known, steps):
            assert now.keys() == wanted.keys(), (heading, tilt, name, now)
            for part in now:
                off = max(abs(a - b) for a, b in zip(now[part], wanted[part]))
                # Low over the ground one pixel is some 10 cm of the plan.
                assert off <= (0 if part == 'height' else 300), (heading, tilt, name, part, now[part], wanted[part])
        # Every stroke, press and pull is one step of the history.
        for _, before in steps[-2::-1] + [('', {})]:
            e.page.click('#undo')
            assert e.plan() == before, (heading, tilt)
        print('ok', heading, tilt, flush=True)
    e.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        check(chrome, *sys.argv[1:])
        chrome.close()
        print('PASS · street, walk, lot, house, move and resize at headings of 45, 70, 100 and 200 degrees, tilted by 25 and 60')
