"""Interrupt a real gesture, retry, then verify what was saved and undoable."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport=dict(width=1320, height=860), offline=True, accept_downloads=True)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.set_default_timeout(7500)
    click, m, key = page.click, page.mouse, page.keyboard.press

    def save():
        if not page.is_visible('#saveMenu'):
            click('#save')
        with page.expect_download() as result:
            click('#jsonOut')
        return json.loads(result.value.path().read_bytes())['objects']

    def point(x, y):
        return page.locator('#world').evaluate("""(n,[x,y])=>{
          const p=new DOMPoint(.8660254*(x-y),.5*(x+y)).matrixTransform(n.getScreenCTM())
          return [Math.round(p.x),Math.round(p.y)]
        }""", [x, y])

    def start():
        m.move(*point(-4600, 0))
        m.down()
        m.move(*point(4700, 0), steps=5)
        page.wait_for_selector('#workspace.manipulating')

    def blank(tool):
        click('#blank')
        click({'Road': '#tiles [data-code="road.straight"]', 'Walk': '#tiles [data-code="sidewalk.paving"]'}[tool])
        for _ in range(3):
            click('#decrease')

    def inactive():
        assert not page.locator('#workspace.manipulating,#workspace.aiming').count()
        assert page.is_hidden('#readout') and page.is_hidden('#saveMenu')

    try:
        page.goto((ROOT / source).as_uri(), timeout=35000)
        for tool, count in [('Walk', 4), ('Road', 1)]:
            blank(tool)
            # The bars float above the paper, and a fast hand runs off the window
            # over the title bar or the palette. The stroke goes on and ends where it is let go.
            for under in ('#undo', '#increase', '#gridBtn', '#save', 'outside', '#library'):
                start()
                if under == 'outside':
                    m.move(1440, 700, steps=3)
                elif under == '#library':
                    m.move(150, 400, steps=3)
                else:
                    r = page.locator(under).bounding_box()
                    m.move(r['x'] + r['width']/2, r['y'] + r['height']/2, steps=3)
                m.up()
                inactive()
                assert save(), (tool, under)
                key('Control+z')
                assert save() == [], (tool, under)
                click('#zoomPct')
                for _ in range(3):
                    click('#decrease')
            for interruption in ('undo', 'cancel', 'lost', 'blur', 'resize'):
                start()
                if interruption == 'undo':
                    key('Control+z')
                elif interruption == 'cancel':
                    key('Control+s')
                    key('Escape')
                elif interruption == 'lost':
                    # Force a loss that the OS normally delivers on interruption.
                    page.locator('#canvas').evaluate('el=>el.releasePointerCapture(1)')
                    m.move(140, 220)
                elif interruption == 'blur':
                    page.evaluate("window.dispatchEvent(new Event('blur'))")
                else:
                    page.set_viewport_size(dict(width=940, height=690))
                    page.wait_for_selector('#workspace.manipulating', state='detached')
                m.up()
                inactive()
                assert save() == [], (tool, interruption)
                if interruption == 'resize':
                    page.set_viewport_size(dict(width=1320, height=860))
                    assert page.locator('html').bounding_box()['width'] == 1320
                    click('#zoomPct')
                    for _ in range(3):
                        click('#decrease')
            # Don't reselect the tool. It should still work after all these mistakes.
            start()
            key('Control+s')
            assert page.is_hidden('#saveMenu')
            m.up()
            page.wait_for_selector('#saveMenu')
            original = save()
            assert len(original) == count, original
            key('Control+z')
            assert save() == []
            key('Control+y')
            assert save() == original

        # A pending copy is a preview. Cancelling it should preserve the redo
        # entry as well as the existing road and its position.
        click('#pointer')
        m.click(*point(0, 0))
        click('#turnObject')
        turned = save()
        assert turned[0]['rotation'] != original[0]['rotation']
        key('Control+z')
        assert save() == original
        for mode in ('copy', 'move'):
            click('#pointer')
            m.click(*point(0, 0))
            if mode == 'copy':
                click('#groundMode')
                click('#copy')
            else:
                click('#moveHere')
            m.move(*point(0, 11200), steps=4)
            assert page.locator('#workspace.aiming').count() == 1
            if mode == 'copy':
                click('#undo')
            else:
                key('Meta+z')
            inactive()
            m.click(*point(0, 11200))
            assert save() == original and page.is_enabled('#redo')
        key('Control+y')
        assert save() == turned

        # Neither the toolbar nor the window's edge nor the list stops the hand.
        # A line retains every sampled point. Crossing the toolbar and
        # returning to the same endpoint used to leave 17 surplus cells. At an
        # edge the paper goes along after a moment, so only a brush that asks
        # for nothing but the last place is the same after those detours.
        for mode, cells, places in (('#paveLine', 4, [(567, 107)]), ('#paveArea', 3, [(567, 107), (1440, 979), (96, 460)])):
            blank('Walk')
            click(mode)
            start()
            for x, y in places:
                m.move(x, y)
                page.wait_for_selector('#readout:not(.blocked)')
                assert '취소' not in page.inner_text('#readout')
                if mode == '#paveArea':
                    m.move(700, 500)
                m.move(*point(4700, 0))
                page.wait_for_selector('#readout:not(.blocked)')
            m.up()
            line = save()
            assert sum(o['options']['repeat'] for o in line) == cells and len({o['position'][1] for o in line}) == 1, (mode, line)
            key('Control+z')
            assert save() == []
            key('Control+y')
            assert save() == line
        assert not errors, errors
        print('PASS', source, '22 strokes under bars or interrupted, retry, deferred save, copy/move cancel, detours and redo')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as chrome:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(chrome, entry)
