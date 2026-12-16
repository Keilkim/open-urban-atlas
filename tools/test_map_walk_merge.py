"""Drag a narrow, angled bank into the 12 m walk of a side street."""
import json
from math import hypot

from playwright.sync_api import expect, sync_playwright
from test_map_controls import grip, save
from test_mapimport import ROOT, upload


def street(points, width, **walks):
    road = dict(kind='road', points=points, widthMm=width)
    if walks:
        road['walks'] = {k: dict(walkWidthMm=w, walkHeightMm=150) for k, w in walks.items()}
    return road


def project(road, station, offset):
    # Distance in mm along the second arm, then left of the centreline.
    a, b = road['points'][1:3]
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = hypot(dx, dy)
    x = a[0] + (station*dx + offset*dy)/length
    y = a[1] + (station*dy - offset*dx)/length
    return [(x-y)*.8660254, (x+y)/2-150]


def run(browser, url):
    for width, height in [(1440, 1024), (794, 756), (390, 844)]:
        check(browser, url, width, height)
    print('PASS · oblique walk grips, merged pavement, partial outer strokes, undo, redo and reload')


def check(browser, url, width, height):
    phone = width <= 720
    p = browser.new_page(viewport=dict(width=width, height=height), offline=url.startswith('file:'),
                         is_mobile=phone, has_touch=phone)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda err: errors.append(str(err)))
    p.goto(url)
    junction = [23330, 20270]
    main = street([[-8781, -8319], [0, 0], junction, [29848, 26152]], 4000, left=1800, right=3000)
    alley = street([[-11703, 11103], [0, 0], [7858, -7558]], 2400)
    branch = street([[10481, 35019], junction, [39616, 1684]], 4000, left=12000)
    scene = p.evaluate("""mapShapes=>({...ATLAS.scene,...AtlasInks.preset('diagram'),
        mapShapes,view:45,objects:[],mapSource:'OpenStreetMap'})""", [main, alley, branch])
    upload(p, '#sceneFile', 'walks.json', json.dumps(scene).encode())
    banks = p.locator('#draw [data-map-walk]')
    expect(banks).to_have_count(3)

    def screen(offset):
        return p.locator('#world').evaluate("""(w,[x,y])=>{
          const p=new DOMPoint(x,y).matrixTransform(w.getScreenCTM())
          return [p.x,p.y]
        }""", project(main, 14000, 2000+offset))

    def outline(expected):
        # Probe the branch's original outside edge. As the main walk widens,
        # the first two stations become internal, the third stays exposed.
        samples = [[project(branch, d, 14000+v) for v in (-200, 0, 200)]
                   for d in (9200, 12000, 17200)]
        actual = p.locator('#draw').evaluate("""(draw,samples)=>{
          const find=selector=>[...draw.querySelectorAll('[data-map-walk] '+selector)]
          const edges=find('[data-stroke="outerStroke"]')
          const tops=find('[data-ground="pavement"]')
          const paved=pt=>tops.some(path=>path.isPointInFill(new DOMPoint(...pt)))
          return samples.map(([a,b,c])=>[
            paved(a),edges.some(path=>path.isPointInStroke(new DOMPoint(...b))),paved(c)
          ])
        }""", samples)
        assert actual == [[True, visible, not visible] for visible in expected], actual

    touch = p.context.new_cdp_session(p) if phone else None

    def widen(before, after):
        # The inspector used to cover the outer grip immediately after the
        # first drag on narrow windows. The next press must still hit it.
        a, b = screen(before), screen(after)
        handle = p.locator('#highlight [data-grip=walkWidthMm]')
        if touch:
            box = handle.bounding_box()
            x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
            for phase, points in [('Start', [dict(x=x, y=y)]),
                                  ('Move', [dict(x=x+b[0]-a[0], y=y+b[1]-a[1])]), ('End', [])]:
                touch.send('Input.dispatchTouchEvent', dict(type='touch'+phase, touchPoints=points))
        else:
            grip(p, 'walkWidthMm', b[0]-a[0], b[1]-a[1])
        assert handle.evaluate('''g=>{
          const b=g.getBoundingClientRect()
          return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('[data-grip]')===g
        }'''), (width, height, after)
        rows = save(p)['objects']
        walks = rows[0]['options']['walks']
        assert abs(walks['left']['walkWidthMm']-after) <= 100, walks
        assert walks['right'] == main['walks']['right']
        assert rows[2]['options']['walks'] == branch['walks']
        return rows

    outline([True, True, True])
    (p.touchscreen.tap if touch else p.mouse.click)(*screen(900))
    first = widen(1800, 8500)
    outline([False, True, True])
    final = widen(first[0]['options']['walks']['left']['walkWidthMm'], 12000)
    outline([False, False, True])
    p.click('#undo')
    assert save(p)['objects'] == first
    outline([False, True, True])
    p.click('#redo')
    assert save(p)['objects'] == final
    expect(p.locator('#saveStatus')).to_have_attribute('data-state', 'saved')
    p.reload()
    expect(banks).to_have_count(3)
    assert save(p)['objects'] == final
    outline([False, False, True])
    if touch:
        p.touchscreen.tap(*screen(900))
        p.tap('#mapParent')  # The short inspector can scroll to the last row.
        expect(p.locator('#mapWalkLeft')).to_be_visible()
    assert not errors, errors
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            run(browser, (ROOT / 'index.html').as_uri())
        finally:
            browser.close()
