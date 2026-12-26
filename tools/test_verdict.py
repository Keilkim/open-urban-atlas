"""What the hand holds stays in sight, with a dashed line round it: green where it fits, red where it does not."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GREEN, RED = 'rgb(10, 143, 60)', 'rgb(224, 50, 56)'
STATE = """()=>{
  const v=document.querySelector('#ghost .verdict'),s=v&&getComputedStyle(v)
  const scale=document.querySelector('#world').transform.baseVal.consolidate().matrix.a
  return {things:document.querySelectorAll('#ghost .unit').length,colour:s?.stroke,dashed:!!s&&s.strokeDasharray!=='none',
    width:s?parseFloat(s.strokeWidth)*scale:0,refused:!document.querySelector('#obstacle').hidden}
}"""


def check(browser, source):
    page = browser.new_page(viewport={'width': 1366, 'height': 850})
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / source).as_uri())
    page.click('#blank')

    def at(x, y):
        return page.locator('#world').evaluate("""(world,[x,y])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y])

    def hover(x, y):
        a, b = at(x, y)
        page.mouse.move(a - 4, b)
        page.mouse.move(a, b)
        page.wait_for_timeout(80)
        return page.evaluate(STATE)

    page.click('[data-shelf=road]')
    page.click('#streetTools [data-brush="road.straight"]')
    page.mouse.move(*at(-9000, 0))
    page.mouse.down()
    page.mouse.move(*at(9000, 0), steps=6)
    page.mouse.up()
    for code in ('traffic_control.marking.stop_line', 'crossing.footbridge'):
        page.evaluate('c=>pickAsset(c)', code)
        # On the street, off it, and back again.
        for spot, colour in (((2000, 600), GREEN), ((2000, 22000), RED), ((2000, 600), GREEN)):
            now = hover(*spot)
            assert now['things'] and now['colour'] == colour and now['dashed'], (code, spot, now)
            assert now['refused'] == (colour == RED) and 1.9 <= now['width'] <= 12, (code, spot, now)
        page.keyboard.press('Escape')
    # A wheel step changes the scale, not the thickness on the screen.
    page.evaluate('c=>pickAsset(c)', 'traffic_control.marking.stop_line')
    page.mouse.move(*at(2000, 600))
    page.keyboard.down('Control')
    page.mouse.wheel(0, 300)
    page.keyboard.up('Control')
    assert hover(2000, 600)['width'] >= 1.9
    assert not errors, errors
    page.close()


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    for source in ('index.html', 'Open-Urban-Atlas.html'):
        check(browser, source)
    browser.close()
print('PASS')
