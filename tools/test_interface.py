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
    assert page.locator('#blank').evaluate("e=>getComputedStyle(e).animationName==='none'")
    page.keyboard.press('/')
    assert page.evaluate("document.activeElement.id") == 'query'
    page.fill('#query', 'no-such-atlas-entry')
    click('#clearSearch')
    approved = page.evaluate('Object.keys(AtlasApproved).length')
    cards = page.locator('#tiles .tile')
    assert cards.count() == 7 + approved
    assert page.locator('#tiles button').evaluate_all(
        'els=>els.slice(0,3).map(el=>el.dataset.brush)') == ['road.straight','sidewalk.paving','site']
    assert not page.locator('#tiles [data-code^="curb."]').count()
    page.fill('#query', '연석')
    assert page.locator('#tiles [data-code^="curb."]').evaluate_all(
        'els=>els.map(el=>el.dataset.code)') == ['curb.ramp']
    page.fill('#query', '곡선 차도')
    assert page.locator('#tiles [data-code="road.straight"]').count() == 1
    assert not page.locator('#tiles [data-code="road.curve"]').count()
    page.fill('#query', '')
    assert not page.locator('#tiles [data-code="road.curve"]').count()
    page.focus('#canvas')
    assert page.is_hidden('#filters') and not page.locator('#categoryButton,#category').count()
    assert page.get_attribute('[data-shelf=all]', 'aria-pressed') == 'true'
    page.keyboard.press('/')
    page.keyboard.press('Escape')
    assert page.evaluate("document.activeElement.id") == 'canvas'
    # A press on a different control must be delivered once, even with a list open.
    assert page.is_hidden('#paletteDirections') and page.is_visible('#chooseView')
    assert page.locator('#prev,#next').count() == 0
    click('#filterToggle')
    click('#motionFilterButton')
    assert page.is_visible('#choiceList [data-value="dynamic"]')
    click('#used')
    assert page.is_hidden('#choiceList') and page.get_attribute('#used','aria-pressed') == 'true'
    click('#used')
    page.focus('[data-shelf=transit]')
    page.keyboard.press('Enter')
    assert page.is_hidden('#filters') and page.get_attribute('#canvas','data-tool') == 'pointer'
    assert page.get_attribute('[data-shelf=transit]', 'aria-pressed') == 'true'
    for code in ('transit.subway_entrance','vehicle.bus','kit.metro'):
        assert page.locator(f'#tiles [data-code="{code}"]').count() == 1, code
    assert not page.locator('#tiles [data-code="road.straight"]').count()
    page.fill('#query','no-match')
    click('#clearSearch')
    assert page.get_attribute('[data-shelf=all]', 'aria-pressed') == 'true'
    click('#filterToggle')
    click('#motionFilterButton')
    page.keyboard.press('End')
    assert page.evaluate("document.getElementById(motionFilterButton.getAttribute('aria-activedescendant')).dataset.value") == 'fixed'
    page.keyboard.press('Escape')
    assert page.input_value('#motionFilter') == '' and page.is_hidden('#choiceList')
    click('#motionFilterButton')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.inner_text('#motionFilterButton') == '조절형'
    click('#motionFilterButton')
    click('#choiceList [data-value=""]')
    click('#snapStepButton')
    click('#chooseView')
    assert page.is_hidden('#choiceList') and page.is_visible('#paletteDirections')
    click('[data-shelf=road]')
    assert page.is_hidden('#paletteDirections') and page.is_hidden('#filters')
    click('#streetTools [data-brush="road.straight"]')
    assert page.is_hidden('#choiceList') and page.is_checked('#autoFace')
    assert page.inner_text('#poseAngle') == '방향 자동'
    assert page.is_hidden('#rotate')
    click('#pickSettings')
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
    click('#filterToggle')
    click('#motionFilterButton')
    click('#pan')
    assert page.get_attribute('#pan','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    click('#pointer')
    page.keyboard.press('r')
    assert page.inner_text('#degrees') == '45°'
    click('[data-shelf=all]')
    for width, height in ((1440,900),(1081,720),(1021,720),(851,750),(768,720),(721,560),
                          (640,375),(590,390),(568,320),(480,740),(390,844),(361,740),(320,568)):
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function('''() => ["more","filterToggle"].every(id=>{
          const toggle=document.getElementById(id)
          return document.getElementById(toggle.getAttribute('aria-controls')).hidden
        })''')
        bounds = page.evaluate('''()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect()
          return [document.documentElement.scrollWidth, box('.tools').right - box('.view').left,
            box('.footTools').right - box('.zoom').left, box('#save').right,
            box('[data-shelf=kits]').right - box('#library').right, box('#canvas').height]
        }''')
        assert (bounds[0] <= width and max(bounds[1:3]) <= 0 and bounds[3] <= width
                and bounds[4] <= 0 and bounds[5] > 160), (width, bounds)
        assert page.evaluate("""()=>{
          const note=document.getElementById('exampleNote').getBoundingClientRect()
          return note.width>0 && [...document.querySelectorAll('.zoom,.footTools')].every(el=>{
              const box=el.getBoundingClientRect()
              return note.bottom<=box.top || note.left>=box.right || note.right<=box.left
            })
            && [...document.querySelectorAll('#categories svg path')].every(p=>
              getComputedStyle(p).fill==='none' && getComputedStyle(p).stroke===getComputedStyle(p.closest('button')).color)
        }"""), width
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
    assert cards.count() == 19 + approved
    for code in ['road.island', 'street_furniture.construction_fence']:
        assert page.locator(f'#tiles .tile[data-code="{code}"]').count() == 1
    assert cards.evaluate_all('els=>els.every(el=>AtlasPalette.dynamic(el.dataset.code))')
    click('#filterToggle')
    assert page.is_hidden('#filters') and page.get_attribute('#filterToggle','aria-label') == '필터 적용 중'
    page.set_viewport_size({'width':1250,'height':850})
    assert page.is_hidden('#filters')
    click('#filterToggle')
    assert page.input_value('#motionFilter') == 'dynamic'
    assert page.get_attribute('#paletteDirections [aria-pressed=true]','data-angle') == '315'
    assert not errors, errors
    print('PASS ·',name,'· single-click menus, filter keys, automatic placement, camera and 13 viewport sizes')
    page.close()


def touch(browser, name):
    page = browser.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
    page.set_default_timeout(4500)
    page.goto((ROOT / name).as_uri())
    tap=page.tap
    tap('#filterToggle')
    tap('#motionFilterButton')
    box=page.locator('#choiceList').bounding_box()
    assert box['y'] >= 0 and box['y'] + box['height'] < page.locator('#filters').bounding_box()['y']
    tap('#used')
    assert page.get_attribute('#used','aria-pressed') == 'true' and page.is_hidden('#choiceList')
    tap('#chooseView')
    assert page.is_hidden('#filters') and page.is_visible('#paletteDirections')
    tap('#more')
    assert page.is_hidden('#paletteDirections') and page.is_visible('#secondary')
    tap('#pan')
    assert page.is_hidden('#secondary') and page.get_attribute('#pan','aria-pressed') == 'true'
    tap('[data-shelf=road]')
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
