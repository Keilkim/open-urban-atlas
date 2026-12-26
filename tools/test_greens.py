"""Hedges and lawns that go on into each other, in the real page: what is stored, moved, undone, reopened and exported."""
import json
import os
import re
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = os.environ.get('SHOTS')
HEDGE, LAWN = 'landscape.hedge', 'landscape.grass'


def cases():
    code = ("const c=require('./tools/greens_cases').cases;"
            "process.stdout.write(JSON.stringify([c.flatMap(k=>k.objects),c.flatMap(k=>k.sides)]))")
    return json.loads(subprocess.run(['node', '-e', code], cwd=ROOT, capture_output=True, check=True).stdout)


def check(browser):
    page = browser.new_page(viewport=dict(width=1440, height=940), offline=True, accept_downloads=True, device_scale_factor=2)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / 'index.html').as_uri(), timeout=40000)

    def fetch(button):
        page.click('#save')
        with page.expect_download() as result:
            page.click(button)
        return result.value.path().read_bytes()

    def saved():
        text = fetch('#jsonOut').decode()
        assert '"joined"' not in text, 'what is only for the picture never gets into a file'
        return json.loads(text)

    # The checksum names the drawing. It is the one value that a new drawing changes.
    plain = lambda items: [{k: v for k, v in o.items() if k != 'sha256'} for o in items]

    def reopen(doc):
        page.set_input_files('#sceneFile', dict(name='greens.json', mimeType='application/json', buffer=json.dumps(doc).encode()))
        page.wait_for_function("ids=>{const on=new Set([...document.querySelectorAll('#draw .unit')].map(u=>u.dataset.id));return on.size===ids.length&&ids.every(i=>on.has(i))}",
                               arg=[o['instanceId'] for o in doc['objects']])
        page.click('#fit')

    def sides():
        """The sides on which each piece is drawn as going on, read from what is on the screen."""
        found = page.locator('#draw .unit').evaluate_all("""us=>us.map(u=>{
          const refs=[u,...u.querySelectorAll('*')].map(n=>n.getAttribute('href')||'').join(' ')
          return [u.dataset.id,Number(/on(\\d+)-\\d/.exec(refs)?.[1]||0)]})""")
        return dict(found)

    def shot(name, away=True):
        if SHOTS:
            if away:
                page.mouse.move(5, 500)
            page.screenshot(path=f'{SHOTS}/{name}.png')

    def point(x, y, z=0):
        return page.locator('#world').evaluate("""(n,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(n.getScreenCTM());return [p.x,p.y]}""", [x, y, z])

    page.click('#blank')
    empty = saved()
    objects, expected = cases()
    ids = [o['instanceId'] for o in objects]
    doc = {**empty, 'objects': objects}

    # An older file opens. Only the name of the drawing is brought up to date.
    reopen(doc)
    first = saved()
    # Every value, every name and the order, in the very same words.
    words = lambda items: [json.dumps(o, sort_keys=True) for o in plain(items)]
    assert words(first['objects']) == words(objects), 'every stored value is kept'
    assert [o['instanceId'] for o in first['objects']] == ids
    assert sides() == dict(zip(ids, expected))
    # The same pieces go on into each other from every side, by day and at night.
    for view in (45, 135, 225, 315):
        for part, clock in (('day', 700), ('night', 1260)):
            light = page.evaluate('([e,c,v])=>({...e,...AtlasDaylight.at(c,v)})', [empty['environment'], clock, view])
            turned = {**first, 'view': view, 'environment': light}
            reopen(turned)
            assert sides() == dict(zip(ids, expected)), (view, part)
            shot(f'cases-{view}-{part}')
            assert plain(saved()['objects']) == plain(objects), (view, part)

    # What is exported is what is on the screen.
    svg = fetch('#svgOut').decode()
    joined = lambda text: len(re.findall(r'(?:href|id)="[^"]*on\d+-\d', text))
    assert joined(svg) and 'NaN' not in svg, 'the drawing file has the joined pieces'
    png = fetch('#pngOut')
    assert png[:4] == b'\x89PNG' and len(png) > 20000
    if SHOTS:
        Path(SHOTS, 'cases.svg').write_text(svg)
        Path(SHOTS, 'cases.png').write_bytes(png)

    # A row of three. The one in the middle is taken out, put back, deleted and brought back.
    row = [o for o in objects[:3]]
    row = [{**o, 'position': [i * 2200, 0, 0]} for i, o in enumerate(row)]
    a, b, c = [o['instanceId'] for o in row]
    reopen({**empty, 'objects': row})
    base = saved()['objects']
    together, apart = {a: 1, b: 5, c: 4}, {a: 0, b: 0, c: 0}
    assert sides() == together

    def carry(start, end):
        page.keyboard.press('Escape')
        page.mouse.click(*point(*start, 600))
        page.mouse.move(*point(*start, 600))
        page.mouse.down()
        page.mouse.move(*point(*end, 600), steps=12)
        shot('held', away=False)
        page.mouse.up()
        page.keyboard.press('Escape')

    carry((2200, 0), (2200, 4000))
    out = saved()['objects']
    assert [o['position'] for o in out if o['instanceId'] != b] == [[0, 0, 0], [4400, 0, 0]], 'only the piece that was taken has moved'
    assert out[1]['position'][1] > 3000, out[1]
    assert sides() == apart, 'the others close where it stood'
    page.keyboard.press('Control+z')
    assert saved()['objects'] == base and sides() == together
    page.keyboard.press('Control+Shift+z')
    assert saved()['objects'] == out and sides() == apart
    page.keyboard.press('Control+z')

    page.mouse.click(*point(2200, 0, 600))
    page.keyboard.press('Delete')
    assert [o['instanceId'] for o in saved()['objects']] == [a, c] and sides() == {a: 0, c: 0}
    page.keyboard.press('Control+z')
    assert saved()['objects'] == base and sides() == together
    # The browser keeps the same.
    page.wait_for_timeout(1500)
    kept = page.evaluate("()=>Object.values(localStorage).join('')")
    assert '"joined"' not in kept
    page.reload()
    if page.locator('#resume').count() and page.locator('#resume').is_visible():
        page.click('#resume')
    page.wait_for_function("n=>new Set([...document.querySelectorAll('#draw .unit')].map(u=>u.dataset.id)).size===n", arg=3)
    assert saved()['objects'] == base and sides() == together

    # Drawn in one stroke from the palette.
    page.click('#blank')
    page.fill('#query', '생울타리')
    page.keyboard.press('Enter')
    assert page.get_attribute('.tile.active', 'data-code') == HEDGE
    thumb = page.locator('.tile.active').inner_html()
    assert re.search(r'on\d+-\d', thumb) is None, 'the picture in the palette is a single piece'
    page.mouse.move(*point(-5500, 0))
    page.mouse.down()
    page.mouse.move(*point(5500, 0), steps=15)
    page.mouse.up()
    page.keyboard.press('Escape')
    drawn = saved()['objects']
    assert len(drawn) == 1 and drawn[0]['code'] == HEDGE and drawn[0]['options']['repeat'] == 6, drawn
    assert set(drawn[0]['options']) <= {'directionLocked', 'repeat'}, drawn
    # One object of six pieces, closed at its two ends only.
    pieces = page.locator('#draw .unit').evaluate_all("""us=>us.flatMap(u=>[u,...u.querySelectorAll('*')]
      .flatMap(n=>[...(n.getAttribute('href')||'').matchAll(/on(\\d+)-\\d/g)].map(m=>Number(m[1]))))""")
    assert sorted(pieces) == [1, 4, 5, 5, 5, 5], pieces
    shot('stroke')
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
    print('PASS: joined hedges and lawns, stored values, four views by day and night, moving, undo, reload, export')
