"""Check the first edit, Korean searches and entry points in the local editor."""
from pathlib import Path
import struct

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def png_size(page, button):
    page.click('#save')
    with page.expect_download(timeout=15000) as event:
        page.click(button)
    with event.value.path().open('rb') as image:
        header = image.read(24)
    assert header[:8] == b'\x89PNG\r\n\x1a\n' and header[12:16] == b'IHDR'
    return struct.unpack_from('>II', header, 16)


def check(browser):
    page = browser.new_page(viewport=dict(width=1366, height=850), offline=True)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'index.html').as_uri() + '?map')

    # Right-clicking the shop in 서울 사거리 inspects it. Dragging turns the scene
    # to the next of the four directions.
    units = page.locator('#draw .unit')
    count = units.count()
    page.locator('#draw .unit[data-id="i-2"]').first.click(button='right')
    expect(page.locator('#inspector[data-code="building.commercial"]')).to_be_visible()
    page.keyboard.press('Escape')
    angle = page.inner_text('#degrees')
    page.mouse.move(700, 410)
    page.mouse.down(button='right')
    page.mouse.move(910, 410, steps=4)
    page.mouse.up(button='right')
    expect(page.locator('#degrees')).to_have_text('315°')
    expect(page.locator('#canvas.orbiting')).to_have_count(0)
    assert angle == '45°'
    assert units.count() == count and page.is_disabled('#undo')

    # Zoom changes what the current view contains, while the whole scene keeps its framing.
    whole = png_size(page, '#pngOut')
    zoom = page.inner_text('#zoomPct')
    page.click('#increase')
    expect(page.locator('#zoomPct')).not_to_have_text(zoom)
    canvas = page.locator('#canvas').bounding_box()
    width, height = png_size(page, '#viewPng')
    assert max(width, height) == 3600
    scale = 3600 / max(canvas['width'], canvas['height'])
    assert (width, height) == tuple(int(canvas[axis] * scale + 0.5) for axis in ('width', 'height'))
    assert (width, height) != whole
    assert png_size(page, '#pngOut') == whole

    page.click('#blank')
    for button, dialog in [('#quickMap', '#mapDialog'), ('#newDrawing', '#drawingDialog')]:
        page.click(button)
        expect(page.locator(dialog)).to_be_visible()
        page.click(dialog + ' [data-close]')

    query = page.locator('#query')
    first = page.locator('#tiles button').first
    for term, code in [('자동차', 'vehicle.car'), ('보도 깔기', 'sidewalk.paving'),
                       ('차도 그리기', 'road.straight'), ('횡단보도 놓기', 'crossing.assembly')]:
        query.fill(term)
        expect(first).to_have_attribute('data-code', code)
    query.fill('대지바닥')
    expect(first).to_have_attribute('data-brush', 'site')
    query.press('Enter')
    expect(first).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#canvas')).to_have_attribute('data-tool', 'place')
    page.keyboard.press('Escape')

    page.click('#filterToggle')
    page.click('#used')
    query.fill('벤치')
    expect(page.locator('#tiles button')).to_have_count(0)
    page.click('#clearSearch')
    expect(query).to_have_value('벤치')
    expect(page.locator('#used')).to_have_attribute('aria-pressed', 'false')
    expect(first).to_have_attribute('data-code', 'street_furniture.bench')
    assert not errors, errors
    page.close()
    print('PASS · first steps, Korean search, filter recovery, right click, drag and PNG framing')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        check(chrome)
        chrome.close()
