"""Every typed size goes to the nearest possible one and one sentence says so, and no sentence outlives what it speaks about."""
import json
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport=dict(width=1366, height=850), accept_downloads=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    hint = page.locator('#hint')

    def save():
        page.click('#save')
        with page.expect_download() as output:
            page.click('#jsonOut')
        return json.loads(output.value.path().read_bytes())

    def screen(x, y, z=0):
        return page.locator('#world').evaluate("""(world,[x,y,z])=>{
          const p=new DOMPoint((x-y)*.8660254,(x+y)/2-z).matrixTransform(world.getScreenCTM())
          return [p.x,p.y]
        }""", [x, y, z])

    def draw(card, *path):
        page.fill('#query', '')
        page.click(card)
        page.mouse.move(*screen(*path[0]))
        page.mouse.down()
        for at in path[1:]:
            page.mouse.move(*screen(*at), steps=10)
        page.mouse.up()
        page.wait_for_timeout(120)
        page.keyboard.press('Escape')
        page.wait_for_timeout(60)
        page.keyboard.press('Escape')

    def put(name, x, y):
        page.fill('#query', name)
        page.locator('#tiles [data-code]:visible').first.click()
        page.mouse.click(*screen(x, y))
        page.wait_for_timeout(80)
        page.click('#finishPick')

    def choose(x, y, z=0):
        page.click('#pointer')
        page.mouse.click(*screen(x, y, z))
        page.wait_for_timeout(80)

    def typed(field, *rows):
        """(what is typed, what the field shows then, the end of the sentence)"""
        if not page.is_visible(field):
            if not page.is_visible('#inspector'):
                page.click('#toggleProperties')
            page.locator('#inspector details').evaluate_all('list=>list.forEach(n=>n.open=true)')
        for value, shown, said in rows:
            page.fill(field, value)
            page.press(field, 'Enter')
            page.wait_for_timeout(60)
            assert page.input_value(field) == shown, (field, value, page.input_value(field), hint.inner_text())
            assert said in hint.inner_text(), (field, value, hint.inner_text())

    def numbers():
        road, walk, site = '#tiles [data-code="road.straight"]', '#tiles [data-code="sidewalk.paving"]', '#tiles [data-brush="site"]'
        draw(road, (-12000, 0), (12000, 0))
        choose(-3000, -1500)
        typed('#streetWidth', ('0', '3', '폭은 3 m부터예요.'), ('50', '19.2', '폭은 19.2 m까지예요.'), ('-4', '3', '폭은 3 m부터예요.'), ('', '3', ''))
        typed('#roadLength', ('0', '1', '길이는 1 m부터예요.'), ('-4', '1', '길이는 1 m부터예요.'), ('', '1', ''))
        page.click('#blank')
        draw(site, (-9000, -6000), (9000, 6000))
        choose(0, 0)
        for field, name in (('#plotWidth', '가로는'), ('#plotDepth', '세로는')):
            typed(field, ('0', '1.8', name+' 1.8 m부터예요.'), ('999', '200', name+' 200 m까지예요.'), ('-4', '1.8', name+' 1.8 m부터예요.'), ('', '1.8', ''), ('12', '12', '12 m로 바꿨어요.'))
        page.click('#blank')
        draw(walk, (-9000, 0), (9000, 0))
        choose(0, 0)
        typed('#walkWidth', ('0', '1.8', '폭은 1.8 m부터예요.'), ('50', '12', '폭은 12 m까지예요.'), ('-4', '1.8', '폭은 1.8 m부터예요.'))
        # A stream and a public building follow the same rule, in the hand and in the scene.
        page.click('#blank')
        for name, fields in (('하천', (('[data-size=widthMm]', '6', '86', '길이는', ' m'), ('[data-size=depthMm]', '4', '40', '폭은', ' m'))),
                             ('도서관', (('#lotWidth', '10', '60', '정면 폭은', ' m'), ('#lotFloors', '1', '6', '층수는', '층')))):
            page.fill('#query', name)
            page.locator('#tiles [data-code]:visible').first.click()
            page.click('#pickSettings')
            for field, low, high, words, unit in fields:
                typed(field, ('0', low, f'{words} {low}{unit}부터예요.'), ('999', high, f'{words} {high}{unit}까지예요.'), ('', high, ''))
            page.keyboard.press('Escape')
        # The view tells its limit in its own menu, and only until the next number.
        page.click('#chooseView')
        for field, value, shown, said in (('Pitch', '99', '80', '기울기는 80°까지예요.'), ('Pitch', '1', '15', '기울기는 15°부터예요.'), ('Pitch', '', '15', ''), ('Heading', '400', '40', ''), ('Heading', '45', '45', '')):
            page.fill('#view'+field, value)
            page.press('#view'+field, 'Enter')
            expect(page.locator('#view'+field)).to_have_value(shown)
            note = page.locator('#tiltNote')
            assert (note.inner_text() if note.is_visible() else '') == said, (field, value)
        page.click('#resetView')
        page.keyboard.press('Escape')

    def kerb():
        """A lot that is stopped by a street says how far it came."""
        page.click('#blank')
        draw('#tiles [data-code="road.straight"]', (-15000, 8000), (15000, 8000))
        draw('#tiles [data-brush="site"]', (-6000, -8000), (6000, 1000))
        choose(0, -3000)
        page.click('#toggleProperties') if page.is_hidden('#plotDepth') else None
        was = float(page.input_value('#plotDepth'))
        page.fill('#plotDepth', str(was+5))
        page.press('#plotDepth', 'Enter')
        now = page.input_value('#plotDepth')
        assert was < float(now) < was+5, (was, now)
        expect(hint).to_have_text(f'옆에 차도나 보도가 있어 {now} m까지만 늘렸어요.')
        page.click('#undo')
        choose(0, -3000)
        assert float(page.input_value('#plotDepth')) == was

    def house():
        """A house of a map: neither a wall of 143 m nor a sentence about a size it did not take."""
        page.click('#blank')
        corners = [[x, y] for x, y in ((-5000, -4000), (5000, -4000), (5000, 4000), (-5000, 4000))]
        scene = dict(save(), objects=[], mapSource='OpenStreetMap', mapShapes=[
            dict(kind='building', style='house', floors=2, points=corners),
            dict(kind='building', style='office', floors=9, points=[[x*16+110000, y*2] for x, y in corners]),
            dict(kind='site', axisDeg=0, walkHeightMm=150, points=[[x*2, y*2+40000] for x, y in corners]),
            dict(kind='road', widthMm=6000, points=[[-40000, 60000], [40000, 60000]])])
        page.set_input_files('#sceneFile', dict(name='houses.json', mimeType='application/json', buffer=json.dumps(scene).encode()))
        page.wait_for_selector('#draw .mapUnit', state='attached')
        page.click('#fit')
        choose(0, 0, 3000)
        typed('#map-widthMm', ('0', '1', '정면 폭은 1 m부터예요.'), ('143', '120', '정면 폭은 120 m까지예요.'), ('', '120', ''), ('10', '10', ''))
        typed('#map-depthMm', ('-3', '1', '깊이는 1 m부터예요.'), ('8', '8', ''))
        typed('#mapAngleInput', ('', page.input_value('#mapAngleInput'), ''))
        assert len(save()['objects']) == 4, 'the house is still there'
        choose(0, 40000)
        typed('#map-widthMm', ('0', '1', '폭은 1 m부터예요.'), ('', '1', ''), ('20', '20', ''))
        choose(-20000, 60000)
        typed('#map-widthMm', ('0', '1.2', '차도 폭은 1.2 m부터예요.'), ('99', '19.2', '차도 폭은 19.2 m까지예요.'), ('', '19.2', ''))
        # What came larger than that stays as it is and can still be edited.
        choose(110000, 0, 9000)
        typed('#map-widthMm', ('999', '160', '정면 폭은 160 m까지예요.'), ('150', '150', ''))

    def lots():
        """Two lots that were drawn over each other are one, and nothing takes it to pieces."""
        page.click('#blank')
        site = '#tiles [data-brush="site"]'
        draw(site, (-9000, -6000), (3000, 6000))
        draw(site, (0, -2000), (12000, 9000))
        choose(-4000, 0)
        assert page.locator('#objectTools').is_visible()
        assert not page.locator('button:visible', has_text='묶음 풀기').count()
        assert not page.locator('button:visible', has_text='칸 나누기').count()
        # A lot that meets its neighbour on the way to its limit tells both.
        page.click('#blank')
        draw(site, (-12000, -4000), (-3000, 4000))
        draw(site, (6000, -4000), (12000, 4000))
        choose(-7500, 0)
        typed('#plotWidth', ('999', '200', '가로는 200 m까지예요. 옆 대지와 하나로 합쳤어요.'))

    def sentences():
        page.click('#blank')
        page.keyboard.press('Escape')
        for name, z in (('필로티 빌라', 3000), ('느티나무', 1500)):
            put(name, -4000, 0)
            choose(-4000, 0, z)
            assert hint.inner_text(), name
            page.mouse.click(*screen(9000, 9000))
            expect(hint).to_have_text('')
            page.click('#undo')
        # A sentence about the last step does not stay for the next one.
        put('어린 가로수', 4000, 0)
        put('필로티 빌라', -8000, 0)
        choose(-8000, 0, 3000)
        a, b = screen(-8000, 0, 3000), screen(4000, 0, 3000)
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b, steps=12)
        page.mouse.up()
        page.wait_for_timeout(100)
        assert '어린 가로수 1개를 지웠어요' in hint.inner_text(), hint.inner_text()
        page.click('#toggleProperties') if page.is_hidden('#copy') else None
        page.click('#copy')
        expect(hint).to_have_text('복사본을 옆에 놓았어요.')
        page.click('#undo')
        page.wait_for_timeout(60)
        assert '복사본' not in hint.inner_text() and '지웠어요' not in hint.inner_text(), hint.inner_text()
        choose(4000, 0, 3000)
        page.keyboard.press('Delete')
        expect(hint).to_have_text('삭제했어요. 실행 취소로 되돌릴 수 있어요.')

    def tight():
        """One sentence with a way out for a corner below the standard, and the way out is one. The measures stay in 속성."""
        road, said = '#tiles [data-code="road.straight"]', '모퉁이 반경이 기준 6 m보다 작아요. 차도를 늘리거나 옆 차도와 더 벌려 보세요.'
        for apart, short in ((12000, True), (24000, False)):
            page.click('#blank')
            draw(road, (-20000, -9000), (20000, -9000))
            draw(road, (-20000, apart-9000), (20000, apart-9000))
            draw(road, (-4000, -9000), (-4000, apart-9000))
            choose(-15000, -10500)
            assert (hint.inner_text() == said) == short, (apart, hint.inner_text())
        for end, short in ((5000, True), (16000, False)):
            page.click('#blank')
            draw(road, (-20000, 0), (20000, 0))
            draw(road, (0, 0), (0, end))
            choose(-15000, -1500)
            assert (hint.inner_text() == said) == short, (end, hint.inner_text())

    try:
        page.goto((ROOT/source).as_uri(), timeout=40000)
        page.click('#blank')
        numbers()
        kerb()
        house()
        lots()
        sentences()
        tight()
        assert not errors, errors
        print('PASS', source, '· typed sizes of streets, lots, sidewalks, streams, public and map buildings and the view, lots in one piece, a tight corner, sentences that end with what they speak about')
    finally:
        page.close()


def phone(browser, source):
    """No key is named where there are none."""
    page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, device_scale_factor=2)
    page.set_default_timeout(10000)
    try:
        page.goto((ROOT/source).as_uri(), timeout=40000)
        page.tap('#blank')
        page.evaluate("()=>pickAsset('building.villa')")
        page.touchscreen.tap(195, 330)
        page.wait_for_timeout(150)
        page.tap('#finishPick')
        page.wait_for_timeout(100)
        said = page.inner_text('#hint')
        assert ' R' not in said and 'Esc' not in said, said
        page.locator('#toggleProperties:visible').tap() if page.is_hidden('#remove') else None
        page.tap('#remove')
        expect(page.locator('#hint')).to_have_text('삭제했어요. 실행 취소로 되돌릴 수 있어요.')
        # The name of a button is not torn from the ending behind it.
        page.evaluate("()=>pickAsset('building.school')")
        page.touchscreen.tap(195, 330)
        page.wait_for_timeout(150)
        page.tap('#finishPick')
        page.touchscreen.tap(195, 330)
        page.wait_for_timeout(150)
        words = page.locator('#hint .word')
        assert words.count() and words.evaluate_all('list=>list.every(n=>n.getClientRects().length===1)'), page.inner_text('#hint')
        print('PASS', source, '· phone: no keys in the sentences')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            for entry in sys.argv[1:] or ['index.html']:
                check(chrome, entry)
                phone(chrome, entry)
        finally:
            chrome.close()
