"""Check bounded scene and drawing history with real browser keyboard events."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright
from studio import details, picture, step
from test_drawing import illustration


ROOT = Path(__file__).resolve().parents[1]


def check_grid_recovery(browser, source):
    """Switch sheets with different grids, then reopen the same file by mistake."""
    p = browser.new_page(viewport={'width': 1440, 'height': 930}, offline=True, accept_downloads=True)
    p.set_default_timeout(7000)
    click = p.click

    def export():
        click('#save')
        with p.expect_download() as event:
            click('#jsonOut')
        return json.loads(event.value.path().read_bytes())

    def load(data, name='street.json'):
        p.set_input_files('#sceneFile', dict(name=name, mimeType='application/json',
                                             buffer=json.dumps(data).encode()))
        p.locator('#hint').filter(has_text='작업본을 열었어요').wait_for(state='attached')

    def grid(step):
        click('#snapStepButton')
        click(f'#choiceList [data-value="{step}"]')
        click('#gridBtn')

    try:
        p.goto((ROOT / source).as_uri(), timeout=30000)
        click('#blank')
        click('#tiles [data-code="road.straight"]')
        p.mouse.move(555, 404)
        p.mouse.down()
        p.mouse.move(997, 664, steps=11)
        p.mouse.up()
        click('#pointer')
        grid(300)
        click('#snap')
        original = export()
        assert len(original['objects']) == 1
        assert original['grid'] == dict(stepMm=300, snap=False, visible=True)
        click('#blank')
        grid(600)
        second = export()
        assert not second['objects'] and second['grid'] == dict(stepMm=600, snap=True, visible=False)
        for _ in range(2):
            click('#undo')
            assert export() == original
            click('#redo')
            assert export() == second

        # Reopening the same geometry with only the grid changed must still
        # allow the user to undo the file replacement.
        load(original)
        grid(1200)
        changed = export()
        assert changed['grid'] == dict(stepMm=1200, snap=True, visible=False)
        load(original)
        assert export()['grid'] == original['grid']
        click('#undo')
        assert export() == changed
        click('#blank')
        assert export()['grid'] == changed['grid']
        click('#undo')
        assert export() == changed
        # Identical contents do not make two file destinations interchangeable.
        # The previous file's pending delete must not run in the new one.
        load(original, 'one.json')
        click('#pointer')
        p.locator('#draw [data-ground="asphalt"]').first.click()
        p.keyboard.press('Delete')
        assert not export()['objects']
        click('#undo')
        assert p.is_enabled('#redo') and export() == original
        load(original, 'two.json')
        assert p.is_disabled('#redo')
        p.keyboard.press('Control+y')
        assert export() == original
        click('#undo')
        assert export() == original
        click('#undo')
        assert export() == changed
        print('PASS ·', source, '· grid recovery across blank sheets, file replacement, undo and redo')
    finally:
        p.close()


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
        return round(float(p.input_value('#drawingDepth'))*1000)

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
        picture(p, illustration(p))
        step(p, 'size')
        assert p.is_disabled('#drawingUndo') and p.is_disabled('#drawingRedo')
        p.evaluate("""()=>{
            const field=document.getElementById('drawingDepth')
            for(let n=1;n<=102;n++){
                field.value=.6+n/10
                field.dispatchEvent(new Event('change',{bubbles:true}))
            }
        }""")
        assert depth() == 10800
        p.focus('#drawingName')
        press('Control+z')
        assert depth() == 10800
        p.focus('#drawingStage')
        steps('z',100)
        assert depth() == 800 and p.is_disabled('#drawingUndo')
        steps('y',99)
        press('Meta+y')
        assert depth() == 10800 and p.is_disabled('#drawingRedo')
        press('Meta+z')
        assert depth() == 10700
        press('Control+Shift+z')
        assert depth() == 10800
        # The gable becomes a rectangle. Doing that twice is one step.
        details(p, 'Exact')
        click('#drawingPoints')
        corners = p.locator('#drawingStage [data-grab=point]')
        assert corners.count() == 5
        click('#drawingRect')
        click('#drawingRect')
        assert corners.count() == 4
        click('#drawingUndo')
        assert corners.count() == 5
        click('#drawingRedo')
        assert corners.count() == 4
        click('#drawingUndo')
        p.fill('#drawingDepth','2.5')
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
                check_grid_recovery(browser, entry)
                check(browser,entry)
        finally:
            browser.close()
