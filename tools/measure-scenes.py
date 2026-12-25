"""Measure actual local editor downloads with Python Playwright and Chrome.

Run python3 tools/measure-scenes.py from a working checkout. Centre spans
describe the distance between outer object centres, with empty space between
objects. The gzip column is a separate compression of the saved JSON bytes.
"""
from copy import deepcopy
import gzip
import json
from pathlib import Path
import struct
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = json.loads((ROOT / 'scenes/kiosk.json').read_bytes())
BENCH = next(o for o in FIXTURE['objects'] if o['code'] == 'street_furniture.bench')
KIOSK = next(o for o in FIXTURE['objects'] if o['code'] == 'drawing.1')
SHAPE = FIXTURE['drawings'][KIOSK['code']]


def scene(kind, count, columns, pitch_x):
    data = {k: v for k, v in FIXTURE.items() if k not in ('drawings', 'objects', 'relations')}
    objects = data['objects'] = []
    if kind != 'bench':
        data['drawings'] = {}
    for i in range(count):
        item = deepcopy(BENCH if kind == 'bench' else KIOSK)
        item['instanceId'] = f'item-{i:04d}'
        item['position'] = [(i % columns) * pitch_x, (i // columns) * 5000, 0]
        if kind != 'bench':
            # Keep geometry and code lengths identical. Distinct definitions
            # differ only by body colour, not by the number of vector details.
            key = f'drawing.{100 + (i if kind == "variants" else 0)}'
            if key not in data['drawings']:
                color = (int(SHAPE['color'][1:], 16) + i * 7919) % 2**24
                data['drawings'][key] = dict(SHAPE, color=f'#{color:06x}')
            item['code'] = key
        objects.append(item)
    # Remove this temporary placement in the editor before measuring. This
    # also makes imports distinguishable when consecutive cases have equal N.
    objects.append(dict(BENCH, instanceId='discard', position=[0, -5000, 0]))
    return data


def export(page, extension):
    page.click('#save')
    with page.expect_download() as event:
        page.click('#' + extension + 'Out')
    return event.value.path().read_bytes()


def measure(page, kind, count, columns, pitch_x=5000):
    data = scene(kind, count, columns, pitch_x)
    page.set_input_files('#sceneFile', {
        'name': 'measure.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()
    })
    spare = page.locator('#draw .unit[data-id="discard"]')
    spare.wait_for(state='attached')
    spare.dispatch_event('contextmenu', {'button': 2})
    page.click('#remove')
    spare.wait_for(state='detached')

    raw = export(page, 'json')
    saved = json.loads(raw)
    assert saved['objects'] == data['objects'][:-1]
    assert saved.get('drawings', {}) == data.get('drawings', {})
    assert b'base64,' not in raw
    svg = export(page, 'svg')
    root = ElementTree.fromstring(svg)
    assert not root.findall('.//{*}image') and b'base64,' not in svg
    assert len(root.findall('./{*}g[@class="unit"]')) == count
    defs = len(root.find('./{*}defs'))
    png = export(page, 'png')
    assert png.startswith(b'\x89PNG\r\n\x1a\n') and png[-8:-4] == b'IEND'
    w, h = struct.unpack('>II', png[16:24])
    assert (w, h) == (int(root.get('width')), int(root.get('height')))
    span = 'x'.join(f'{max(o["position"][axis] for o in saved["objects"]) / 1000:g}' for axis in (0, 1))
    compressed = gzip.compress(raw, compresslevel=6, mtime=0)
    print(kind, count, span, len(saved.get('drawings', {})), len(raw), len(compressed),
          len(svg), defs, len(png), f'{w}x{h}', sep='\t', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        try:
            page = browser.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
            page.set_default_timeout(30000)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto((ROOT / 'index.html').as_uri())
            print(f'Chrome {browser.version} · view {FIXTURE["view"]}° · byte counts · downloads in temporary context')
            print('kind', 'objects', 'span_m', 'drawings', 'JSON', 'JSON.gz', 'SVG', 'defs', 'PNG', 'pixels', sep='\t')
            measure(page, 'bench', 1, 1)
            measure(page, 'bench', 100, 10)
            measure(page, 'bench', 100, 10, pitch_x=500000)
            measure(page, 'bench', 1000, 40)
            measure(page, 'kiosk', 1, 1)
            measure(page, 'kiosk', 100, 10)
            measure(page, 'variants', 100, 10)
            measure(page, 'kiosk', 1000, 40)
            assert not errors, errors
        finally:
            browser.close()
