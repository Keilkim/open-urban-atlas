"""Check bounded scene and drawing history with real browser keyboard events."""
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    p = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(7000)
    p.goto((ROOT / source).as_uri())
    click, press = p.click, p.keyboard.press

    def count():
        return p.locator('#draw .unit').count()

    def depth():
        return int(p.input_value('#drawingDepth'))

    def steps(key, n):
        # Dispatch the long runs in one browser task. Real keyboard presses
        # check the bindings and default handling at either end of the run.
        p.evaluate("""([key,n])=>{
            for(let i=0;i<n;i++){
                document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{
                    key,ctrlKey:true,bubbles:true,cancelable:true
                }))
            }
        }""", [key,n])

    try:
        click('#blank')
        assert count() == 0 and p.is_disabled('#redo')
        p.evaluate("pickAsset('street_furniture.bollard')")
        bounds = p.locator('#canvas').bounding_box()
        x, y = bounds['x'] + 120, bounds['y'] + 160
        for i in range(102):
            p.mouse.click(x + (i % 17)*28, y + (i // 17)*36)
        click('#pointer')
        assert count() == 102
        press('Control+z')
        assert count() == 101
        press('Control+y')
        assert count() == 102
        press('Meta+z')
        assert count() == 101
        press('Meta+Shift+z')
        assert count() == 102
        for key,code,n in [('ㅋ','KeyZ',101),('ㅛ','KeyY',102),('z','KeyY',101),('y','KeyZ',102)]:
            p.evaluate("""([key,code])=>document.activeElement.dispatchEvent(
                new KeyboardEvent('keydown',{key,code,ctrlKey:true,bubbles:true,cancelable:true})
            )""", [key,code])
            assert count() == n
        steps('z',100)
        assert count() == 2 and p.is_disabled('#undo')
        press('Control+z')
        assert count() == 2
        steps('y',99)
        assert count() == 101
        press('Meta+y')
        assert count() == 102 and p.is_disabled('#redo')

        # Modal dialogs and text fields must not consume a scene step.
        click('#more')
        click('#help')
        press('Control+z')
        press('Escape')
        p.focus('#query')
        press('Meta+z')
        assert count() == 102
        click('#pointer')
        click('#blank')
        click('#blank')
        click('#undo')
        assert count() == 102
        press('Control+Shift+z')
        assert count() == 0
        press('Control+z')
        p.evaluate("pickAsset('street_furniture.bollard')")
        p.mouse.click(x,y+250)
        assert count() == 103 and p.is_disabled('#redo')
        click('#pointer')
        press('Control+z')
        assert count() == 102 and p.is_enabled('#redo')

        click('#newDrawing')
        press('Meta+y')
        click('#drawingSample')
        assert p.is_disabled('#drawingUndo') and p.is_disabled('#drawingRedo')
        p.evaluate("""()=>{
            const field=document.getElementById('drawingDepth')
            for(let n=1;n<=102;n++){
                field.value=60+n*10
                field.dispatchEvent(new Event('change',{bubbles:true}))
            }
        }""")
        assert depth() == 1080
        p.focus('#drawingName')
        press('Control+z')
        assert depth() == 1080
        p.focus('#drawingStage')
        steps('z',100)
        assert depth() == 80 and p.is_disabled('#drawingUndo')
        steps('y',99)
        press('Meta+y')
        assert depth() == 1080 and p.is_disabled('#drawingRedo')
        press('Meta+z')
        assert depth() == 1070
        press('Control+Shift+z')
        assert depth() == 1080
        click('#drawingRect')
        click('#drawingRect')
        click('#drawingUndo')
        assert p.locator('#drawingStage [data-point]').count() > 4
        click('#drawingRedo')
        assert p.locator('#drawingStage [data-point]').count() == 4
        click('#drawingUndo')
        click('#drawingOptions summary')
        p.fill('#drawingDepth','250')
        p.locator('#drawingDepth').blur()
        assert p.is_disabled('#drawingRedo')
        press('Escape')
        assert count() == 102 and p.is_enabled('#redo')
        press('Control+y')
        assert count() == 103
        assert not errors, errors
        print('PASS ·',source,'· 100 scene and drawing edits, Ctrl/⌘ Z, Y, Shift+Z, branches, controls and dialogs')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            for entry in (['index.html'] if '--index' in sys.argv else ['index.html','Open-Urban-Atlas.html']):
                check(browser,entry)
        finally:
            browser.close()
