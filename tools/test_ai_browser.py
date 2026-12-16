"""Exercise the released editor, real API handler and a simulated image provider."""
import base64
from functools import partial
import json
from subprocess import run
from threading import Thread

from playwright.sync_api import expect, sync_playwright

from test_faces import sample
from test_web import DIST, StaticFiles, WebServer


HANDLER = """
import api from './api/facility.mjs'
import {readFileSync} from 'node:fs'
process.env.AI_MODEL='gpt-5.4-mini'
process.env.AI_API_KEY='test-only'
process.env.AI_ACCESS_CODE='사진 테스트'
const {url, ...options}=JSON.parse(readFileSync(0, 'utf8'))
globalThis.fetch=async()=>{
 const {drawing}=JSON.parse(AtlasFacility.prompt().split('다시 정하세요. ').at(-1))
 drawing.extend='right'
 drawing.faces={left:null,top:null,back:null,...drawing.faces}
 const content=[{type:'output_text',text:JSON.stringify(drawing)}]
 return Response.json({output:[{type:'message',content}]})
}
const response=await api.fetch(new Request(url,options))
console.log(JSON.stringify([response.status,await response.text()]))
"""


class Editor(StaticFiles):
    def do_GET(self):
        if self.path == '/api/facility':
            self.serve_api()
        else:
            super().do_GET()

    def do_POST(self):
        assert self.path == '/api/facility'
        self.serve_api()

    def serve_api(self):
        req = dict(url='http://' + self.headers['Host'] + self.path,
                   method=self.command, headers=dict(self.headers))
        if self.command == 'POST':
            req['body'] = self.rfile.read(int(self.headers['Content-Length'])).decode()
            self.server.posted.append(req['body'])
        process = run(['node', '--input-type=module', '-e', HANDLER], cwd=DIST.parent,
                      text=True, check=True, input=json.dumps(req), capture_output=True)
        code, response = json.loads(process.stdout)
        data = response.encode()
        self.send_response(code)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(data)


def check(browser, server):
    p = browser.new_page(viewport=dict(width=1440, height=900))
    p.set_default_timeout(9000)
    errors = []
    p.on('pageerror', lambda exc: errors.append(str(exc)))
    origin = 'http://127.0.0.1:' + str(server.server_port)
    p.goto(origin + '/')
    p.click('#blank')
    p.click('#newDrawing')
    p.click('#drawingAi > summary')
    expect(p.locator('#drawingService')).to_contain_text('OpenAI GPT')
    analyze = p.locator('#drawingAnalyze')
    p.set_input_files('[data-photo="right"]', sample(p, '#556677'))
    expect(analyze).to_be_disabled()
    p.set_input_files('[data-photo="front"]', sample(p, '#771122'))
    expect(analyze).to_be_enabled()
    assert not server.posted
    p.fill('#drawingCode', 'wrong')
    analyze.click()
    expect(p.locator('#drawingResult')).to_contain_text('코드를 확인')
    p.fill('#drawingCode', '사진 테스트')
    analyze.click()
    expect(p.locator('#drawingHelp')).to_contain_text('AI 초안')
    assert p.input_value('#drawingName') == '공사장 출입문'
    assert p.input_value('#drawingExtend') == 'right'
    assert p.input_value('#drawingCode') == ''
    assert len(server.posted) == 2
    for body in server.posted:
        assert 'private-photo' not in body and '테스트' not in body
        data = json.loads(body)
        assert list(data) == ['photos']
        assert [photo['face'] for photo in data['photos']] == ['front', 'right']
        for photo in data['photos']:
            assert set(photo) == {'face', 'data'}
            assert base64.b64decode(photo['data']).startswith(b'\xff\xd8\xff')
    p.click('#drawingPlace')
    p.locator('#canvas').click(position=dict(x=460, y=340))
    p.click('#pointer')
    p.click('#save')
    with p.expect_download() as dl:
        p.click('#jsonOut')
    saved = dl.value.path().read_bytes()
    assert b'private-photo' not in saved and b'base64' not in saved
    drawing, = json.loads(saved)['drawings'].values()
    assert drawing['extend'] == 'right' and drawing['lights'] and drawing['faces']['right']
    # If the site has no key, the manual path is immediately available.
    p.route(origin + '/api/facility', lambda route: route.fulfill(
        json={'configured': False, 'provider': 'OpenAI GPT', 'locked': False}), times=1)
    p.click('#newDrawing')
    p.click('#drawingAi > summary')
    expect(p.locator('#drawingAiJson')).to_be_visible()
    expect(analyze).to_be_hidden()
    p.keyboard.press('Escape')
    # On a site without an access code, switching to the sample discards all thumbnails.
    p.route(origin + '/api/facility', lambda route: route.fulfill(
        json={'configured': True, 'provider': 'Google Gemini', 'locked': False}), times=1)
    p.click('#newDrawing')
    p.click('#drawingAi > summary')
    expect(p.locator('#drawingService')).to_contain_text('Google Gemini')
    expect(p.locator('#drawingCode')).to_be_hidden()
    p.set_input_files('[data-photo="front"]', sample(p, '#771122'))
    expect(analyze).to_be_enabled()
    p.click('#drawingSample')
    expect(p.locator('#drawingWork')).to_be_visible()
    expect(p.locator('#drawingPhotos img')).to_have_count(0)
    assert len(server.posted) == 2
    assert not errors, errors
    p.close()
    print('PASS · explicit submission, access code, same-origin headers, JPEGs, review and placement')


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(Editor, directory=str(DIST))) as server:
        server.posted = []
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as chrome:
                check(chrome, server)
        finally:
            server.shutdown()
