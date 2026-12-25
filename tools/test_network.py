"""Browser and database parity for the editor's on-demand connection inspector."""
from functools import partial
import json
from pathlib import Path
import sqlite3
import subprocess
from threading import Thread

from playwright.sync_api import sync_playwright
from test_web import StaticFiles, WebServer

ROOT = Path(__file__).resolve().parents[1]


def run(browser, url):
    page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
    page.set_default_timeout(6500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))

    def get(btn):
        with page.expect_download() as event:
            page.click(btn)
        return event.value.path().read_bytes()

    def save():
        page.click('#save')
        return json.loads(get('#jsonOut'))

    page.goto(url)
    before=save()
    page.click('#more')
    page.click('#analyze')
    assert page.inner_text('#objectCount')=='47'
    assert page.locator('#networkDetail .networkPeer').count()==45
    page.click('#networkDetail summary')
    assert page.locator('.networkEdge').count()>80
    page.click('#onlyIsolated')
    assert page.locator('.networkItem').count()==1
    page.fill('#networkSearch','invalid key')
    assert page.locator('.networkItem').count()==0
    page.click('#network [data-close]')
    assert save()==before
    page.set_input_files('#sceneFile',ROOT/'scenes/station.json')
    page.wait_for_function("document.getElementById('sceneTitle').textContent==='station'")
    page.click('#more')
    page.click('#analyze')
    expected=json.loads(subprocess.check_output(['node','tools/analyze.mjs','--json','scenes/station.json'],cwd=ROOT))
    graph=json.loads(get('#analysisJson'))[0]['graph']
    assert graph==expected[0]['graph']
    sql=get('#analysisSql').decode()
    with sqlite3.connect(':memory:') as db:
        db.executescript('PRAGMA foreign_keys=ON;'+sql)
        assert db.execute('PRAGMA foreign_key_check').fetchall()==[]
        assert db.execute('SELECT SUM(degree)/2 FROM atlas_degree').fetchone()[0]==int(page.inner_text('#pairCount'))==33
    page.locator('.networkPeer').first.click()
    target=page.get_attribute('#networkDetail','data-node')
    page.click('#networkLocate')
    assert page.is_visible('#objectTools')
    page.click('#more')
    page.click('#analyze')
    assert page.get_attribute('#networkDetail','data-node')==target
    # Names and numbers are for people. Keys and coordinates stay in the files.
    assert target not in page.inner_text('#network') and ' mm' not in page.inner_text('#network')
    page.keyboard.press('Escape')
    page.click('#blank')
    page.set_viewport_size({'width':390,'height':844})
    page.click('#more')
    page.click('#analyze')
    assert page.inner_text('#objectCount')=='0' and not page.is_visible('#networkLocate')
    page.keyboard.press('Escape')
    page.click('#undo')
    page.click('#more')
    page.click('#analyze')
    assert page.inner_text('#objectCount')=='32' and page.locator('#network').evaluate('d=>d.scrollWidth<=d.clientWidth')
    page.locator('.networkPeer').first.click()
    page.click('.networkBack')
    page.keyboard.press('Escape')
    assert not errors,errors
    page.close()
    print('PASS ·',url.rsplit('/',1)[-1] or 'dist','· neighbours, isolated, locate, empty, mobile, JSON/SQL/CLI')


if __name__=='__main__':
    with sync_playwright() as pw,WebServer(('127.0.0.1',0),partial(StaticFiles,directory=str(ROOT/'dist'))) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            browser=pw.chromium.launch(channel='chrome',headless=True)
            for entry in ['index.html','Open-Urban-Atlas.html']:
                run(browser,(ROOT/entry).as_uri())
            run(browser,f'http://127.0.0.1:{server.server_port}/')
            browser.close()
        finally:
            server.shutdown()
            thread.join()
