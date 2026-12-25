"""Check same-origin trial discovery without reaching an external service."""
from datetime import datetime, timezone
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

from studio import picture
from test_ai_browser import trial_body
from test_autosave import url_for
from test_faces import sample


def open_ai(p):
    """The way with the AI comes after the picture, beside the way without."""
    p.click('#newDrawing')
    picture(p, sample(p, '#475972'))
    p.click('#drawingAiOpen')


def check(browser, source, initial):
    ctx = browser.new_context(viewport=dict(width=1366, height=820))
    origin = 'https://atlas.invalid'
    url = url_for(ctx, source, True)
    errors, calls = [], []
    responses = ['available' if initial == 'stopped' else initial]

    def intercept(route):
        req = route.request
        if req.url == origin + '/api/trial':
            body = trial_body(req, origin)
            calls.append(body['action'])
            if body == {'action': 'status'}:
                route.fulfill(json={'state': responses[0]})
            else:
                assert body['action'] == 'analyze' and len(body['photos']) == 1
                if initial == 'full':
                    route.fulfill(json={'state': 'network'}, status=429)
                    return
                if initial == 'stopped':
                    route.fulfill(json={'state': 'disabled'})
                    return
                model = dict(nameKo='새 벤치', profile=[[0, 0], [1, 0], [1, 1], [0, 1]],
                             widthMm=1800, heightMm=700, depthMm=600, color='#435364', details=[])
                route.fulfill(json={'format': 'open-urban-atlas.facility', 'schemaVersion': 1, 'drawing': model})
        elif req.method == 'GET' and req.url.startswith(origin + '/'):
            route.fallback()
        else:
            errors.append((req.method, req.url))
            route.abort()

    ctx.route('**/*', intercept)
    p = ctx.new_page()
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    p.clock.install(time=datetime(2026, 12, 20, 14, 58, tzinfo=timezone.utc))
    p.set_default_timeout(15000)
    p.set_default_navigation_timeout(40000)
    offer = p.locator('#newDrawing .trialBadge')
    try:
        if initial == 'offline':
            p.goto(url)
            open_ai(p)
            expect(p.locator('#drawingService')).to_contain_text('인터넷 없이 쓰는 판')
            expect(p.locator('#drawingOffline')).to_be_enabled()
            expect(offer).to_be_hidden()
            assert not calls and not errors, (calls, errors)
            return

        with p.expect_response(origin + '/api/trial', timeout=40000):
            p.goto(url)
        assert calls == ['status']
        if initial in ('available', 'stopped'):
            expect(offer).to_be_visible()
            p.click('#blank')
            for w, h in [(1366, 820), (320, 580), (390, 844), (667, 375)]:
                p.set_viewport_size(dict(width=w, height=h))
                button = p.locator('#newDrawing')
                expect(button).to_be_visible()
                assert button.evaluate("""b=>{
                    const box=b.getBoundingClientRect(),tag=b.querySelector('small').getBoundingClientRect()
                    return box.left>=0 && box.right<=innerWidth && box.bottom<=innerHeight &&
                      tag.left>=box.left && tag.right<=box.right && tag.bottom<=box.bottom
                }"""), (w, h)
            p.set_viewport_size(dict(width=390, height=844))
        else:
            expect(offer).to_be_hidden()
        open_ai(p)
        expect(p.locator('#drawingTrialOffer')).to_have_text(
            '오늘 무료 1회' if initial in ('available', 'stopped') else '내 키로 더 자세하게')
        if initial == 'disabled':
            expect(p.locator('#drawingService')).to_contain_text('내 OpenAI나 Google 키로')
            expect(p.locator('#drawingMethods')).to_be_hidden()
            expect(p.locator('#drawingKey')).to_be_visible()
            assert not errors, errors
            return
        if initial == 'full':
            expect(p.locator('#drawingTrialNote')).to_contain_text('무료 횟수가 모두 끝났어요')
            responses[0] = 'available'
            p.clock.fast_forward(130000)
            expect(p.locator('#drawingTrialNote')).to_contain_text('하루 한 번')
            expect(offer).to_be_visible()
            assert calls == ['status', 'status']
        expect(p.locator('#drawingTrial')).to_have_attribute('aria-pressed', 'true')
        expect(p.locator('#drawingAnalyze')).to_be_enabled()
        p.click('#drawingAnalyze')
        if initial == 'full':
            expect(p.locator('#drawingTrialNote')).to_contain_text('같은 인터넷에서')
            expect(offer).to_be_hidden()
            assert calls == ['status', 'status', 'analyze']
        elif initial == 'stopped':
            expect(p.locator('#drawingResult')).to_contain_text('여기서는 무료로 만들 수 없어요')
            expect(p.locator('#drawingTrial')).to_be_hidden()
            expect(p.locator('#drawingKey')).to_be_visible()
            expect(p.locator('#drawingOffline')).to_be_enabled()
            expect(offer).to_be_hidden()
            assert calls == ['status', 'analyze']
        else:
            expect(p.locator('#drawingName')).to_have_value('새 벤치')
            p.keyboard.press('Escape')
            p.reload()
            expect(offer).to_be_hidden()
            open_ai(p)
            expect(p.locator('#drawingTrialNote')).to_contain_text('무료 한 번을 썼어요')
            assert calls == ['status', 'analyze']
        assert not errors, errors
    finally:
        ctx.close()


if __name__ == '__main__':
    with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
        for entry in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
            for case in (['offline'] if Path(entry).name == 'Open-Urban-Atlas.html' else ['available', 'full', 'disabled', 'stopped']):
                check(chrome, entry, case)
                print('PASS', entry, '· HTTPS trial badge', case)
