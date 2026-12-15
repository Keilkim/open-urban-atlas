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
    assert page.locator('#tiles .tile').count() == 122 + 6 - 1 + approved  # Standalone braces are only for older files.
    assert page.evaluate("document.activeElement.id") == 'query'
    page.keyboard.press('Escape')
    assert page.evaluate("document.activeElement.id") == 'canvas'
    # A press on a different control must be delivered once, even with a list open.
    assert page.is_hidden('#paletteDirections') and page.is_visible('#chooseView')
    assert page.locator('#prev,#next').count() == 0
    click('#categoryButton')
    assert page.is_visible('#choiceList [data-value="transit"]')
    click('#motionFilterButton')
    assert page.get_attribute('#categoryButton', 'aria-expanded') == 'false'
    assert page.is_visible('#choiceList [data-value="dynamic"]')
    click('#used')
    assert page.is_hidden('#choiceList') and page.get_attribute('#used','aria-pressed') == 'true'
    click('#used')
    click('#categoryButton')
    click('#choiceList [data-value="transit"]')
    assert page.inner_text('#categoryButton') == '대중교통'
    assert page.locator('#tiles .tile').evaluate_all(
        'tiles=>tiles.length>0 && tiles.every(t=>t.dataset.code.startsWith("transit.") || AtlasKits.items[t.dataset.code]?.category==="transit")')
    page.fill('#query','no-match')
    click('#clearSearch')
    assert page.inner_text('#categoryButton') == '전체 분류'
    click('#categoryButton')
    page.keyboard.press('End')
    assert page.evaluate("document.getElementById(categoryButton.getAttribute('aria-activedescendant')).dataset.value") == page.locator('#category option').last.get_attribute('value')
    page.keyboard.press('Escape')
    assert page.input_value('#category') == '' and page.is_hidden('#choiceList')
    click('#motionFilterButton')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.inner_text('#motionFilterButton') == '조절형'
    click('#motionFilterButton')
    click('#choiceList [data-value=""]')
    click('#snapStepButton')
    click('#chooseView')
    assert page.is_hidden('#choiceList') and page.is_visible('#paletteDirections')
    click('#categoryButton')
    assert page.is_hidden('#paletteDirections') and page.is_visible('#choiceList')
    click('#streetTools [data-brush="road.straight"]')
    assert page.is_hidden('#choiceList') and page.is_checked('#autoFace')
    assert page.inner_text('#poseAngle') == '방향 자동'
    click('#rotate')
    assert not page.is_checked('#autoFace') and '90°' in page.inner_text('#poseAngle')
    assert page.inner_text('#degrees') == '45°'
    click('#autoFace')
    assert page.inner_text('#poseAngle') == '방향 자동'
    page.evaluate("pickAsset('transit.subway_entrance')")
    assert page.inner_text('#poseAngle') == '방향 자동'
    click('#snap')
    assert page.inner_text('#poseAngle') == '배치 방향 0°'
    click('#snap')
    assert page.inner_text('#poseAngle') == '방향 자동'
    click('#motionFilterButton')
    click('#pan')
    assert page.get_attribute('#pan','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    click('#pointer')
    page.keyboard.press('r')
    assert page.inner_text('#degrees') == '45°'
    for width, height in ((1440,900),(1081,720),(1021,720),(851,750),(768,720),(721,560),
                          (640,375),(590,390),(480,740),(390,844),(361,740),(320,568)):
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('''() => ["more","filterToggle"].every((id,i)=>{
          const toggle=document.getElementById(id)
          return document.getElementById(toggle.getAttribute('aria-controls')).hidden ===
            (innerWidth <= [1080,720][i])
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
    click('#motionFilterButton')
    page.keyboard.press('Escape')
    assert page.is_visible('#filters') and page.is_hidden('#choiceList')
    click('#motionFilterButton')
    click('#choiceList [data-value="dynamic"]')
    assert page.locator('#tiles .tile').count() == 22 + approved
    click('#filterToggle')
    assert page.is_hidden('#filters') and page.get_attribute('#filterToggle','aria-label') == '필터 적용 중'
    page.set_viewport_size({'width':1250,'height':850})
    page.wait_for_selector('#filters')
    assert page.input_value('#motionFilter') == 'dynamic'
    assert page.get_attribute('#paletteDirections [aria-pressed=true]','data-angle') == '315'
    assert not errors, errors
    print('PASS ·',name,'· single-click menus, filter keys, automatic placement, camera and 12 viewport sizes')
    page.close()


def touch(browser, name):
    page = browser.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
    page.set_default_timeout(4500)
    page.goto((ROOT / name).as_uri())
    tap=page.tap
    tap('#filterToggle')
    tap('#categoryButton')
    box=page.locator('#choiceList').bounding_box()
    assert box['y'] >= 0 and box['y'] + box['height'] < page.locator('#filters').bounding_box()['y']
    tap('#motionFilterButton')
    tap('#used')
    assert page.get_attribute('#used','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    tap('#chooseView')
    assert page.is_hidden('#filters') and page.is_visible('#paletteDirections')
    tap('#more')
    assert page.is_hidden('#paletteDirections') and page.is_visible('#secondary')
    tap('#pan')
    assert page.is_hidden('#secondary') and page.get_attribute('#pan','aria-pressed') == 'true'
    tap('#streetTools [data-brush="road.straight"]')
    tap('#turnPick')
    assert page.inner_text('#degrees') == '45°' and '90°' in page.text_content('#poseAngle')
    page.close()
    print('PASS ·',name,'· mobile taps, placement rotation independent of camera')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for entry in ['index.html','Open-Urban-Atlas.html']:
            check(browser, entry)
            touch(browser, entry)
        browser.close()
