"""Exercise actual drags, lights, scene validation and portable exports in Chrome."""
from pathlib import Path
import json
import sys
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport={'width': 1440, 'height': 930}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    click, mouse = page.click, page.mouse

    def open_panel():
        if page.is_hidden('#lightPanel'):
            click('#environment')

    def expo(fmt):
        click('#save')
        with page.expect_download() as d:
            click('#' + fmt + 'Out')
        return d.value.path().read_bytes()

    def set_slider(key, value):
        page.locator('#light-' + key).evaluate("""(e,v)=>{
          e.value=v
          for(const k of ['input','change'])e.dispatchEvent(new Event(k,{bubbles:true}))
        }""", str(value))

    def shadow():
        return page.get_attribute('[data-shadow] path', 'd')

    try:
        page.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=35000)
        page.wait_for_selector('html[data-art-loading]', state='detached')
        assert page.locator('[data-shadow]').count() == 0
        # Header presets work without opening the panel. Imported scenes
        # with effects disabled remain unlit until a preset is chosen.
        assert page.get_attribute('[data-quick-sky=off]', 'aria-pressed') == 'true'
        click('[data-quick-sky=night]')
        assert page.is_hidden('#lightPanel') and shadow()
        assert page.get_attribute('[data-quick-sky=night]', 'aria-pressed') == 'true'
        click('#undo')
        assert not page.locator('[data-shadow]').count()
        click('[data-quick-sky=day]')
        click('[data-quick-sky=off]')
        assert not page.locator('[data-shadow]').count()
        click('#chooseView')
        open_panel()
        assert page.is_hidden('#paletteDirections')
        assert page.is_hidden('#light-time')
        click('[data-sky=day]')
        assert page.is_visible('#padSun') and page.is_hidden('#padMoon')
        first = shadow()
        assert int(page.input_value('#light-height'))>60
        set_slider('height',100)
        assert first!=shadow()
        assert page.inner_text('output[for=light-height]')=='100%'
        set_slider('shadow',0)
        assert not page.locator('[data-shadow]').count()
        click('[data-sky=day]')
        assert shadow()==first
        miniature = page.get_attribute('#houseShade','d')
        area = page.locator('#sunPad').bounding_box()
        mouse.move(area['x'] + 51, area['y'] + 48)
        mouse.down()
        mouse.move(area['x'] + 190, area['y'] + 90, steps=14)
        mouse.up()
        second = shadow()
        assert first != second
        assert miniature != page.get_attribute('#houseShade','d')
        # The sun went down and right. The crown shadow falls up and left.
        assert page.locator('#crownShade').evaluate('''e=>{
          const {e:x,f:y}=e.transform.baseVal.getItem(0).matrix
          return x<213 && y<105
        }''')
        page.keyboard.press('Control+z')
        assert shadow() == first
        page.keyboard.press('Control+y')
        assert shadow() == second
        open_panel()
        mouse.move(area['x'] + 30, area['y'] + 27)
        mouse.down()
        mouse.move(area['x'] + 107, area['y'] + 39, steps=4)
        assert shadow() != second
        page.keyboard.press('Escape')
        mouse.up()
        assert shadow() == second and page.is_visible('#lightPanel')

        # Moving on the rim turns the light while preserving its altitude.
        # Moving the knob vertically changes only the altitude, not the bearing.
        def vector():
            return page.locator('#sunPad').evaluate("""pad=>{
              const m=document.querySelector('#crownShade').transform.baseVal.getItem(0).matrix
              const x=(213-m.e)/(.63*.75), y=(105-m.f)/(.365*.75)
              return [Math.atan2(y,x),Math.hypot(x,y)]
            }""")

        def move_sun(dx, dy):
            x, y = page.locator('#sunKnob').evaluate("""n=>{
              const {e,f}=n.getScreenCTM()
              return [e,f]
            }""")
            mouse.move(x, y)
            mouse.down()
            mouse.move(x+dx, y+dy, steps=8)
            mouse.up()

        click('[data-sky=day]')
        angle, length = vector()
        move_sun(0, -29)
        high, short = vector()
        assert abs(high-angle)<.03 and length-short>24
        move_sun(60, 0)
        rotated, same = vector()
        assert abs(rotated-high)>1 and abs(short-same)<1
        mouse.click(area['x']+255,area['y']+122)
        around, radius = vector()
        assert abs(around)<.04 and abs(short-radius)<1.5
        mouse.click(area['x']+150,area['y']+153)
        assert abs(vector()[0]-1.571)<.05
        page.focus('#sunPad')
        page.keyboard.press('Home')
        assert vector()[1]<.1
        assert shadow() != second
        page.keyboard.press('End')
        assert vector()[1]>=99
        page.keyboard.press('ArrowUp')
        assert 89<=vector()[1]<=91
        page.keyboard.press('Escape')
        assert page.is_hidden('#lightPanel')
        open_panel()
        click('[data-sky=dusk]')
        assert page.get_attribute('#sunPad','data-time') == '50'
        click('#lightingDetails summary')
        assert page.is_visible('#light-time')
        set_slider('time', 100)
        assert page.is_visible('#padMoon') and page.is_hidden('#padSun')
        assert page.get_attribute('#environment','data-sky-icon') == 'night'
        assert page.input_value('#light-lamps') == '92'
        assert page.input_value('#light-windows') == '88'
        assert page.locator('[fill="url(#lampGlow)"]').count() == 4
        assert page.locator('#draw [data-vehicle-light]').count() == 4
        assert page.locator('#libraryArt [data-part=pane][data-room]').count() > 3
        set_slider('lamps', 0)
        assert page.locator('[fill="url(#lampGlow)"]').count() == 0
        assert page.locator('#draw [data-vehicle-light], #draw [data-headlight-beam]').count() == 0
        set_slider('windows', 0)
        assert page.locator('[fill="url(#shopPool)"]').count() == 0
        set_slider('time', 76)
        assert page.input_value('#light-lamps') == '0'
        click('[data-sky=night]')
        set_slider('tint', 95)
        assert page.get_attribute('#lampGlow stop:nth-child(2)', 'stop-color').startswith('#a')
        page.locator('#lampColor').evaluate("""e=>{
          e.value='#80e3da'
          for(const k of ['input','change'])e.dispatchEvent(new Event(k))
        }""")
        assert page.get_attribute('#lampGlow stop:nth-child(2)', 'stop-color') == '#80e3da'
        snapshot = json.loads(expo('json'))
        light = snapshot['environment']
        assert light['color'] == '#80e3da'
        for bad in [{'color': 'url(bad)'}, {'shadow': -1}, {'sunX': 90, 'sunY': 90}, {'time': '100'}]:
            assert page.evaluate("""e=>{
              try{AtlasScene.decode({...ATLAS.scene,environment:e})}catch{ return true }
              return false
            }""", {**light, **bad})
        svg = expo('svg')
        assert b'var(--' not in svg and b'NaN' not in svg and b'undefined' not in svg
        root = ET.fromstring(svg)
        assert root.find('.//*[@id="lightPool"]') is not None
        assert len(set(n.get('fill') for n in root.findall('.//*[@data-room]'))) >= 3
        assert root.find('.//*[@data-ground="arrow-straight"]') is not None
        assert expo('png').startswith(b'\x89PNG')
        open_panel()
        click('#noLight')
        assert not page.locator('[data-shadow]').count()
        assert 'environment' not in json.loads(expo('json'))
        page.set_input_files('#sceneFile', {'name': 'night.json','mimeType': 'application/json',
                                           'buffer': json.dumps(snapshot).encode()})
        page.wait_for_selector('[data-shadow]')
        assert light == json.loads(expo('json'))['environment']
        for a in (135, 225, 315, 45):
            click('#chooseView')
            click('#paletteDirections [data-angle="'+str(a)+'"]')
            assert shadow()
            assert page.inner_text('#degrees') == str(a)+'°'
        assert not errors, errors
        print('PASS', source, '· sunlight drag, keyboard, undo, time, colour, lamps, rooms, validation, JSON, SVG, PNG, views')
    finally:
        page.close()


def mobile(browser, source):
    p = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    try:
        p.goto(source if source.startswith('http') else (ROOT/source).as_uri(), timeout=35000)
        p.tap('#environment')
        p.tap('[data-sky=night]')
        box = p.locator('#lightPanel').bounding_box()
        assert box['y'] >= 415 and box['width'] <= 390
        before = p.get_attribute('#sunKnob','transform')
        p.tap('#sunPad',position={'x':203,'y':58})
        assert p.get_attribute('#sunKnob','transform') != before
        # A real finger drag must stay inside the lighting tool. One undo
        # restores its starting point, instead of undoing each move sample.
        before = p.get_attribute('#sunKnob', 'transform')
        pad = p.locator('#sunPad').bounding_box()
        touch = p.context.new_cdp_session(p)
        for kind, x, y in [('touchStart', .6, .35), ('touchMove', .4, .43),
                           ('touchMove', .24, .7), ('touchEnd', 0, 0)]:
            touch.send('Input.dispatchTouchEvent', {
                'type': kind,
                'touchPoints': [{'x': pad['x'] + pad['width'] * x, 'y': pad['y'] + pad['height'] * y}]
                if kind != 'touchEnd' else []
            })
        assert p.get_attribute('#sunKnob', 'transform') != before
        p.tap('#undo')
        p.tap('#environment')
        assert p.get_attribute('#sunKnob', 'transform') == before
        for w,h in [(320,568),(390,844)]:
            p.set_viewport_size({'width':w,'height':h})
            p.tap('#lightingDetails summary')
            p.wait_for_function('''()=> {
              const e=document.getElementById('light-lamps').getBoundingClientRect()
              return e.height>0 && e.bottom<=innerHeight
            }''')
            p.tap('#light-lamps',position={'x':2,'y':16})
            assert p.input_value('#light-lamps') == '0'
            p.tap('#lightingDetails summary')
        for w,h in [(660,375),(980,680)]:
            p.set_viewport_size({'width':w,'height':h})
            p.wait_for_function('''()=> {
              const box=id=>document.getElementById(id).getBoundingClientRect()
              return box('lightPanel').right<=box('canvas').left &&
                box('sunPad').bottom <= innerHeight
            }''')
            p.tap('[data-sky=dusk]')
            assert p.get_attribute('#environment','data-sky-icon') == 'dusk'
        p.tap('#chooseView')
        assert p.is_visible('#paletteDirections') and p.is_hidden('#lightPanel')
        print('PASS', source, '· touch lighting and menu switch')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            check(b, entry)
            mobile(b, entry)
        b.close()
