"""From a photo to a building in the street: every answer is given on the picture itself, offline."""
import base64
import json
import re
import sys
from math import hypot
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from studio import bare, centre, details, drag, field, handle, model, pull, ready, step

ROOT = Path(__file__).resolve().parents[1]
SIZE = 900, 700
CORNERS = [[250, 60], [640, 150], [640, 600], [250, 640]]

# Four rows of four windows over a shop with a sign and a door, seen from below
# and from the side, with sky and pavement around it.
PHOTO = """([[width, height], corners]) => {
    const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
    const [flat, f] = make(500, 650), box = (color, ...r) => { f.fillStyle = color; f.fillRect(...r) }
    box('#b8654a', 0, 0, 500, 650)
    for (let row = 0; row < 4; row++) for (let n = 0; n < 4; n++) {
        box('#efe9df', 50 + n * 105, 40 + row * 112, 86, 76)
        box('#31475a', 56 + n * 105, 46 + row * 112, 74, 64)
    }
    box('#f4f2ea', 40, 500, 270, 38)
    for (let n = 0; n < 6; n++) box('#1d5c94', 90 + n * 30, 509, 18, 20)
    box('#31444f', 40, 555, 270, 80)
    box('#3a2b22', 350, 550, 90, 100)
    const [photo, p] = make(width, height), sky = p.createLinearGradient(0, 0, 0, height)
    sky.addColorStop(0, '#6fa3d8'); sky.addColorStop(1, '#d6e6f2')
    p.fillStyle = sky; p.fillRect(0, 0, width, height)
    p.fillStyle = '#9a968f'; p.fillRect(0, 590, width, height - 590)
    const wall = f.getImageData(0, 0, 500, 650).data, image = p.getImageData(0, 0, width, height)
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners
    const [sx, sy, ax, bx, ay, by] = [x0 - x1 + x2 - x3, y0 - y1 + y2 - y3, x1 - x2, x3 - x2, y1 - y2, y3 - y2]
    const det = ax * by - bx * ay, g = (sx * by - bx * sy) / det, h = (ax * sy - sx * ay) / det
    const [a, b, c, d, e, i] = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0]
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const k = (d * h - e * g) * x + (b * g - a * h) * y + a * e - b * d
        const u = ((e - i * h) * x + (c * h - b) * y + b * i - c * e) / k, v = ((i * g - d) * x + (a - c * g) * y + c * d - a * i) / k
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue
        const from = 4 * (Math.floor(v * 650) * 500 + Math.floor(u * 500)), to = 4 * (y * width + x)
        for (let n = 0; n < 3; n++) image.data[to + n] = wall[from + n]
    }
    p.putImageData(image, 0, 0)
    return photo.toDataURL().split(',')[1]
}"""

# A garden from above: two paths that cross under a pond, and a deck.
GARDEN = """() => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), box = (color, ...r) => { g.fillStyle = color; g.fillRect(...r) }
    c.width = 900; c.height = 600
    box('#8db274', 0, 0, 900, 600); box('#dcd3c2', 0, 240, 900, 100); box('#dcd3c2', 390, 0, 120, 600)
    box('#6fb7c9', 320, 200, 260, 180); box('#b9793f', 50, 60, 150, 90)
    return c.toDataURL().split(',')[1]
}"""

# A house with a red pitched roof on a white sheet.
GABLE = """() => {
    const c = document.createElement('canvas'), g = c.getContext('2d'), box = (color, ...r) => { g.fillStyle = color; g.fillRect(...r) }
    c.width = 900; c.height = 800
    box('#ffffff', 0, 0, 900, 800); box('#ecd6a4', 200, 330, 500, 400)
    g.fillStyle = '#b5483a'; g.beginPath(); g.moveTo(160, 340); g.lineTo(450, 110); g.lineTo(740, 340); g.fill()
    box('#5b8ba3', 260, 400, 110, 100); box('#5b8ba3', 530, 400, 110, 100); box('#6d4025', 400, 560, 100, 170)
    return c.toDataURL().split(',')[1]
}"""

# The colour the stage shows in the middle of a plot, or at another place on it.
SHOWN = """([i, x, y]) => {
    const stage = document.querySelector('#drawingStage'), canvas = stage.querySelector('canvas'), s = canvas.getBoundingClientRect()
    const r = stage.querySelector(`[data-space-patch="${i}"]`).getBoundingClientRect(), k = canvas.width / s.width
    return [...canvas.getContext('2d').getImageData((r.x + r.width * x - s.x) * k, (r.y + r.height * y - s.y) * k, 1, 1).data.slice(0, 3)]
}"""

# A file that is pasted or dropped, as the browser hands it over.
GIVE = """([way, data, type]) => {
    const files = new DataTransfer(), bytes = Uint8Array.from(atob(data), c => c.charCodeAt())
    files.items.add(new File([bytes], 'my-street.png', {type}))
    const more = {bubbles: true, cancelable: true}
    if (way === 'drop') document.querySelector('#drawingDrop').dispatchEvent(new DragEvent('drop', {dataTransfer: files, ...more}))
    else document.querySelector('#drawingDialog').dispatchEvent(new ClipboardEvent('paste', {clipboardData: files, ...more}))
}"""

# Where the four corners are on the photo, in its own pixels.
FOUND = """([width, height]) => {
    const stage = document.querySelector('#drawingStage'), numbers = text => text.match(/-?[\\d.]+/g).map(Number)
    const [left, top, w, h] = numbers(stage.querySelector('.veil').getAttribute('d'))
    return [...stage.querySelectorAll('g[data-grab=corner]')].map(g => {
        const [x, y] = numbers(g.getAttribute('transform'))
        return [(x - left) / w * width, (y - top) / h * height]
    })
}"""

# How many windows of the upper storeys a drawing shows, and in how many columns.
WINDOWS = """([o, size]) => {
    const now = {...o, ...size}, upper = AtlasBays.openings(o).filter(p => p.role === 'window' && p.y + p.h < .76).map(p => p.index)
    const list = AtlasExtrude.patches(now).filter(p => upper.includes(p.index))
    return {count: list.length, columns: new Set(list.map(p => Math.round(p.lo[0] * 1000))).size, colours: [...new Set(list.map(p => p.color.slice(1)))]}
}"""

# Every window of these colours that is drawn in the scene.
DRAWN = """colours => [...document.querySelectorAll('#draw .unit path')].filter(e => colours.some(c => (e.getAttribute('fill') || '').includes(c))).length"""

LAMPS = '#drawingStage g[data-grab=lamp]'
BALLOON = '#drawingStage .balloon text'


def photo(p):
    return p.evaluate(PHOTO, [SIZE, CORNERS])


def corners(p):
    return p.evaluate(FOUND, SIZE)


def lit(p):
    return [i for i, d in enumerate(model(p)['details']) if d.get('lit')]


def scene(p):
    p.click('#save')
    with p.expect_download() as download:
        p.click('#jsonOut')
    return download.value.path().read_bytes()


def arrive(p):
    """Two presses: paste a photo, put the building into the scene."""
    data = photo(p)
    p.click('#newDrawing')
    p.evaluate(GIVE, ['paste', base64.b64encode(b'no picture').decode(), 'text/plain'])
    expect(p.locator('#drawingError')).to_contain_text('PNG, JPG, WebP')
    p.evaluate(GIVE, ['paste', base64.b64encode(b'from a phone').decode(), 'image/heic'])
    expect(p.locator('#drawingError')).to_contain_text('HEIC')
    p.evaluate(GIVE, ['drop', data, 'image/png'])
    ready(p)
    expect(p.locator('#drawingError')).to_be_hidden()
    # The wall was found between the sky and the pavement, and read as a building.
    for got, want in zip(corners(p), CORNERS):
        assert hypot(got[0]-want[0], got[1]-want[1]) < 12, [got, want]
    o = model(p)
    assert o['kind'] == 'building' and p.text_content('#drawingFloorCount') == '5층', o
    assert .7 < o['widthMm']/o['heightMm'] < .95, o
    assert o['stretch']['repeatDetails'] and o['crossStretch']['repeatDetails'], o
    assert p.evaluate(WINDOWS, [o, {}])['count'] == 16 and lit(p)
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    expect(p.locator('#draw .unit')).to_have_count(1)
    # It is selected, and both handles are there to pull.
    expect(p.locator('#highlight [data-axis="0"]').first).to_be_attached()
    expect(p.locator('#highlight [data-axis="2"]').first).to_be_attached()
    raw = scene(p)
    assert b'base64,' not in raw and b'my-street' not in raw
    kept = p.evaluate('() => JSON.stringify([{...localStorage}, {...sessionStorage}])')
    assert 'base64,' not in kept and 'my-street' not in kept
    p.click('#undo')
    expect(p.locator('#draw .unit')).to_have_count(0)
    return data


def steps(p, data):
    """Four questions, freely walked through, each answered with the hand."""
    p.click('#newDrawing')
    p.evaluate(GIVE, ['paste', data, 'image/png'])
    ready(p)
    now = p.locator('#drawingSteps [aria-current=step]')
    asked = []
    for name in ('photo', 'size', 'stretch', 'light'):
        expect(now).to_have_attribute('data-step', name)
        asked.append(p.inner_text('#drawingAsk'))
        assert p.locator('#drawingStage').bounding_box()['height'] >= 420
        if name != 'light':
            p.click('#drawingNext')
    assert asked == ['건물 네 모서리에 맞춰 주세요', '몇 층인가요?',
                     '옆으로 넓히거나 위로 높일 때 어디가 늘어날까요?', '밤에 불이 켜질 곳을 눌러 보세요']
    expect(p.locator('#drawingNext')).to_be_hidden()
    p.click('#drawingBack')
    expect(now).to_have_attribute('data-step', 'stretch')

    # Pulling a corner of the picture away and one step back.
    step(p, 'photo')
    before = model(p)
    pull(p, 'corner', 40, 30, '[data-i="0"]')
    assert model(p) != before
    p.click('#drawingUndo')
    assert model(p) == before

    # Storeys, and an edge that shows its measure while it is pulled.
    step(p, 'size')
    p.click('#drawingFloorMore')
    expect(p.locator('#drawingFloorCount')).to_have_text('6층')
    assert model(p)['heightMm'] == p.evaluate('() => AtlasBays.heightOf(6)')
    p.click('#drawingUndo')
    expect(p.locator('#drawingFloorCount')).to_have_text('5층')
    at = centre(handle(p, 'wide'))
    p.mouse.move(*at)
    p.mouse.down()
    p.mouse.move(at[0]+60, at[1], steps=5)
    p.wait_for_function('text => document.querySelector("#drawingStage .measure").textContent !== text', arg=f"폭 {before['widthMm']/1000:g} m")
    told = p.text_content('#drawingStage .measure')
    p.mouse.up()
    assert told == f"폭 {model(p)['widthMm']/1000:g} m"
    p.click('#drawingUndo')
    assert model(p) == before


def grow(p):
    """What grows is there already. Trying it out changes nothing."""
    step(p, 'stretch')
    before, rest = model(p), p.inner_text('#drawingSizes')
    band = before['stretch']
    assert 0 < band['startMm'] or band['endMm'] < band['baseMm']
    words = p.locator('#drawingStage .ruler.active').text_content()
    assert '늘어나요' in words
    steps_back = p.is_enabled('#drawingUndo')

    def hold(axis, dx, dy):
        at = centre(handle(p, 'pull', f'[data-axis={axis}]'))
        p.mouse.move(*at)
        p.mouse.down()
        p.mouse.move(at[0]+dx, at[1]+dy, steps=6)
        p.wait_for_function('rest => document.querySelector("#drawingSizes").textContent !== rest', arg=rest)
        words = p.text_content(BALLOON)
        assert model(p) == before
        return words

    def let_go():
        p.mouse.up()
        expect(p.locator(BALLOON)).to_have_count(0)
        expect(p.locator('#drawingSizes')).to_have_text(rest)
        assert model(p) == before and p.is_enabled('#drawingUndo') == steps_back

    words = hold('x', 170, 0)
    wide, columns = re.fullmatch(r'폭 ([\d.]+) m · 창문 (\d+)칸', words).groups()
    wide, columns = round(float(wide)*1000), int(columns)
    assert wide > before['widthMm'] and columns > 4
    let_go()
    storeys = re.fullmatch(r'높이 ([\d.]+) m · 창문 (\d+)줄', hold('y', 0, -150))
    assert storeys and int(storeys[2]) > 4
    let_go()

    # The picture shows one direction at a time. The other one is a press away.
    p.mouse.click(*centre(p.locator('#drawingStage [data-grab=axis][data-axis=x]'), .5, .3))
    # An edge of the zone falls into the gap between two windows.
    gaps = p.evaluate("() => AtlasBays.gaps(AtlasDrawing.model, 'x')")
    side = 'start' if len([g for g in gaps if g > band['startMm']]) > 1 else 'end'
    edge = centre(handle(p, 'zone', f'[data-axis=x][data-side={side}]'))
    unit = p.evaluate('() => { const r = document.querySelector("#drawingStage .outline").getBoundingClientRect(); return r.width / AtlasDrawing.model.widthMm }')
    inner = sorted(g for g in gaps if band['startMm'] < g < band['endMm'])
    goal = inner[0] if side == 'start' else inner[-1]
    # A hand that stops a few pixels short is good enough.
    drag(p, edge, [edge[0]+(goal-band[side+'Mm'])*unit+6, edge[1]])
    assert model(p)['stretch'][side+'Mm'] == goal, [model(p)['stretch'], goal]
    p.click('#drawingUndo')
    assert model(p) == before

    # The other way to grow, and back.
    p.click('#drawingGrow [data-grow=stretch]')
    assert 'repeatDetails' not in model(p)['stretch']
    p.click('#drawingGrow [data-grow=repeat]')
    assert model(p)['stretch'] == before['stretch']
    # One switch for each direction.
    p.click('#drawingAxes [data-axis=y]')
    expect(p.locator('#drawingAxes [data-axis=y]')).to_have_attribute('aria-checked', 'false')
    assert 'crossStretch' not in model(p)
    p.click('#drawingUndo')
    p.click('#drawingUndo')
    p.click('#drawingUndo')
    assert model(p) == before
    return wide, columns


def glow(p):
    """Windows are lit with a press, several with one stroke."""
    step(p, 'light')
    panes = p.locator('#drawingStage .pane')
    p.click('#drawingGlow [data-glow=none]')
    assert not lit(p) and not model(p).get('lights')
    boxes = sorted((panes.nth(i).bounding_box() for i in range(panes.count())), key=lambda b: (round(b['y']/12), b['x']))
    at = [[b['x']+b['width']/2, b['y']+b['height']/2] for b in boxes]
    p.mouse.click(*at[0])
    assert len(lit(p)) == 1
    p.mouse.click(*at[0])
    assert not lit(p)
    drag(p, at[0], at[3], 5)
    assert len(lit(p)) == 4
    p.click('#drawingUndo')
    assert not lit(p)
    p.click('#drawingGlow [data-glow=all]')
    everything = len(lit(p))
    assert everything == panes.count()
    p.click('#drawingGlow [data-glow=some]')
    assert 0 < len(lit(p)) < everything
    # A window that was not found: draw a box around it.
    n, (x, y) = len(model(p)['details']), bare(p)
    drag(p, [x-14, y-7], [x+14, y+7], 4)
    added = model(p)['details'][n:]
    assert len(added) == 1 and added[0]['lit'], added
    # The photo shows nothing but bricks there, so it looks like glass by day.
    assert added[0]['color'] == '#5c7885', added
    p.click('#drawingUndo')
    # Else its colour comes from the picture: here half a pane that is there.
    wall = p.locator('#drawingStage .wall').bounding_box()
    at = [[wall['x']+wall['width']*u, wall['y']+wall['height']*v] for u, v in ((.08, .075), (.18, .16))]
    drag(p, *at, 4)
    added = model(p)['details'][n:]
    red, green, blue = (int(added[0]['color'][i:i+2], 16) for i in (1, 3, 5))
    assert len(added) == 1 and max(abs(red-0x31), abs(green-0x47), abs(blue-0x5a)) < 24, added
    p.click('#drawingUndo')
    assert len(model(p)['details']) == n
    p.click('#drawingGlow [data-glow=all]')
    return model(p)


def stays(p):
    """Corners that move later take along what was lit and drawn by hand."""
    def shining():
        return [(d['x']+d['w']/2, d['y']+d['h']/2) for d in model(p)['details'] if d.get('lit')]

    p.click('#drawingGlow [data-glow=none]')
    panes = p.locator('#drawingStage .pane')
    for i in (0, 5):
        p.mouse.click(*centre(panes.nth(i)))
    x, y = bare(p)
    drag(p, [x-14, y-7], [x+14, y+7], 4)
    before, was = model(p), shining()
    assert len(was) == 3
    step(p, 'photo')
    pull(p, 'corner', -5, 4, '[data-i="0"]')
    now = shining()
    assert model(p) != before and len(now) == 3, [was, now]
    assert all(min(hypot(a-c, b-d) for c, d in now) < .03 for a, b in was), [was, now]
    p.click('#drawingUndo')
    assert model(p) == before
    step(p, 'light')
    p.click('#drawingGlow [data-glow=all]')


def back(p):
    """What was begun is there again, with its picture; after a reload without it."""
    begun = model(p)
    p.keyboard.press('Escape')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    p.click('#newDrawing')
    expect(p.locator('#drawingSteps [aria-current=step]')).to_have_attribute('data-step', 'light')
    assert model(p) == begun and p.is_enabled('#drawingUndo') and p.is_visible('#drawingLook')
    # Before the first step there is the choice of a picture. The work waits there.
    step(p, 'photo')
    p.click('#drawingBack')
    expect(p.locator('#drawingStart')).to_be_visible()
    p.click('#drawingResume')
    assert model(p) == begun
    p.reload()
    p.click('#newDrawing')
    p.click('#drawingResume')
    assert model(p) == begun and p.is_hidden('#drawingLook')
    return begun


def stands(p, begun, wide, columns):
    """In the scene its handles do what was tried, and at night the windows shine."""
    p.click('#drawingPlace')
    expect(p.locator('#draw .unit')).to_have_count(1)
    if not p.is_visible('#editDrawing'):
        p.click('#toggleProperties')
    small = p.evaluate(WINDOWS, [begun, {}])
    assert p.evaluate(DRAWN, small['colours']) >= small['count'] == 16
    if not p.is_visible('#inspector [data-dimension=widthMm]'):
        p.click('#inspector .exactSize:has([data-dimension=widthMm]) > summary')
    number = p.locator('#inspector [data-dimension=widthMm]')
    number.fill(str(wide/1000))
    number.blur()
    large = p.evaluate(WINDOWS, [begun, {'widthMm': wide}])
    assert large['columns'] == columns and large['count'] == 4*columns
    assert p.evaluate(DRAWN, large['colours'])-p.evaluate('([o, w]) => AtlasExtrude.patches({...o, widthMm: w}).length', [begun, wide]) <= 0
    assert p.evaluate(DRAWN, large['colours']) >= large['count']
    bright = """colours => {
        const glass = [...document.querySelectorAll('#draw .unit path')].find(e => colours.some(c => (e.getAttribute('fill') || '').includes('var(--lit') && e.getAttribute('fill').includes(c)))
        return getComputedStyle(glass).fill.match(/\\d+/g).slice(0, 3).reduce((n, v) => n + +v, 0)
    }"""
    day = p.evaluate(bright, large['colours'])
    p.click('#environment')
    p.click('[data-sky=night]')
    p.click('#closeLight')
    p.wait_for_function(f'([colours, day]) => ({bright})(colours) > day + 150', arg=[large['colours'], day])
    saved = json.loads(scene(p))
    assert saved['objects'][0]['options']['widthMm'] == wide
    assert all(d.get('lit') for d in saved['drawings'][saved['objects'][0]['code']]['details'] if d.get('lit') is not None)


def keys(p):
    """The same without a mouse. Everything has a name and keeps the focus."""
    p.focus('#newDrawing')
    p.keyboard.press('Enter')
    p.focus('#drawingSample')
    p.keyboard.press('Enter')
    ready(p)

    def focused():
        return p.evaluate('() => document.activeElement.dataset.key || document.activeElement.id')

    def nameless():
        return p.evaluate("""() => [...document.querySelectorAll('#drawingDialog :is(button,input,select,textarea,summary,[tabindex="0"])')]
            .filter(e => e.checkVisibility() && !(e.getAttribute('aria-label') || e.labels?.length || e.textContent.trim() || e.title)).map(e => e.outerHTML.slice(0, 120))""")

    first = handle(p, 'corner', '[data-i="0"]')
    first.focus()
    was, name = corners(p)[0], focused()
    p.keyboard.press('ArrowRight')
    p.keyboard.press('Shift+ArrowDown')
    now = corners(p)[0]
    assert now[0] > was[0] and now[1] > was[1] and focused() == name
    p.keyboard.press('Control+z')
    p.keyboard.press('Control+z')
    assert hypot(*(a-b for a, b in zip(corners(p)[0], was))) < .5
    assert not nameless(), nameless()

    p.focus('#drawingSteps [data-step=size]')
    p.keyboard.press('Enter')
    before = model(p)
    handle(p, 'wide').focus()
    p.keyboard.press('ArrowRight')
    assert model(p)['widthMm'] == before['widthMm']+100 and focused().startswith('wide')
    p.keyboard.press('Control+z')
    assert not nameless(), nameless()

    p.focus('#drawingNext')
    p.keyboard.press('Enter')
    rest = p.inner_text('#drawingSizes')
    handle(p, 'pull', '[data-axis=x]').focus()
    for _ in range(4):
        p.keyboard.press('ArrowRight')
    assert p.inner_text('#drawingSizes') != rest and model(p) == before
    expect(p.locator('#drawingSizes')).to_have_text(rest)
    side = 'end' if before['stretch']['endMm'] < before['stretch']['baseMm'] else 'start'
    handle(p, 'zone', f'[data-axis=x][data-side={side}]').focus()
    p.keyboard.press('ArrowLeft' if side == 'end' else 'ArrowRight')
    moved = model(p)['stretch'][side+'Mm']-before['stretch'][side+'Mm']
    assert abs(moved) == 100 and focused().startswith('zone')
    p.keyboard.press('Control+z')
    assert model(p) == before and not nameless(), nameless()

    p.focus('#drawingNext')
    p.keyboard.press('Enter')
    window = p.locator('#drawingStage .pane[tabindex="0"]')
    expect(window).to_have_count(1)
    window.focus()
    was, name = lit(p), focused()
    p.keyboard.press('Space')
    assert lit(p) != was and focused() == name
    p.keyboard.press('ArrowRight')
    assert focused().startswith('pane') and focused() != name
    # A lamp opens its bubble with the focus in it. Esc closes one thing at a time.
    p.focus('#drawingLampAdd')
    p.keyboard.press('Enter')
    expect(p.locator('#drawingBubble')).to_be_visible()
    assert p.evaluate('() => document.querySelector("#drawingBubble").contains(document.activeElement)')
    assert not nameless(), nameless()
    p.keyboard.press('Escape')
    expect(p.locator('#drawingBubble')).to_be_hidden()
    expect(p.locator('#drawingDialog')).to_be_visible()
    p.locator(LAMPS).focus()
    spot = model(p)['lights'][0]
    p.keyboard.press('ArrowLeft')
    assert model(p)['lights'][0][0] < spot[0]
    p.keyboard.press('Delete')
    assert not model(p).get('lights')
    p.keyboard.press('Escape')
    expect(p.locator('#drawingDialog')).to_be_hidden()


def roof(p):
    """The slopes of a pitched roof have the colour that the front shows, until somebody says otherwise."""
    p.click('#newDrawing')
    p.evaluate(GIVE, ['paste', p.evaluate(GABLE), 'image/png'])
    ready(p)
    slopes = lambda: p.evaluate("() => AtlasDrawing.model.faces")
    assert slopes() == {'top': {'color': '#b5483a', 'details': []}}, slopes()
    # In the view beside the picture not only the gable is red.
    expect(p.locator('#drawingTurn > svg path[fill="#b5483a"]')).not_to_have_count(1)
    # It is no photo of the roof: none is counted, and a new corner reads it again.
    details(p, 'Faces')
    expect(p.locator('#drawingFaceCount')).to_have_text('')
    pull(p, 'corner', 8, 6, '[data-i="0"]')
    assert slopes()['top']['details'] == []
    # Taken away by hand it stays away.
    p.click('[data-clear-face="top"]')
    assert slopes() is None
    pull(p, 'corner', -8, -6, '[data-i="0"]')
    assert slopes() is None
    for _ in range(2):
        p.click('#drawingUndo')
    assert slopes()['top']['color'] == '#b5483a'
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    assert any(d.get('faces') == {'top': {'color': '#b5483a', 'details': []}} for d in json.loads(scene(p))['drawings'].values())


def floor(p):
    """A picture from above becomes plots. A new colour shows where it was given."""
    p.click('#newDrawing')
    p.evaluate(GIVE, ['paste', p.evaluate(GARDEN), 'image/png'])
    ready(p)
    p.click('#drawingKinds [data-kind=space]')
    # The plan fills its picture.
    assert all(hypot(x-u*SIZE[0], y-v*SIZE[1]) < 2 for (x, y), (u, v) in zip(corners(p), [(0, 0), (1, 0), (1, 1), (0, 1)]))
    step(p, 'plan')
    plots = p.locator('#drawingStage [data-space-patch]')
    expect(plots).to_have_count(4)
    sand, pond = p.evaluate(SHOWN, [0, .1, .5]), p.evaluate(SHOWN, [2, .5, .5])
    assert sand[0] > sand[2] and pond[2] > pond[0]
    p.mouse.click(*centre(plots.nth(0), .1))
    p.click('#drawingTones [data-tone="#8f969c"]')
    # The path has its new colour from end to end, the pond still lies on it.
    for x in (.1, .9):
        assert p.evaluate(SHOWN, [0, x, .5]) == [143, 150, 156]
    assert p.evaluate(SHOWN, [2, .5, .5]) == pond
    p.keyboard.press('Escape')
    step(p, 'photo')
    pull(p, 'corner', 30, 20, '[data-i="0"]')
    assert [d['color'] for d in model(p)['faces']['top']['details']][0] == '#8f969c'
    p.click('#drawingUndo')
    step(p, 'plan')
    # Without the pond the paths go on.
    p.mouse.click(*centre(plots.nth(2)))
    p.click('#drawingRemove')
    expect(plots).to_have_count(3)
    expect(p.locator('#drawingStage .plot.chosen')).to_have_count(0)
    assert p.evaluate(SHOWN, [1, .5, .35]) != pond
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    assert json.loads(scene(p))['drawings']


def large(p):
    """On a phone the picture is large, and a finger hits every button."""
    room = p.evaluate("""() => {
        const dialog = document.querySelector('#drawingDialog'), side = document.querySelector('.studioSide')
        const small = [...dialog.querySelectorAll('button,summary,select')].filter(e => e.checkVisibility() && !e.disabled && !e.closest('[inert]')).filter(e => {
            // The place that takes a tap may reach out over what is painted.
            const after = getComputedStyle(e, '::after'), more = after.position === 'absolute' && after.content !== 'none' ? -2 * parseFloat(after.top) : 0
            return e.offsetWidth + more < 44 || e.offsetHeight + more < 44
        }).map(e => (e.id || e.getAttribute('aria-label') || e.textContent.trim()) + ' ' + e.offsetWidth + 'x' + e.offsetHeight)
        const wide = [dialog, side, dialog.querySelector('.dialogHead'), dialog.querySelector('.studioFoot')].map(e => e.scrollWidth - e.clientWidth)
        return {stage: document.querySelector('#drawingStage').offsetHeight / innerHeight, wide: Math.max(...wide), small}
    }""")
    assert room['wide'] <= 0 and not room['small'], room
    return room['stage']


def mends(p, data):
    """What a first-year does by mistake costs nothing, and one building is one card."""
    if not p.is_visible('#newDrawing'):
        p.click('#blank')
    p.click('#newDrawing')
    if p.is_hidden('#drawingStart'):
        step(p, 'photo')
        p.click('#drawingBack')
    p.evaluate(GIVE, ['paste', data, 'image/png'])
    ready(p)
    sizes = p.locator('#drawingSizes')

    # A photo of a side is laid flat like the front: the door stands on the ground
    # and neither sky nor pavement comes along.
    pictures = p.locator('#drawingFaces .faceSlot .swatch').evaluate_all('list => list.map(n => n.innerHTML)')
    assert len(pictures) == len(set(pictures)) == 4, 'every side has a picture of its own'
    p.locator('[data-face-file=right]').set_input_files({'name': 'side.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(data)})
    p.wait_for_function('() => AtlasDrawing.model.faces?.right')
    side = model(p)['faces']['right']
    red, green, blue = (int(side['color'][i:i+2], 16) for i in (1, 3, 5))
    assert max(abs(red-0xb8), abs(green-0x65), abs(blue-0x4a)) < 20 and 12 < len(side['details']) <= 24, side
    assert any(d['y']+d['h'] > .985 and d['h'] > .1 and d['w'] < .3 and d['x'] > .6 for d in side['details']), side
    assert not any(d['w'] > .9 and d['y']+d['h'] > .97 for d in side['details']), side

    # A number that was entered is a step like any other, also while the cursor is still in the field.
    step(p, 'size')
    p.locator('#drawingExact').evaluate('n => n.open = true')
    before, told = model(p), sizes.inner_text()
    for key in ('Enter', 'Tab'):
        p.fill('#drawingWidth', '14')
        p.press('#drawingWidth', key)
        assert model(p)['widthMm'] == 14000
        p.keyboard.press('ControlOrMeta+z')
        expect(p.locator('#drawingWidth')).to_have_value(f"{before['widthMm']/1000:g}")
        assert model(p) == before and sizes.inner_text() == told
    # Half typed it belongs to the field. Esc takes it back and nothing else.
    p.fill('#drawingWidth', '99')
    p.keyboard.press('Escape')
    expect(p.locator('#drawingWidth')).to_have_value(f"{before['widthMm']/1000:g}")
    assert model(p) == before
    # A slip of nought leaves no room for a zone that grows. The right number brings it back.
    if before.get('stretch'):
        for slip in ('0', '-1'):
            for size in (slip, '14'):
                p.fill('#drawingWidth', size)
                p.press('#drawingWidth', 'Enter')
            assert model(p)['widthMm'] == 14000 and model(p).get('stretch'), slip
            p.keyboard.press('ControlOrMeta+z')
            p.keyboard.press('ControlOrMeta+z')
        assert model(p) == before
    else:
        raise AssertionError('the picture has a zone that grows')

    # The wrong kind and back again.
    p.fill('#drawingWidth', '15')
    p.press('#drawingWidth', 'Enter')
    p.fill('#drawingDepth', '8.4')
    p.press('#drawingDepth', 'Enter')
    p.click('#drawingFloorMore')
    before = model(p)
    step(p, 'photo')
    for kind in ('facility', 'space'):
        p.click(f'#drawingKinds [data-kind={kind}]')
        assert model(p) != before
        p.click('#drawingKinds [data-kind=building]')
        assert model(p) == before, [kind, before, model(p)]

    # Lamps hang on the wall, and Esc only puts away what is on top, every time.
    step(p, 'light')
    for _ in range(5):
        p.click('#drawingLampAdd')
        expect(p.locator('#drawingBubble')).to_be_visible()
        p.keyboard.press('Escape')
        expect(p.locator('#drawingBubble')).to_be_hidden()
        expect(p.locator('#drawingDialog')).to_be_visible()
    hit = p.evaluate("""() => {
        const o = AtlasDrawing.model, taken = AtlasBays.openings(o).map(q => o.details[q.frame ?? q.index])
        return o.lights.map(at => AtlasExtrude.spot(o, at)).filter(([x, y]) => AtlasExtrude.patches(o).some(q => taken.includes(o.details[q.index]) &&
            x > q.lo[0]*o.widthMm && x < q.hi[0]*o.widthMm && y > q.lo[1]*o.heightMm && y < q.hi[1]*o.heightMm))
    }""")
    assert len(model(p)['lights']) == 5 and not hit, hit
    for _ in range(5):
        p.click('#drawingExport')
        p.keyboard.press('Escape')
        expect(p.locator('#drawingExports')).to_be_hidden()
        expect(p.locator('#drawingDialog')).to_be_visible()
    # Away in the middle of the try that springs back.
    step(p, 'stretch')
    at = centre(p.locator('#drawingStage [aria-label="옆으로 끌어 넓혀 보기"]'))
    drag(p, at, [at[0]+60, at[1]], 4)
    p.keyboard.press('Escape')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    p.click('#newDrawing')

    # Editing the building that stands there changes its card. A file that was
    # saved on purpose stays.
    cards = p.locator('#tiles [data-code]', has_text='우리 가게')
    p.fill('#drawingName', '우리 가게')
    p.press('#drawingName', 'Enter')
    p.click('#drawingPlace')
    expect(cards).to_have_count(1)

    def again(save=False):
        if not p.is_visible('#editDrawing'):
            p.click('#toggleProperties')
        p.click('#editDrawing')
        step(p, 'size')
        if save:
            p.click('#drawingExport')
            with p.expect_download():
                p.click('#drawingFacility')
        p.click('#drawingFloorMore')
        p.click('#drawingPlace')
        expect(p.locator('#drawingDialog')).to_be_hidden()
        p.wait_for_timeout(400)

    for _ in range(3):
        again()
        expect(cards).to_have_count(1)
    again(True)
    expect(cards).to_have_count(2)
    again()
    expect(cards).to_have_count(2)


def waits(p):
    """Closing 내 건물 고치기 loses nothing either: the changes wait for that building, and a sentence says so."""
    hint, line = p.locator('#hint'), p.locator('#drawingError')
    waiting, resumed = '고친 내용은 아직 적용하지 않았어요. ‘내 건물 고치기’를 누르면 이어서 할 수 있어요.', '아직 적용하지 않은 모습이에요. ‘바꾼 모습 적용’ 버튼을 누르면 장면에 적용돼요.'

    def reopen():
        if not p.is_visible('#editDrawing'):
            p.click('#toggleProperties')
        p.click('#editDrawing')
        expect(p.locator('#drawingDialog')).to_be_visible()

    def close(how):
        p.keyboard.press('Escape') if how == 'Escape' else p.click('#drawingDialog [data-close]')
        expect(p.locator('#drawingDialog')).to_be_hidden()

    # One building in a new drawing.
    p.click('#blank')
    p.locator('#tiles [data-code]', has_text='우리 가게').first.click()
    p.mouse.click(760, 480)
    p.click('#finishPick')
    p.mouse.click(*centre(p.locator('#draw .unit').first))
    # Looking is not a change.
    stood = json.loads(scene(p))['objects']
    assert len(stood) == 1
    reopen()
    close('Escape')
    assert hint.inner_text() != waiting
    reopen()
    before = model(p)
    expect(line).to_be_hidden()
    for how in ('Escape', 'button', 'reload'):
        step(p, 'size')
        p.click('#drawingFloorMore')
        step(p, 'light')
        p.click('#drawingLampAdd')
        p.keyboard.press('Escape')
        changed = model(p)
        close(how)
        expect(hint).to_have_text(waiting)
        expect(p.locator('#drawingWaits')).to_have_text('아직 적용하지 않은 변경이 있어요.')
        if how == 'reload':
            p.wait_for_function("()=>document.querySelector('#saveStatus').textContent.includes('저장됨')")
            p.reload()
            p.wait_for_selector('#draw .unit')
            p.mouse.click(*centre(p.locator('#draw .unit').first))
        reopen()
        found = model(p)
        assert found == changed, [how, {k: (changed.get(k), found.get(k)) for k in {*changed, *found} if changed.get(k) != found.get(k)}]
        expect(line).to_have_text(resumed)
        assert p.is_enabled('#drawingUndo')
    # One step back is what stands in the scene, and nothing waits any more.
    p.click('#drawingUndo')
    assert model(p) == before and p.is_disabled('#drawingUndo')
    expect(line).to_be_hidden()
    close('Escape')
    expect(p.locator('#drawingWaits')).to_have_count(0)
    assert hint.inner_text() != waiting and json.loads(scene(p))['objects'] == stood
    reopen()
    assert model(p) == before and p.is_disabled('#drawingUndo')

    # A size goes to the nearest one, the line says so and is gone with the next step.
    step(p, 'size')
    details(p, 'Exact')
    for name, words in (('Width', '폭은'), ('Height', '높이는'), ('Depth', '깊이는')):
        was = p.input_value('#drawing'+name)
        field(p, name, 500)
        expect(p.locator('#drawing'+name)).to_have_value('120')
        expect(line).to_have_text(words+' 120 m까지예요.')
        field(p, name, '')
        expect(p.locator('#drawing'+name)).to_have_value('120')
        step(p, 'stretch')
        expect(line).to_be_hidden()
        step(p, 'size')
        field(p, name, -3)
        assert 0 < float(p.input_value('#drawing'+name)) <= float(was) and re.fullmatch(words+r' [\d.]+ m부터예요\.', line.inner_text()), line.inner_text()
        p.click('#drawingUndo')
        p.click('#drawingUndo')
        expect(p.locator('#drawing'+name)).to_have_value(was)
    step(p, 'stretch')
    p.locator('#drawingDialog details:has(#drawingLead)').evaluate('n => n.open = true')
    if p.is_visible('#drawingLead'):
        field(p, 'Lead', 500)
        now = float(p.input_value('#drawingLead'))
        assert now < before['widthMm']/1000
        expect(line).to_have_text(f'왼쪽 그대로는 {now:g} m까지예요.')
        p.click('#drawingUndo')
    p.click('#drawingFloorMore') if p.is_visible('#drawingFloorMore') else (step(p, 'size'), p.click('#drawingFloorMore'))
    p.click('#drawingPlace')
    expect(p.locator('#drawingDialog')).to_be_hidden()
    assert hint.inner_text() != waiting and not p.locator('#drawingWaits').count()
    # After it was applied there is nothing left to take up.
    reopen()
    expect(line).to_be_hidden()
    assert p.is_disabled('#drawingUndo') and model(p)['heightMm'] > before['heightMm']
    close('Escape')


def touch(browser, source):
    p = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, reduced_motion='reduce')
    p.set_default_timeout(10000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    try:
        p.goto(source, timeout=40000)
        data = photo(p)
        p.tap('#newDrawing')
        p.evaluate(GIVE, ['paste', data, 'image/png'])
        ready(p)
        for name in ('photo', 'size', 'stretch', 'light'):
            p.tap(f'#drawingSteps [data-step={name}]')
            assert large(p) >= .45, name
        # A tap on a window switches it, a tap on the wall hangs a lamp and the
        # bubble that opens there does not take the same tap for one of its own.
        p.tap('#drawingGlow [data-glow=none]')
        p.touchscreen.tap(*centre(p.locator('#drawingStage .pane').first))
        assert len(lit(p)) == 1
        p.tap('#drawingLampAdd')
        expect(p.locator('#drawingBubble')).to_be_visible()
        large(p)
        p.tap('#drawingSteps [data-step=photo]')
        p.tap('#drawingBack')
        for size in ({'width': 390, 'height': 844}, {'width': 844, 'height': 390}):
            p.set_viewport_size(size)
            p.locator('[data-example=space]').tap()
            ready(p)
            p.tap('#drawingSteps [data-step=plan]')
            large(p)
            plots = p.locator('#drawingStage [data-space-patch]')
            for n, x in ((0, .08), (1, .5), (3, .5)):
                p.touchscreen.tap(*centre(p.locator(f'#drawingStage [data-space-patch="{n}"]'), x, .12 if n == 1 else .5))
                expect(p.locator('#drawingBubble')).to_be_visible()
                expect(plots).to_have_count(4)
                # Away with the bubble before the next plot.
                p.tap('#drawingAsk')
                expect(p.locator('#drawingBubble')).to_be_hidden()
            p.touchscreen.tap(*centre(plots.nth(3)))
            p.tap('#drawingRemove')
            expect(plots).to_have_count(3)
            # Without a photo the first step is the choice of one.
            p.tap('#drawingSteps [data-step=photo]')
            expect(p.locator('#drawingStart')).to_be_visible()
        assert not errors, errors
        print('PASS', source, '· phone: large picture, 44 px targets, a tap on a window, a lamp and a plot')
    finally:
        p.close()


def check(browser, source):
    p = browser.new_page(viewport={'width': 1366, 'height': 850}, accept_downloads=True)
    p.set_default_timeout(10000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    if source.startswith('file:'):
        p.on('request', lambda r: errors.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    try:
        p.goto(source, timeout=40000)
        p.click('#blank')
        data = arrive(p)
        steps(p, data)
        tried = grow(p)
        glow(p)
        stays(p)
        stands(p, back(p), *tried)
        keys(p)
        roof(p)
        floor(p)
        p.reload()
        mends(p, data)
        waits(p)
        assert not errors, errors
        print('PASS', source, '· photo to scene in two presses, corners, storeys, a try that springs back, windows, corners that move later, waiting work, keyboard, a pitched roof, a floor, mistakes that cost nothing, one card for one building, changes that wait after closing, sizes out of range')
    finally:
        p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                url = entry if entry.startswith('http') else (ROOT / entry).as_uri()
                check(chrome, url)
                touch(chrome, url)
        finally:
            chrome.close()
