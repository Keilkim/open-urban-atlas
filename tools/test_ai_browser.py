"""Run `python3 -B tools/test_ai_browser.py` against dist/ with a simulated daily
trial and direct provider. No real AI service or key is used."""
import base64
from functools import partial
import json
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from studio import centre, details, field, handle, model, picture, ready, step
from test_faces import sample
from test_web import DIST, StaticFiles, WebServer

KEY = 'test-only-key-0001'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,x-goog-api-key',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'}


def provider(posted, status=200):
    def handle(route):
        request = route.request
        if request.method == 'OPTIONS':
            route.fulfill(status=204, headers=CORS)
            return
        posted.append(request)
        if status != 200:
            route.fulfill(status=status, headers=CORS, json={'error': {'message': 'denied ' + KEY}})
            return
        drawing = json.loads(request.post_data)
        prompt = drawing['input'][0]['content'][0]['text'] if 'input' in drawing else drawing['contents'][0]['parts'][0]['text']
        assert 'JSON' in prompt
        sample_drawing = {'nameKo': '공사장 출입문', 'widthMm': 6000, 'heightMm': 3000, 'depthMm': 400,
                          'profile': [[0, 0], [1, 0], [1, 1], [0.9, 1], [0.9, 0.2], [0.1, 0.2], [0.1, 1], [0, 1]],
                          'color': '#bed4da', 'details': [{'x': 0.2, 'y': 0.05, 'w': 0.6, 'h': 0.08, 'color': '#326c71'}],
                          'faces': {'right': {'color': '#8baab4', 'details': []}, 'left': None, 'back': None, 'top': None},
                          'lights': [[0.05, 0.1], [0.95, 0.1]], 'extend': 'right',
                          'stretch': {'axis': 'x', 'baseMm': 6000, 'startMm': 600, 'endMm': 5400}}
        text = json.dumps(sample_drawing)
        if 'generativelanguage' in request.url:
            reply = {'candidates': [{'content': {'parts': [{'text': text}]}}]}
        else:
            reply = {'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': text}]}]}
        route.fulfill(status=200, headers=CORS, json=reply)
    return handle


def stored(p):
    return p.evaluate("""()=>({session:Object.fromEntries(Object.entries(sessionStorage).filter(([k])=>k.startsWith('atlas.ai.'))),
        local:Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('atlas.ai.')))})""")


def open_ai(p):
    """The key form. It comes after the picture, when somebody asks for the AI."""
    p.click('#newDrawing')
    picture(p, sample(p, '#771122'))
    p.click('#drawingAiOpen')
    expect(p.locator('#drawingAi')).to_be_visible()


def side(p, name, color):
    """A photo of another side, through the small slot with its name."""
    details(p, 'Faces')
    with p.expect_file_chooser() as picker:
        p.click(f'[data-face="{name}"]')
    assert picker.value.element.get_attribute('data-face-file') == name
    picker.value.set_files(sample(p, color))
    expect(p.locator(f'[data-clear-face="{name}"]')).to_be_visible()


def middle(p):
    """The colour in the middle of the front on the stage."""
    return p.evaluate("""() => {
        const canvas = document.querySelector('#drawingStage canvas'), edge = document.querySelector('#drawingStage .outline')
        const from = canvas.getBoundingClientRect(), box = edge.getBoundingClientRect(), k = canvas.width / from.width
        const [r, g, b] = canvas.getContext('2d').getImageData(Math.round((box.x + box.width * .5 - from.x) * k), Math.round((box.y + box.height * .5 - from.y) * k), 1, 1).data
        return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
    }""")


def measures(p):
    return p.locator('#drawingSizes').inner_text()


def trial_body(request, origin):
    assert request.method == 'POST' and request.headers['x-atlas-request'] == 'trial'
    assert request.header_value('origin') == origin
    assert 'authorization' not in request.headers and 'x-goog-api-key' not in request.headers
    assert 'private-photo' not in request.post_data and KEY not in request.post_data
    return request.post_data_json


def trace_photo(p):
    """Making it on this device needs no key and no turn."""
    expect(p.locator('#drawingOffline')).to_be_enabled()
    p.click('#drawingOffline')
    expect(p.locator('#drawingDialog')).to_have_attribute('data-step', 'size')
    made = model(p)
    assert made.get('faces', {}).get('top', made)['color'] == '#771122', made
    expect(p.locator('#drawingTurn > svg [fill="#771122"]').first).to_be_attached()
    expect(p.locator('#drawingPlace')).to_be_enabled()


def review_building(p):
    # The drawing of the AI and the photo it was made from, one press apart.
    look = p.locator('#drawingLook')
    expect(look).to_have_text('사진으로 보기')
    assert middle(p) == '#bed4da'
    look.click()
    expect(look).to_have_text('그림으로 보기')
    assert middle(p) == '#771122'
    look.click()
    assert middle(p) == '#bed4da'
    details(p, 'Exact')
    # Every size stands once, as the number that can be typed.
    for name, metres in [('Width', '16'), ('Height', '3'), ('Depth', '4')]:
        expect(p.locator('#drawing' + name)).to_have_value(metres)

    # Pull the side: what grows is seen *before* letting go, both 0.5 m ends stay
    # as they are. Then everything springs back, a try changes nothing.
    step(p, 'stretch')
    expect(p.locator('#drawingUndo')).to_be_enabled()
    made = model(p)
    x, y = centre(handle(p, 'pull', '[data-axis=x]'))
    ends = lambda: p.evaluate("""() => AtlasExtrude.bands(AtlasDrawing.model).map(b => [b.startMm, b.baseMm - b.endMm])""")
    # The ends across are those of the answer. It says nothing about growing up,
    # so the middle of the wall gives way there, as for a picture.
    assert ends() == [[500, 500], [800, 800]]
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x - 150, y, steps=6)
    expect(p.locator('#drawingStage .balloon')).to_contain_text('폭')
    assert measures(p) != '폭 16 · 높이 3 · 깊이 4 m' and model(p) == made
    p.mouse.up()
    expect(p.locator('#drawingSizes')).to_have_text('폭 16 · 높이 3 · 깊이 4 m')
    assert model(p) == made

    # The size itself changes on its edge, live and as one step.
    step(p, 'size')
    x, y = centre(handle(p, 'wide'))
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x - 60, y, steps=5)
    assert measures(p) != '폭 16 · 높이 3 · 깊이 4 m'
    p.mouse.up()
    narrow = model(p)
    assert narrow['widthMm'] < 16000 and narrow['heightMm'] == 3000
    p.click('#drawingUndo')
    assert model(p) == made
    # What the AI said about the size is a guess. A correction makes all of it
    # smaller, the ends as well.
    field(p, 'Width', 8)
    assert model(p) == {**made, 'widthMm': 8000,
                        'stretch': {**made['stretch'], 'baseMm': 8000, 'startMm': 300, 'endMm': 7800}}, model(p)
    p.click('#drawingUndo')
    # The same edge with the keyboard, 10 cm at a time.
    p.locator('#drawingStage g[data-grab=wide]').focus()
    p.keyboard.press('ArrowRight')
    expect(p.locator('#drawingStage g[data-grab=wide]')).to_be_focused()
    expect(p.locator('#drawingWidth')).to_have_value('16.1')
    p.click('#drawingUndo')
    expect(p.locator('#drawingWidth')).to_have_value('16')
    assert model(p) == made


def stretched(p):
    """In the scene the building grows between its two ends. The lamps keep their
    place on the wall when the drawing is opened again."""
    p.locator('#draw .unit').click()
    if not p.is_visible('#editDrawing'):
        p.click('#toggleProperties')
    p.click('#inspector .exactSize:has([data-dimension="widthMm"]) > summary')
    width = p.locator('#inspector [data-dimension="widthMm"]')
    width.fill('10')
    width.blur()
    p.click('#editDrawing')
    expect(p.locator('#drawingWidth')).to_have_value('10')
    step(p, 'light')
    lamp = p.locator('#drawingStage g[data-grab=lamp]')

    def hangs(*places):
        wall = p.locator('#drawingStage .wall').bounding_box()
        for i, (x, y) in enumerate(places):
            u, v = centre(lamp.nth(i).locator('.bulb'))
            at = (u - wall['x']) / wall['width'] * 10, (v - wall['y']) / wall['height'] * 3
            assert abs(at[0] - x) < .03 and abs(at[1] - y) < .03, (at, (x, y))

    # 0.8 m on the original front maps to 0.5 + 0.3 * 9/15 = 0.68 m.
    hangs((.68, .6), (5, .9))
    before = model(p)
    lamp.nth(1).focus()
    p.keyboard.press('ArrowLeft')
    p.keyboard.press('Shift+ArrowDown')
    hangs((.68, .6), (4.9, 1.9))
    p.click('#drawingUndo')
    p.click('#drawingUndo')
    assert model(p) == before
    hangs((.68, .6), (5, .9))
    p.keyboard.press('Escape')


def trial(browser, origin):
    p = browser.new_page(viewport=dict(width=1440, height=900), accept_downloads=True)
    p.set_default_timeout(9000)
    errors, calls = [], []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.route('https://**', lambda route: route.abort())
    endpoint = origin + '/api/trial'
    fixture = {'format': 'open-urban-atlas.facility', 'schemaVersion': 1,
               'drawing': {'nameKo': '상가', 'widthMm': 16000, 'heightMm': 3000, 'depthMm': 4000,
                           'profile': [[0, 0], [1, 0], [1, 1], [0, 1]], 'details': [], 'color': '#bed4da',
                           'stretch': {'axis': 'x', 'baseMm': 16000, 'startMm': 500, 'endMm': 15500},
                           'lights': [[0.05, 0.2], [0.5, 0.3]],
                           'faces': {'right': {'color': '#8baab4', 'details': []}}}}

    def handle(route):
        body = trial_body(route.request, origin)
        if body == {'action': 'status'}:
            route.fulfill(json={'state': 'used' if 'analyze' in calls else 'available'})
        else:
            assert set(body) == {'action', 'subject', 'photos'}
            assert body['action'] == 'analyze' and body['subject'] == 'building'
            assert [photo['face'] for photo in body['photos']] == ['front', 'right']
            for photo in body['photos']:
                assert set(photo) == {'face', 'data'}
                assert base64.b64decode(photo['data'], validate=True).startswith(b'\xff\xd8\xff')
            route.fulfill(json=fixture)
        calls.append(body['action'])

    try:
        p.route(endpoint, handle)
        p.goto(origin + '/')
        p.click('#blank')
        p.click('#newDrawing')
        # Without a picture there is nothing to make, by whatever way.
        expect(p.locator('#drawingAiOpen')).to_be_hidden()
        expect(p.locator('#drawingPlace')).to_be_disabled()
        picture(p, sample(p, '#771122'))
        p.click('[data-kind="building"]')
        side(p, 'right', '#556677')
        assert not calls
        p.click('#drawingAiOpen')
        expect(p.locator('#drawingTrial')).to_have_attribute('aria-pressed', 'true')
        expect(p.locator('#drawingTrialNote')).to_contain_text('OpenAI')
        expect(p.locator('#drawingAiToken')).to_be_hidden()
        analyze = p.locator('#drawingAnalyze')
        expect(analyze).to_be_enabled()
        p.click('#drawingOwn')
        expect(analyze).to_be_disabled()
        p.fill('#drawingAiToken', KEY)
        expect(analyze).to_be_enabled()
        p.click('#drawingTrial')
        expect(p.locator('#drawingAiToken')).to_be_hidden()
        assert calls == ['status']  # Choosing local files alone must never post photos.
        analyze.click()
        expect(p.locator('#drawingName')).to_have_value('상가')
        review_building(p)
        p.fill('#drawingName', '새 상가')
        p.locator('#drawingName').blur()
        # Closing the tab's dialog or reloading cannot cost another turn. The
        # picture is gone with the page, it was never stored.
        p.keyboard.press('Escape')
        draft = p.evaluate("sessionStorage.getItem('atlas.drawing.draft')")
        assert json.loads(draft)['drawing']['nameKo'] == '새 상가'
        assert all(value not in draft for value in ('private-photo', 'base64', KEY))
        p.reload()
        p.click('#blank')
        p.click('#newDrawing')
        expect(p.locator('#drawingResume')).to_contain_text('새 상가')
        p.click('#drawingResume')
        expect(p.locator('#drawingLook')).to_be_hidden()
        expect(p.locator('#drawingWidth')).to_have_value('16')
        assert calls == ['status', 'analyze']
        p.click('#drawingPlace')
        assert p.evaluate("sessionStorage.getItem('atlas.drawing.draft')") is None
        p.click('#pointer')
        p.click('#save')
        with p.expect_download() as dl:
            p.click('#jsonOut')
        saved = dl.value.path().read_bytes()
        assert b'private-photo' not in saved and b'base64' not in saved and KEY.encode() not in saved
        scene = json.loads(saved)
        item, = scene['objects']
        # All of the answer as it came. Only how it grows is added to it.
        grows = {'stretch': {**fixture['drawing']['stretch'], 'bays': 1},
                 'crossStretch': {'axis': 'y', 'baseMm': 3000, 'startMm': 800, 'endMm': 2200, 'bays': 1}}
        assert scene['drawings'][item['code']] == {**fixture['drawing'], **grows, 'nameKo': '새 상가', 'kind': 'building'}
        assert item['options']['drawingKind'] == 'building'
        stretched(p)
        p.click('[data-shelf="building"]')
        expect(p.locator('#tiles [data-code="drawing.1"] small')).to_have_text('내 건물')
        assert not stored(p)['session']

        # A front photo still allows local tracing after the trial has been used.
        open_ai(p)
        expect(p.locator('#drawingTrialNote')).to_contain_text('무료 한 번을 썼어요')
        expect(analyze).to_be_disabled()
        trace_photo(p)
        assert calls == ['status', 'analyze', 'status'] and not errors, (calls, errors)
        print('PASS · trial, photo comparison, live stretch, exact sizes, light movement, undo, saved building and limit')
    finally:
        p.close()


def mobile_trial(browser, origin, status, reason):
    """The photo is still usable if the last trial slot disappears or analysis fails."""
    p = browser.new_page(viewport=dict(width=390, height=844), is_mobile=True, has_touch=True,
                         reduced_motion='reduce')
    p.set_default_timeout(9000)
    errors, posts = [], []
    endpoint = origin + '/api/trial'
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('request', lambda r: posts.append(r.url) if r.method == 'POST' else None)
    p.route('https://**', lambda route: route.abort())

    def respond(route):
        body = trial_body(route.request, origin)
        if body == {'action': 'status'}:
            route.fulfill(json={'state': 'available'})
            return
        assert body['action'] == 'analyze' and body['subject'] == 'space'
        photo, = body['photos']
        assert photo['face'] == 'front' and base64.b64decode(photo['data']).startswith(b'\xff\xd8\xff')
        route.fulfill(status=status, json={'state': reason})

    try:
        p.route(endpoint, respond)
        p.goto(origin + '/')
        p.tap('#blank')
        p.tap('#newDrawing')
        picture(p, sample(p, '#771122'))
        # A photo of a side is optional and goes again with one press.
        p.tap('[data-kind="building"]')
        side(p, 'right', '#556677')
        p.tap('[data-clear-face="right"]')
        expect(p.locator('[data-clear-face="right"]')).to_be_hidden()
        assert 'faces' not in model(p) and not posts
        # A floor has no sides.
        p.tap('[data-kind="space"]')
        expect(p.locator('#drawingFaces')).to_be_hidden()
        p.tap('#drawingAiOpen')
        expect(p.locator('#drawingTrial')).to_have_attribute('aria-pressed', 'true')
        expect(p.locator('#drawingAnalyze')).to_be_enabled()
        assert posts == [endpoint]

        p.tap('#drawingAnalyze')
        if status == 429:
            expect(p.locator('#drawingTrialNote')).to_contain_text('무료 횟수가 모두 끝났어요')
            expect(p.locator('#drawingAnalyze')).to_be_disabled()
        else:
            expect(p.locator('#drawingResult')).to_contain_text('그리지 못해서')
            expect(p.locator('#drawingAnalyze')).to_be_enabled()
            expect(p.locator('#drawingAnalyze')).to_have_text('다시 해 보기')
        # Nothing that was chosen is lost.
        expect(p.locator('[data-kind="space"]')).to_have_attribute('aria-pressed', 'true')
        trace_photo(p)
        expect(p.locator('#drawingAsk')).to_have_text('얼마나 넓은가요?')
        made = model(p)
        # The overall space photo becomes the top of the slab.
        assert made['kind'] == 'space' and list(made['faces']) == ['top'], made
        # Pull the edge itself with a finger. One undo brings the size back.
        cdp = p.context.new_cdp_session(p)
        x, y = centre(handle(p, 'wide'))
        for event, dx in [('touchStart', 0), ('touchMove', -30), ('touchMove', -70), ('touchEnd', None)]:
            points = [] if dx is None else [dict(x=x+dx, y=y, id=1)]
            cdp.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=points))
        p.wait_for_function('w => AtlasDrawing.model.widthMm < w', arg=made['widthMm'])
        assert model(p)['depthMm'] == made['depthMm']
        p.tap('#drawingUndo')
        assert model(p) == made
        assert posts == [endpoint, endpoint] and not errors, (posts, errors)
        print('PASS · 390px touch, side photo, single space photo, local tracing after', status)
    finally:
        p.close()


def check(browser, origin):
    context = browser.new_context(viewport=dict(width=1440, height=900), accept_downloads=True)
    # Without the optional trial, only a status check goes to this site.
    def disabled(route):
        assert trial_body(route.request, origin) == {'action': 'status'}
        route.fulfill(json={'state': 'disabled'})
    context.route(origin + '/api/trial', disabled)
    p = context.new_page()
    p.set_default_timeout(9000)
    errors, posted, site = [], [], []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('request', lambda r: site.append(r.url) if '/api/facility' in r.url else None)
    p.route('https://api.openai.com/**', provider(posted))
    p.route('https://generativelanguage.googleapis.com/**', provider(posted))
    p.goto(origin + '/')
    p.click('#blank')
    p.click('#newDrawing')
    picture(p, sample(p, '#771122'))
    side(p, 'right', '#556677')
    p.click('#drawingAiOpen')
    # Where the key stays, where the photo goes and who pays, before anything is sent.
    for words in ['이 브라우저에만 남아요', 'OpenAI GPT로 바로 가고', '키 주인에게 청구']:
        expect(p.locator('#drawingAiNote')).to_contain_text(words)
    link = p.locator('#drawingKeyLink')
    assert link.get_attribute('href').startswith('https://platform.openai.com/')
    assert link.get_attribute('target') == '_blank' and link.get_attribute('rel') == 'noopener noreferrer'
    analyze = p.locator('#drawingAnalyze')
    expect(analyze).to_be_disabled()  # No key yet.
    p.fill('#drawingAiToken', KEY)
    expect(analyze).to_be_enabled()
    analyze.click()
    expect(p.locator('#drawingName')).to_have_value('공사장 출입문')
    expect(p.locator('#drawingDialog')).to_have_attribute('data-step', 'size')
    assert p.input_value('#drawingExtend') == 'right'
    assert p.input_value('#drawingAiToken') == ''
    request, = posted
    assert request.url == 'https://api.openai.com/v1/responses'
    assert request.headers['authorization'] == 'Bearer ' + KEY
    data = json.loads(request.post_data)
    assert data['model'] == 'gpt-5.4-mini' and data['store'] is False
    assert 'private-photo' not in request.post_data and KEY not in request.post_data
    images = [part['image_url'] for part in data['input'][0]['content'] if part['type'] == 'input_image']
    assert len(images) == 2
    for url in images:
        assert base64.b64decode(url.split(',', 1)[1]).startswith(b'\xff\xd8\xff')
    # By default the key lives in this tab only.
    keys = stored(p)
    assert keys['session'] == {'atlas.ai.openai': KEY} and 'atlas.ai.openai' not in keys['local']
    p.click('#drawingPlace')
    p.click('#pointer')
    p.click('#save')
    with p.expect_download() as dl:
        p.click('#jsonOut')
    saved = dl.value.path().read_bytes()
    assert b'private-photo' not in saved and b'base64' not in saved and KEY.encode() not in saved
    drawing, = json.loads(saved)['drawings'].values()
    assert drawing['extend'] == 'right' and drawing['lights'] and drawing['faces']['right']

    # The stored key is reused without being shown, and can be deleted.
    open_ai(p)
    expect(p.locator('#drawingAiToken')).to_have_attribute('placeholder', '저장된 키를 쓰고 있어요')
    assert p.input_value('#drawingAiToken') == ''
    expect(analyze).to_be_enabled()

    # A wait can be ended. The photo and the choices stay, another try is a press away.
    p.unroute('https://api.openai.com/**')
    waiting = []
    p.route('https://api.openai.com/**', lambda route: waiting.append(route))
    analyze.click()
    expect(p.locator('#drawingResult')).to_contain_text('사진을 보내고 있어요')
    expect(p.locator('#drawingStop')).to_be_focused()
    p.click('#drawingStop')
    waiting.pop().abort()
    expect(p.locator('#drawingResult')).to_contain_text('그대로 있어요')
    expect(analyze).to_be_enabled()
    expect(p.locator('#drawingOffline')).to_be_enabled()
    expect(p.locator('#drawingStage [data-grab=corner]')).to_have_count(4)

    details(p, 'AiMore')
    p.click('#drawingAiForget')
    assert stored(p)['session'] == {}
    expect(p.locator('#drawingAiForget')).to_be_hidden()

    # Remember a Gemini key on this device. A rejected key shows a clear message.
    p.click('[data-provider="gemini"]')
    expect(p.locator('#drawingAiNote')).to_contain_text('Google Gemini')
    assert link.get_attribute('href').startswith('https://aistudio.google.com/')
    expect(p.locator('#drawingAiModel')).to_have_attribute('placeholder', 'gemini-helium')
    p.fill('#drawingAiToken', KEY)
    p.check('#drawingAiRemember')
    p.unroute('https://generativelanguage.googleapis.com/**')
    p.route('https://generativelanguage.googleapis.com/**', provider(posted, status=401))
    analyze.click()
    expect(p.locator('#drawingResult')).to_contain_text('키가 맞지 않아요')
    expect(p.locator('#drawingResult')).not_to_contain_text(KEY)
    expect(analyze).to_have_text('다시 해 보기')
    expect(p.locator('#drawingOffline')).to_be_enabled()
    gemini = posted[-1]
    assert gemini.url.endswith('/v1beta/models/gemini-helium:generateContent')
    assert gemini.headers['x-goog-api-key'] == KEY and KEY not in gemini.url
    assert stored(p)['local'].get('atlas.ai.gemini') == KEY
    p.keyboard.press('Escape')
    assert KEY not in p.evaluate("sessionStorage.getItem('atlas.drawing.draft')")

    # A new tab in the same browser sees only the remembered key and settings.
    q = context.new_page()
    q.goto(origin + '/')
    q.click('#blank')
    # The registered drawing stays in this device's library for other scenes.
    q.click('#filterToggle')
    q.click('#mine')
    expect(q.locator('#tiles [data-code^="library."]')).to_have_count(1)
    expect(q.locator('#tiles [data-code^="library."]')).to_contain_text('공사장 출입문')
    expect(q.locator('#tiles [data-code^="library."] small')).to_have_text('내 건물')
    q.click('#filterToggle')
    open_ai(q)
    expect(q.locator('[data-provider="gemini"]')).to_have_attribute('aria-pressed', 'true')
    expect(q.locator('#drawingAiRemember')).to_be_checked()
    details(q, 'AiMore')
    expect(q.locator('#drawingAiForget')).to_be_visible()
    q.uncheck('#drawingAiRemember')
    assert 'atlas.ai.gemini' not in stored(q)['local']
    q.close()
    assert not site, site
    assert not errors, errors
    context.close()
    print('PASS · own key in the browser, session or device storage, direct provider requests, JPEGs, review and placement')


def offline(browser):
    """The single-file offline build keeps network access disabled."""
    p = browser.new_page(offline=True)
    network = []
    p.on('request', lambda r: network.append(r.url) if r.url.startswith(('https:', 'http:')) else None)
    p.goto((DIST.parent / 'Open-Urban-Atlas.html').as_uri())
    p.click('#blank')
    p.click('#newDrawing')
    # The answer of another AI can still be pasted here.
    details(p, 'Manual')
    expect(p.locator('#drawingAiJson')).to_be_visible()
    picture(p, sample(p, '#771122'))
    p.click('#drawingAiOpen')
    expect(p.locator('#drawingService')).to_contain_text('인터넷 없이 쓰는 판')
    expect(p.locator('#drawingAnalyze')).to_be_hidden()
    expect(p.locator('#drawingKey')).to_be_hidden()
    trace_photo(p)
    assert not network, network
    p.close()


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(DIST))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
                origin = 'http://127.0.0.1:' + str(server.server_port)
                trial(chrome, origin)
                mobile_trial(chrome, origin, 429, 'full')
                mobile_trial(chrome, origin, 502, 'failed')
                check(chrome, origin)
                if (DIST.parent / 'Open-Urban-Atlas.html').exists():
                    offline(chrome)
        finally:
            server.shutdown()
