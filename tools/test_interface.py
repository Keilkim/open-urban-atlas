"""Check adaptive toolbars, keyboard use, filtering and mobile menus in local Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, name):
    page = browser.new_page(viewport={'width': 1440, 'height': 920}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / name).as_uri())
    click = page.click
    page.keyboard.press('/')
    assert page.evaluate("document.activeElement.id") == 'query'
    page.fill('#query', 'no-such-atlas-entry')
    click('#clearSearch')
    approved = page.evaluate('Object.keys(AtlasApproved).length')
    assert page.locator('#tiles .tile').count() == 122 + approved
    assert page.evaluate("document.activeElement.id") == 'query'
    page.keyboard.press('Escape')
    assert page.evaluate("document.activeElement.id") == 'canvas'
    for width, height in ((1440,900),(1081,720),(1021,720),(851,750),(768,720),(721,560),
                          (640,375),(590,390),(480,740),(390,844),(361,740),(320,568)):
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('''() => ["more","chooseView","filterToggle"].every((id,i)=>{
          const toggle=document.getElementById(id)
          return document.getElementById(toggle.getAttribute('aria-controls')).hidden ===
            (innerWidth <= [1080,1020,720][i])
        })''')
        bounds = page.evaluate('''()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect()
          return [document.documentElement.scrollWidth, box('.tools').right - box('.view').left,
            box('.footTools').right - box('.zoom').left, box('#save').right,
            box('#build').right - box('#library').right, box('#canvas').height]
        }''')
        assert (bounds[0] <= width and max(bounds[1:3]) <= 0 and bounds[3] <= width
                and bounds[4] <= 0 and bounds[5] > 160), (width, bounds)
    click('#more')
    click('#help')
    assert page.is_visible('#helpMenu') and not page.is_visible('#secondary')
    page.keyboard.press('Escape')
    click('#more')
    page.keyboard.press('Escape')
    assert page.evaluate('document.activeElement.id') == 'more'
    click('#chooseView')
    click('#paletteDirections [data-angle="315"]')
    assert page.inner_text('#degrees') == '315°' and not page.is_visible('#paletteDirections')
    click('#filterToggle')
    page.select_option('#motionFilter','dynamic')
    assert page.locator('#tiles .tile').count() == 22 + approved
    click('#filterToggle')
    assert page.is_hidden('#filters') and page.get_attribute('#filterToggle','aria-label') == '필터 적용 중'
    page.set_viewport_size({'width':1250,'height':850})
    page.wait_for_selector('#filters')
    assert page.input_value('#motionFilter') == 'dynamic'
    assert page.get_attribute('#paletteDirections [aria-pressed=true]','data-angle') == '315'
    assert not errors, errors
    print('PASS ·',name,'· search, mobile filters, help, directions and 12 viewport sizes')
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for entry in ['index.html','Open-Urban-Atlas.html']:
            check(browser, entry)
        browser.close()
