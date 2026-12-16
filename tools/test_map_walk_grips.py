"""Resize a narrow walk across a bent, oblique junction at all four camera angles."""
from math import dist, hypot
import json
from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, upload


def run(browser, url):
    p = browser.new_page(viewport=dict(width=1440, height=960), offline=url.startswith('file:'))
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto(url)
    bank = dict(walkHeightMm=150, walkWidthMm=1800)
    main = dict(kind='road', points=[[-24000, -24000], [0, 0], [22000, 20000], [30000, 24300]],
                widthMm=7200, walks=dict(left=bank, right=bank))
    crossing = dict(kind='road', points=[[-13000, 13000], [0, 0], [13000, -13000]], widthMm=2800)
    data = p.evaluate("""mapShapes=>({...ATLAS.scene,...AtlasInks.preset('diagram'),
                         mapShapes,objects:[],mapSource:'OpenStreetMap'})""", [main, crossing])
    width = p.locator('#highlight [data-grip=walkWidthMm]')

    def edges():
        return width.evaluate("""grip=>{
          const line=grip.previousElementSibling
          const point=t=>{
            const p=line.getPointAtLength(t*line.getTotalLength()).matrixTransform(line.getScreenCTM())
            return [p.x,p.y]
          }
          return [point(0),point(1)]
        }""")

    def handle():
        expect(width).to_have_count(1)
        expect(width).to_have_attribute('data-side', '1')
        visible = width.evaluate("""grip=>{
          const b=grip.getBoundingClientRect()
          return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('[data-grip]')===grip
        }""")
        assert visible, 'The width grip must not be obscured by the height grip'
        return edges()

    for view, side in [(45, 'left'), (135, 'right'), (225, 'right'), (315, 'left')]:
        data['view'] = view
        upload(p, '#sceneFile', 'walk.json', json.dumps(data).encode())
        expect(p.locator('#degrees')).to_have_text(f'{view}°')
        expect(p.locator('#draw [data-map-walk]')).to_have_count(2)
        sign = -1 if side == 'left' else 1

        def screen(offset):
            # Offset from the road edge in the local direction of the second leg.
            d = sign * (3600 + offset) / hypot(22, 20)
            return p.locator('#world').evaluate("""(world,[x,y,view])=>{
              const [a,b]=Recipes.rot([x,y],view-45)
              const p=new DOMPoint((a-b)*.8660254,(a+b)/2-150).matrixTransform(world.getScreenCTM())
              return [p.x,p.y]
            }""", [11000-20*d, 10000+22*d, view])

        p.mouse.click(*screen(900))
        expect(p.locator('#mapWalkWidth')).to_have_value('1.8')
        curb, outer = handle()
        assert dist(curb, screen(0)) < 4 and dist(outer, screen(1800)) < 4
        # A 1.8 m walk at this zoom used to have two controls padded
        # across 64 px, one on the road and neither on the real edge.
        assert dist(curb, outer) < 55
        target = screen(4800)
        p.mouse.move(*outer)
        p.mouse.down()
        p.mouse.move(*target, steps=6)
        expect(p.locator('#readout')).to_contain_text('보도 폭')
        fixed, live = edges()
        assert dist(fixed, curb) < .15 and dist(live, target) < 3, (view, curb, fixed, live, target)
        p.mouse.up()
        fixed, end = handle()
        assert dist(fixed, curb) < .15 and dist(end, live) < .15
        scene = save(p)
        other = 'right' if side == 'left' else 'left'
        street = scene['objects'][0]['options']
        assert street['roadWidthMm'] == 7200 and street['walks'][other] == bank
        resized = street['walks'][side]
        assert abs(resized['walkWidthMm']-4800) <= 200 and resized['walkHeightMm'] == 150
        p.click('#undo')
        assert save(p)['objects'][0]['options']['walks'] == main['walks']

    # Two parallel roads leave exactly four metres from the selected
    # kerb to the next bank. Crossing its edge must not trap the handle.
    data.update(view=45, mapShapes=[
        dict(kind='road', points=[[-25000, 0], [25000, 0]], widthMm=6000, walks=dict(left=bank)),
        dict(kind='road', points=[[-25000, -12500], [25000, -12500]], widthMm=5000,
             walks=dict(right=dict(walkWidthMm=3000, walkHeightMm=150)))])
    upload(p, '#sceneFile', 'parallel.json', json.dumps(data).encode())
    expect(p.locator('#degrees')).to_have_text('45°')
    for delta, bypass in [(2100, False), (2100, True), (3200, False)]:
        point = p.locator('#world').evaluate("""w=>{
            const p=new DOMPoint(3900*.8660254,-2100).matrixTransform(w.getScreenCTM())
            return [p.x,p.y]
        }""")
        p.mouse.click(*point)
        curb, outer = handle()
        end = [v+(v-u)*delta/1800 for u,v in zip(curb,outer)]
        if bypass:
            p.keyboard.down('Alt')
        p.mouse.move(*outer)
        p.mouse.down()
        p.mouse.move(*end,steps=6)
        p.mouse.up()
        if bypass:
            p.keyboard.up('Alt')
        actual = int(round(float(p.input_value('#mapWalkWidth'))*1000))
        if delta == 2100 and not bypass:
            assert actual == 4000, actual
        else:
            assert abs(actual-(1800+delta)) <= 100 and actual != 4000, actual
        p.click('#undo')
    assert not errors, errors
    p.close()
    print('PASS · fixed kerb and outer grip, live width in four views, nearby bank snap, Alt bypass and undo')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        try:
            run(browser, (ROOT / 'index.html').as_uri())
        finally:
            browser.close()
