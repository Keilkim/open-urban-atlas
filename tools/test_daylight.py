"""Exercise the light card in Chrome: sun and moon, day strip, brightness, off and on, folding, files and exports."""
from pathlib import Path
import json
import math
import sys
import xml.etree.ElementTree as ET

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIELDS = {'time', 'sunX', 'sunY', 'shadow', 'lamps', 'windows', 'tint'}


class Light:
    """The card as somebody sees it: places on the screen and what stands beside them."""

    def __init__(self, page):
        self.page = page

    def knob(self):
        return self.page.locator('#sunKnob').evaluate('n=>{const {e,f}=n.getScreenCTM();return [e,f]}')

    def ring(self):
        box = self.page.locator('#lightHours i').bounding_box()
        return [box['x'] + box['width'] / 2, box['y'] + box['height'] / 2]

    def height(self):
        return int(self.page.get_attribute('#sunPad', 'aria-valuenow'))

    def side(self):
        return self.page.get_attribute('#sunPad', 'aria-valuetext').split(' · ')[0]

    def hour(self):
        return self.page.inner_text('#lightHour')

    def shadow(self):
        path = self.page.locator('[data-shadow] path').first
        return path.get_attribute('d') if path.count() else None

    def drag(self, start, dx, dy, steps=8, release=True):
        mouse = self.page.mouse
        mouse.move(*start)
        mouse.down()
        mouse.move(start[0] + dx, start[1] + dy, steps=steps)
        if release:
            mouse.up()


def opened(browser, source, **options):
    page = browser.new_page(accept_downloads=True, **options)
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.goto(source if source.startswith('http') else (ROOT / source).as_uri(), timeout=60000)
    page.wait_for_selector('html[data-art-loading]', state='detached')
    return page, errors


def check(browser, source):
    page, errors = opened(browser, source, viewport={'width': 1440, 'height': 930})
    click, mouse, light = page.click, page.mouse, Light(page)
    shadow = light.shadow

    def expo(fmt):
        click('#save')
        with page.expect_download() as d:
            click('#' + fmt + 'Out')
        return d.value.path().read_bytes()

    def environment():
        return json.loads(expo('json')).get('environment')

    def set_slider(key, value):
        page.locator('#light-' + key).evaluate("""(e,v)=>{
          e.value=v
          for(const k of ['input','change'])e.dispatchEvent(new Event(k,{bubbles:true}))
        }""", str(value))

    try:
        # The card is there from the start and says that this scene has no light.
        assert page.is_visible('#lightPanel') and page.is_hidden('#environment')
        assert light.hour() == '빛 꺼짐' and page.inner_text('#noLight').split() == ['빛', '켜기']
        assert shadow() is None and environment() is None
        click('[data-sky=night]')
        assert shadow() and light.hour() == '오후 10시'
        assert page.get_attribute('[data-sky=night]', 'aria-pressed') == 'true'
        click('#undo')
        assert shadow() is None and light.hour() == '빛 꺼짐'
        click('[data-sky=day]')
        first = shadow()
        assert first and light.hour() == '오후 2시'
        assert page.is_visible('#skyLight .sunBody') and page.is_hidden('#skyLight .moonBody')
        click('#noLight')
        assert shadow() is None and page.inner_text('#noLight').split() == ['빛', '켜기']
        # The off switch keeps the light for the next touch.
        click('#noLight')
        assert shadow() == first
        assert set(environment()) == FIELDS, 'the ready-made day is stored as it always was'

        # 1. The sun stays under the hand, by as many pixels as the hand moves, and the shadows follow before the release.
        x, y = light.knob()
        light.drag((x + 8, y - 6), 70, 24, release=False)
        assert math.dist(light.knob(), (x + 70, y + 24)) < 1.5, (light.knob(), x, y)
        second = shadow()
        assert second != first
        mouse.up()
        assert shadow() == second
        # The sun stands on the right, so the shadows fall to the left.
        where = page.evaluate('([e,view])=>AtlasDaylight.pad(e,view)', [environment(), 45])
        assert where[0] > 5, where
        page.keyboard.press('Control+z')
        assert shadow() == first and math.dist(light.knob(), (x, y)) < 1
        page.keyboard.press('Control+y')
        assert shadow() == second
        # Esc puts back what was there, and the card stays.
        light.drag(light.knob(), -90, 10, release=False)
        assert shadow() != second
        page.keyboard.press('Escape')
        assert shadow() == second
        mouse.up()
        assert shadow() == second and page.is_visible('#lightPanel')

        # 2. Up and down is the height, sideways is the side that the light comes from.
        click('[data-sky=day]')
        high, side = light.height(), light.side()
        light.drag(light.knob(), 0, -14)
        assert light.height() > high + 15 and light.side() == side
        high = light.height()
        light.drag(light.knob(), 95, 0)
        assert abs(light.height() - high) <= 1 and light.side().startswith('오른쪽')
        # A press on a free spot calls the light there. Straight above there are no long shadows.
        sky = page.locator('#sunPad').bounding_box()
        mouse.click(sky['x'] + sky['width'] / 2, sky['y'] + 70)
        assert light.side() == '그림 뒤쪽' and light.height() < 20
        page.focus('#sunPad')
        page.keyboard.press('Home')
        assert light.height() == 100
        page.keyboard.press('End')
        assert light.height() == 0
        page.keyboard.press('ArrowUp')
        assert light.height() == 5
        page.keyboard.press('ArrowLeft')
        assert light.side() != '그림 뒤쪽'
        # A key that is held down is one step.
        before = shadow()
        for _ in range(6):
            page.keyboard.down('ArrowUp')
        page.keyboard.up('ArrowUp')
        assert light.height() == 35
        page.keyboard.press('Control+z')
        assert shadow() == before and light.height() == 5
        assert page.is_visible('#lightPanel')
        # Also in the outermost corner nothing lies over the light. It can be taken again there.
        for x, y in ((300, -90), (-300, -90), (300, 90), (-300, 90)):
            light.drag(light.knob(), x, y)
            corner = light.knob()
            light.drag((corner[0] - 7, corner[1] - 7), -70 if x > 0 else 70, 20 if y < 0 else -20)
            assert math.dist(light.knob(), (corner[0] - (70 if x > 0 else -70), corner[1] + (20 if y < 0 else -20))) < 1.5, (x, y)
            assert page.is_visible('#lightPanel')

        # 3. One movement goes from the morning into the night. The sun hands over to the moon.
        click('[data-sky=morning]')
        assert light.hour() == '오전 8시' and light.side().startswith('오른쪽')
        state = shadow()
        left = light.ring()
        strip = page.locator('#lightHours').bounding_box()
        mouse.move(*left)
        mouse.down()
        seen, last = [], 0
        for step in range(1, 25):
            mouse.move(left[0] + (strip['x'] + strip['width'] - left[0]) * step / 24, left[1])
            minute = int(page.input_value('#light-clock'))
            assert minute >= last
            last = minute
            seen.append((page.get_attribute('#lightPanel', 'class'), light.hour(), page.evaluate("getComputedStyle(document.getElementById('canvas')).backgroundColor")))
        mouse.up()
        moon = [' night' in cls for cls, _, _ in seen]
        assert not moon[0] and moon[-1] and moon == sorted(moon), 'the moon comes once'
        assert len({hour for _, hour, _ in seen}) > 15 and len({sky for _, _, sky in seen}) > 8
        assert light.hour() == '밤 12시'
        click('#undo')
        assert light.hour() == '오전 8시' and shadow() == state, 'the whole way is one step'
        # Whatever the hour and the direction of the view, a press on the sun or the moon means it, and the hour can be read.
        for angle in (225, 45):
            click('#chooseView')
            click('#paletteDirections [data-angle="' + str(angle) + '"]')
            for minute in (360, 570, 660, 840, 1080, 1130, 1320, 1440):
                set_slider('clock', minute)
                x, y = light.knob()
                assert all(page.evaluate("([x,y])=>!!document.elementFromPoint(x,y).closest('#sunPad')", [x + a, y + b])
                           for a, b in ((0, 0), (0, -10), (10, 0), (-10, 0), (0, 10))), (angle, minute)
                assert y + 10 <= page.locator('#lightHour').bounding_box()['y'] + 1, (angle, minute)

        # 4. What was put by hand stays until the strip is moved again.
        click('[data-sky=day]')
        light.drag(light.knob(), 100, 20)
        by_hand = environment()
        click('#lightMore')
        set_slider('lamps', 40)
        assert {k: environment()[k] for k in ('sunX', 'sunY')} == {k: by_hand[k] for k in ('sunX', 'sunY')}
        set_slider('clock', 1320)
        moved = environment()
        night = page.evaluate('AtlasDaylight.presets.night')
        assert [moved['sunX'], moved['sunY']] == [night['sunX'], night['sunY']]
        assert moved['lamps'] == 40 and moved['windows'] == night['windows']
        # The word brings the ready-made light of its hour.
        click('[data-sky=night]')
        assert environment() == night

        # 5. Lamps, windows and colours, each for itself.
        assert page.is_visible('#skyLight .moonBody') and page.is_hidden('#skyLight .sunBody')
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
        set_slider('clock', 1200)
        assert page.input_value('#light-lamps') == '0', 'lamps that were put out stay out'
        set_slider('shadow', 0)
        assert shadow() is None
        click('[data-sky=night]')
        set_slider('tint', 95)
        assert page.get_attribute('#lampGlow stop:nth-child(2)', 'stop-color').startswith('#a')
        page.locator('#lampColor').evaluate("""e=>{
          e.value='#80e3da'
          for(const k of ['input','change'])e.dispatchEvent(new Event(k))
        }""")
        assert page.get_attribute('#lampGlow stop:nth-child(2)', 'stop-color') == '#80e3da'

        # 6. Brighter and darker, also at night. The middle is the drawing as it was and leaves no trace.
        def ground():
            color = page.evaluate("getComputedStyle(document.getElementById('canvas')).backgroundColor")
            return sum(int(n) for n in color[4:-1].split(','))
        normal = ground()
        set_slider('brightness', 90)
        assert ground() > normal + 40
        assert environment()['brightness'] == 90
        set_slider('brightness', 15)
        assert ground() < normal
        set_slider('brightness', 51)
        assert ground() == normal and 'brightness' not in environment()
        set_slider('brightness', 70)

        # 7. Files. New keys are optional, everything else in them is refused.
        snapshot = json.loads(expo('json'))
        lit = snapshot['environment']
        assert lit['color'] == '#80e3da' and lit['brightness'] == 70
        for bad in [{'color': 'url(bad)'}, {'shadow': -1}, {'sunX': 90, 'sunY': 90}, {'time': '100'},
                    {'brightness': 101}, {'brightness': '50'}, {'clock': 100}, {'clock': 600.5}]:
            assert page.evaluate("""e=>{
              try{AtlasScene.decode({...ATLAS.scene,environment:e})}catch{ return true }
              return false
            }""", {**lit, **bad}), bad
        svg = expo('svg')
        assert b'var(--' not in svg and b'NaN' not in svg and b'undefined' not in svg
        root = ET.fromstring(svg)
        assert root.find('.//*[@id="lightPool"]') is not None
        assert len(set(n.get('fill') for n in root.findall('.//*[@data-room]'))) >= 3
        assert root.find('.//*[@data-ground="arrow-straight"]') is not None
        # The picture has the colours of the screen.
        sky_now = page.evaluate("getComputedStyle(document.getElementById('canvas')).backgroundColor")
        paper = '#' + ''.join('%02x' % int(n) for n in sky_now[4:-1].split(','))
        assert paper.encode() in svg, paper
        assert expo('png').startswith(b'\x89PNG')

        def load(environment):
            data = {k: v for k, v in snapshot.items() if k != 'environment'}
            if environment:
                data['environment'] = environment
            page.set_input_files('#sceneFile', {'name': 'light.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()})
            page.wait_for_timeout(300)

        load(lit)
        assert shadow() and environment() == lit
        # A scene from before has neither an hour nor a brightness. It stays as it is, whatever is turned.
        for name, hour in (('day', '오후 2시'), ('dusk', '오후 6시'), ('night', '오후 10시')):
            old = page.evaluate('k=>AtlasDaylight.presets[k]', name)
            load(old)
            assert light.hour() == hour and environment() == old
        for angle in (135, 225, 315, 45):
            place = light.knob()
            click('#chooseView')
            click('#paletteDirections [data-angle="' + str(angle) + '"]')
            assert shadow() and page.inner_text('#degrees') == str(angle) + '°'
            # The light belongs to the ground, so it moves in the sky when the view turns.
            assert math.dist(place, light.knob()) > 10
        assert environment() == old
        load(None)
        assert light.hour() == '빛 꺼짐' and shadow() is None and environment() is None

        # 8. The sky switches the light on again, and a press on the drawing does not close the card.
        sky = page.locator('#sunPad').bounding_box()
        mouse.click(sky['x'] + 60, sky['y'] + 40)
        assert shadow() and light.hour() == '오후 2시'
        mouse.click(900, 160)
        assert page.is_visible('#lightPanel')
        # Folded it is one round button. That is remembered on this device.
        click('#closeLight')
        assert page.is_hidden('#lightPanel')
        box = page.locator('#environment').bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44
        page.reload()
        page.wait_for_selector('html[data-art-loading]', state='detached')
        assert page.is_hidden('#lightPanel')
        page.locator('#environment').press('Enter')
        expect(page.locator('#sunPad')).to_be_focused()
        page.reload()
        page.wait_for_selector('html[data-art-loading]', state='detached')
        assert page.is_visible('#lightPanel')
        assert not errors, errors
        print('PASS', source, '· sun and moon, day strip, brightness, lamps, off and on, folding, undo, files, SVG, PNG, views')
    finally:
        page.close()


def beside_panel(browser, source):
    """The property panel and the light share the right side. The light gives way."""
    page, errors = opened(browser, source, viewport={'width': 1280, 'height': 720})
    try:
        def boxes():
            return page.evaluate("""()=>Object.fromEntries(['inspector','lightPanel','environment'].map(id=>{
              const b=document.getElementById(id).getBoundingClientRect()
              return [id,b.width?[b.left,b.top,b.right,b.bottom]:null]
            }))""")
        house = page.locator('#draw .unit[data-code="building.street"]').first
        house.click(position={'x': 40, 'y': 60}, force=True) if house.count() else page.mouse.click(790, 250)
        if page.get_attribute('#toggleProperties', 'aria-pressed') != 'true':
            page.click('#toggleProperties')
        page.wait_for_timeout(300)
        now = boxes()
        panel = now['inspector']
        assert panel, now
        for other in (now['lightPanel'], now['environment']):
            assert not other or panel[2] <= other[0] + 1 or panel[0] >= other[2] - 1 or panel[3] <= other[1] + 1, now
        if panel[0] > 640:
            assert now['environment'] and not now['lightPanel'], 'the light folds, not the panel'
            assert page.evaluate('inspector.scrollHeight<=inspector.clientHeight+2')
            # Asked for it opens all the same and the panel scrolls above it.
            page.click('#environment')
            page.wait_for_timeout(250)
            now = boxes()
            assert now['lightPanel'] and now['inspector'][3] <= now['lightPanel'][1] + 1, now
            page.click('#closeLight')
        page.keyboard.press('Escape')
        page.keyboard.press('Escape')
        # A small window starts with the round button, where the card would lie on the drawing.
        page.evaluate("localStorage.removeItem('atlas.light')")
        for w, h, stands in [(745, 650, False), (1024, 768, True), (800, 600, False), (820, 1180, True)]:
            page.set_viewport_size({'width': w, 'height': h})
            page.wait_for_timeout(250)
            assert page.is_visible('#lightPanel') is stands and page.is_visible('#environment') is not stands, (w, h)
        assert not errors, errors
    finally:
        page.close()


def resting(browser, source):
    """The hour of a light that is switched off stays with the work it was chosen for."""
    page, errors = opened(browser, source, viewport={'width': 1440, 'height': 930})
    clock = lambda: page.get_attribute('#light-clock', 'aria-valuetext')

    def scene():
        page.click('#save')
        with page.expect_download() as d:
            page.click('#jsonOut')
        return json.loads(d.value.path().read_bytes())

    try:
        page.click('#blank')
        blank = scene()
        page.click('[data-sky=night]')
        night = page.input_value('#light-clock')
        page.click('#noLight')
        page.evaluate("()=>pickAsset('street_furniture.bin')")
        page.mouse.click(720, 420)
        page.keyboard.press('Escape')
        own = scene()
        assert len(own['objects']) == 1 and 'environment' not in own and not [k for k in own if 'light' in k.lower()]
        assert page.input_value('#light-clock') == night
        # Somebody else's drawing starts with the day, one step back brings the own night again.
        page.set_input_files('#sceneFile', {'name': 'other.json', 'mimeType': 'application/json',
                                            'buffer': json.dumps({**own, 'sceneId': 'SC-OTHER'}).encode()})
        expect(page.locator('#hint')).to_contain_text('작업본을 열었어요')
        assert clock().endswith('낮') and page.input_value('#light-clock') != night
        page.click('#undo')
        assert page.input_value('#light-clock') == night
        page.click('#redo')
        assert clock().endswith('낮')
        page.click('#noLight')
        assert scene()['environment']['time'] == 0
        # So does a new page, and the draft of this browser knows the hour after a reload.
        page.click('#blank')
        assert clock().endswith('낮') and scene()['objects'] == blank['objects']
        page.click('[data-sky=dusk]')
        dusk = page.input_value('#light-clock')
        page.click('#noLight')
        page.evaluate("()=>pickAsset('street_furniture.bin')")
        page.mouse.click(720, 420)
        page.keyboard.press('Escape')
        expect(page.locator('#saveStatus')).to_contain_text('저장')
        page.wait_for_timeout(1200)
        page.reload()
        page.wait_for_selector('html[data-art-loading]', state='detached')
        page.wait_for_selector('#draw>[data-id]')
        assert light_off(page) and page.input_value('#light-clock') == dusk, clock()
        page.click('#noLight')
        assert page.input_value('#light-clock') == dusk
        assert not errors, errors
        print('PASS', source, '· the hour belongs to its work: other file, undo, redo, new page and reload')
    finally:
        page.close()


def light_off(page):
    return page.inner_text('#noLight').split() == ['빛', '켜기']


def mobile(browser, source):
    p, errors = opened(browser, source, viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    light = Light(p)
    try:
        # It starts as one round button and leaves most of the drawing in view when it opens.
        assert p.is_hidden('#lightPanel')
        box = p.locator('#environment').bounding_box()
        zoom = p.locator('.zoom').bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44 and box['y'] + box['height'] <= zoom['y'] and box['x'] > 195
        p.tap('#environment')
        p.wait_for_timeout(250)
        p.tap('[data-sky=night]')
        assert light.hour() == '오후 10시'

        def share():
            card, canvas = p.locator('#lightPanel').bounding_box(), p.locator('#canvas').bounding_box()
            assert card['x'] >= canvas['x'] and card['x'] + card['width'] <= canvas['x'] + canvas['width']
            assert card['y'] >= canvas['y'] and card['y'] + card['height'] <= canvas['y'] + canvas['height']
            return card['width'] * card['height'] / canvas['width'] / canvas['height']
        assert share() <= .3
        before = light.knob()
        p.tap('#sunPad', position={'x': 170, 'y': 45})
        assert math.dist(light.knob(), before) > 30
        # A real finger drag must stay inside the lighting tool. One undo
        # restores its starting point, instead of undoing each move sample.
        before = light.knob()
        touch = p.context.new_cdp_session(p)

        def finger(kind, x=0, y=0):
            touch.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y}] if kind != 'touchEnd' else []})
            # The browser hands the last place of a finger on with the next frame.
            p.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        finger('touchStart', before[0] + 14, before[1] + 6)
        for k in range(1, 8):
            finger('touchMove', before[0] + 14 - 15 * k, before[1] + 6 + 3 * k)
        now = light.knob()
        assert math.dist(now, (before[0] - 105, before[1] + 21)) < 2, (before, now)
        finger('touchEnd')
        p.tap('#undo')
        assert math.dist(light.knob(), before) < 1
        # The strip under a finger.
        ring = light.ring()
        finger('touchStart', *ring)
        for k in range(1, 8):
            finger('touchMove', ring[0] - 12 * k, ring[1])
        finger('touchEnd')
        assert light.hour().startswith(('오전', '낮', '오후 1', '오후 2')), light.hour()
        assert abs(light.ring()[0] - (ring[0] - 84)) < 3
        p.tap('#undo')
        assert light.hour() == '오후 10시'
        for w, h in [(320, 568), (390, 844), (660, 375)]:
            p.set_viewport_size({'width': w, 'height': h})
            p.wait_for_timeout(250)
            assert p.is_visible('#lightPanel') is False or p.is_visible('#sunPad')
            if p.is_visible('#environment'):
                p.tap('#environment')
                p.wait_for_timeout(250)
            if p.is_hidden('#lightingDetails'):
                p.tap('#lightMore')
                p.wait_for_timeout(150)
            assert share() <= .4, (w, h, share())
            p.locator('#light-lamps').scroll_into_view_if_needed()
            box = p.locator('#light-lamps').bounding_box()
            p.touchscreen.tap(box['x'] + 13, box['y'] + box['height'] / 2)
            assert int(p.input_value('#light-lamps')) <= 3, p.input_value('#light-lamps')
            p.locator('#lightMore').scroll_into_view_if_needed()
            p.tap('#lightMore')
        p.set_viewport_size({'width': 390, 'height': 844})
        p.wait_for_timeout(250)
        # The menu of the view lies over the card and leaves it open.
        p.tap('#chooseView')
        assert p.is_visible('#paletteDirections') and p.is_visible('#lightPanel')
        p.keyboard.press('Escape')
        p.tap('#closeLight')
        assert p.is_hidden('#lightPanel')
        p.reload()
        p.wait_for_selector('html[data-art-loading]', state='detached')
        assert p.is_hidden('#lightPanel') and p.is_visible('#environment')
        assert not errors, errors
        print('PASS', source, '· touch lighting, sizes and menu')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            check(b, entry)
            mobile(b, entry)
        beside_panel(b, 'index.html')
        resting(b, 'index.html')
        b.close()
