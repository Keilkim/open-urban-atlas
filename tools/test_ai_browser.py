"""Run `python3 -B tools/test_ai_browser.py` against dist/: the released editor calls a
simulated provider with the person's own key. No real AI service or key is used."""
import base64
from functools import partial
import json
from threading import Thread

from playwright.sync_api import expect, sync_playwright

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
    p.click('#newDrawing')
    p.click('#drawingAi > summary')
    expect(p.locator('#drawingOnline')).to_be_visible()


def check(browser, origin):
    context = browser.new_context(viewport=dict(width=1440, height=900), accept_downloads=True)
    p = context.new_page()
    p.set_default_timeout(9000)
    errors, posted, site = [], [], []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.on('request', lambda r: site.append(r.url) if '/api/facility' in r.url else None)
    p.route('https://api.openai.com/**', provider(posted))
    p.route('https://generativelanguage.googleapis.com/**', provider(posted))
    p.goto(origin + '/')
    p.click('#blank')
    open_ai(p)
    expect(p.locator('#drawingAiNote')).to_contain_text('OpenAI GPT')
    expect(p.locator('#drawingAiNote')).to_contain_text('서버는 사진과 키를 받지 않습니다')
    analyze = p.locator('#drawingAnalyze')
    p.set_input_files('[data-photo="right"]', sample(p, '#556677'))
    p.set_input_files('[data-photo="front"]', sample(p, '#771122'))
    expect(analyze).to_be_disabled()  # No key yet.
    p.fill('#drawingAiToken', KEY)
    expect(analyze).to_be_enabled()
    analyze.click()
    expect(p.locator('#drawingHelp')).to_contain_text('AI 초안')
    assert p.input_value('#drawingName') == '공사장 출입문'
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
    p.locator('#canvas').click(position=dict(x=460, y=340))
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
    expect(p.locator('#drawingAiToken')).to_have_attribute('placeholder', '저장된 키 사용 중 · 바꾸려면 새 키 입력')
    assert p.input_value('#drawingAiToken') == ''
    expect(p.locator('#drawingAiForget')).to_be_visible()
    p.click('#drawingAiForget')
    assert stored(p)['session'] == {}
    expect(p.locator('#drawingAiForget')).to_be_hidden()

    # Remember a Gemini key on this device. A rejected key shows a clear message.
    p.select_option('#drawingAiProvider', 'gemini')
    expect(p.locator('#drawingAiNote')).to_contain_text('Google Gemini')
    expect(p.locator('#drawingAiModel')).to_have_attribute('placeholder', 'gemini-helium')
    p.set_input_files('[data-photo="front"]', sample(p, '#771122'))
    p.fill('#drawingAiToken', KEY)
    p.check('#drawingAiRemember')
    p.unroute('https://generativelanguage.googleapis.com/**')
    p.route('https://generativelanguage.googleapis.com/**', provider(posted, status=401))
    analyze.click()
    expect(p.locator('#drawingResult')).to_contain_text('API 키가 거절')
    expect(p.locator('#drawingResult')).not_to_contain_text(KEY)
    gemini = posted[-1]
    assert gemini.url.endswith('/v1beta/models/gemini-helium:generateContent')
    assert gemini.headers['x-goog-api-key'] == KEY and KEY not in gemini.url
    assert stored(p)['local'].get('atlas.ai.gemini') == KEY
    p.keyboard.press('Escape')

    # A new tab in the same browser sees only the remembered key and settings.
    q = context.new_page()
    q.goto(origin + '/')
    q.click('#blank')
    # The registered drawing stays in this device's library for other scenes.
    q.click('#filterToggle')
    q.click('#mine')
    expect(q.locator('#tiles [data-code^="library."]')).to_have_count(1)
    expect(q.locator('#tiles [data-code^="library."]')).to_contain_text('내 기기')
    q.click('#filterToggle')
    open_ai(q)
    assert q.input_value('#drawingAiProvider') == 'gemini'
    expect(q.locator('#drawingAiRemember')).to_be_checked()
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
    p = browser.new_page()
    p.goto((DIST.parent / 'Open-Urban-Atlas.html').as_uri())
    p.click('#blank')
    p.click('#newDrawing')
    p.click('#drawingAi > summary')
    expect(p.locator('#drawingAiJson')).to_be_visible()
    expect(p.locator('#drawingAnalyze')).to_be_hidden()
    p.close()


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(DIST))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
                check(chrome, 'http://127.0.0.1:' + str(server.server_port))
                if (DIST.parent / 'Open-Urban-Atlas.html').exists():
                    offline(chrome)
        finally:
            server.shutdown()
