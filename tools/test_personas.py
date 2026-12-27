"""Replay first-use tasks through the visible editor. No direct scene mutations."""
import json
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(browser, source):
    p = browser.new_page(viewport={'width': 1366, 'height': 820}, accept_downloads=True)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(9000)
    mouse, press, click = p.mouse, p.keyboard.press, p.click

    def search(text):
        p.fill('#query', text)
        return p.locator('#tiles .tile').evaluate_all('nodes=>nodes.map(n=>n.dataset.code)')

    def choose(text):
        codes = search(text)
        assert codes, text
        press('Enter')
        assert p.locator('.tile.active').get_attribute('data-code') == codes[0]

    def save():
        click('#save')
        with p.expect_download() as d:
            click('#jsonOut')
        return json.loads(d.value.path().read_text())

    def point(x, y):
        return p.locator('#world').evaluate("""(world,[x,y])=>{
          const t=new DOMPoint((x-y)*.8660254,(x+y)/2).matrixTransform(world.getScreenCTM())
          return [t.x,t.y]
        }""", [x,y])

    def drag(a,b):
        mouse.move(*a)
        mouse.down()
        mouse.move(*b, steps=12)
        mouse.up()

    def camera():
        return p.get_attribute('#world', 'transform')

    try:
        p.goto(source if source.startswith('http') else (ROOT/source).as_uri(), timeout=40000)
        click('#blank')
        click('#kitFilter')
        assert p.locator('#tiles .tile').count() == 17
        assert 'landscape.zelkova' in search('나무')
        click('#kitFilter')
        assert p.input_value('#query') == ''
        assert p.locator('#tiles .tile').count() == 17
        assert p.locator('#tiles [data-code="street_furniture.bench"]').count() == 0
        assert 'street_furniture.bench' in search('벤치')
        for query in ('그룹', '세트', '묶음', '조합'):
            assert len(search(query)) == 17
        for query in ('점자블럭', '따릉이', '차양막', '도시철도', '보도 턱 낮춤', '버스 쉼터', '횡단보도 신호등'):
            assert search(query), query
        assert 'kit.tree' in search('나무 벤치')
        assert search('지하철역')[0] == 'kit.metro'
        choose('자전거 주차장')
        mouse.click(970, 526)
        assert len(save()['objects']) == 1 and p.locator('#draw .unit').count() == 5
        # Everyday words, with the card that Enter takes marked beforehand.
        for word,code in [('도로','road.straight'),('찻길','road.straight'),('인도','sidewalk.paving'),('교차로','road.intersection.four_way'),
                          ('집','building.house'),('표지판','traffic_control.sign')]:
            assert search(word)[0] == code, word
            assert p.locator('#tiles .best').get_attribute('data-code') == code, word
        for word in ('땅','부지','터','대지'):
            search(word)
            assert p.locator('#tiles .best').get_attribute('data-brush') == 'site', word
        press('Enter')
        assert p.locator('#tiles .active').get_attribute('data-brush') == 'site'
        # Looking through the cards leaves the tool in the hand alone.
        p.fill('#query', '')
        assert p.get_attribute('#canvas', 'data-tool') == 'place' and not p.locator('#tiles .best').count()
        drag((700,560),(860,640))
        assert [o['options'].get('site') for o in save()['objects'][1:]] and p.is_visible('#finishPick')
        press('Control+z')
        choose('가로등')
        assert not search('없는이름') and not p.locator('#tiles .active').count()
        assert p.get_attribute('#canvas', 'data-tool') == 'place' and p.is_visible('#finishPick')
        click('#clearSearch')
        assert p.input_value('#query') == '' and p.locator('#tiles .tile').count() > 5
        assert p.get_attribute('#canvas', 'data-tool') == 'place' and p.is_visible('#finishPick')
        # Another shelf means that another thing is wanted.
        click('[data-shelf=road]')
        assert p.get_attribute('#canvas', 'data-tool') == 'pointer' and p.is_hidden('#finishPick')
        choose('가로등')
        choose('벤치')
        mouse.click(695,392)
        mouse.click(702,391)
        bench = save()['objects']
        assert [o['code'] for o in bench] == ['kit.bike','street_furniture.bench'], bench
        for _ in range(3):
            click('#increase')
        click('#pan')
        drag((580,410),(620,450))
        view = camera()
        assert p.inner_text('#zoomPct') == '195%'
        press('Control+z')
        assert camera() == view and save()['objects'] == bench[:1]
        press('Control+y')
        assert camera() == view and save()['objects'] == bench

        # Placement starts on the card, the mouse crosses the start sentence.
        click('#blank')
        click('#kitFilter')
        card = p.locator('#tiles [data-code="kit.shade"]').bounding_box()
        drag((card['x']+40, card['y']+45),(810,425))
        original = save()['objects']
        assert len(original)==1 and original[0]['code']=='kit.shade'
        assert 'street_furniture.bench' in search('벤치')
        click('#toggleProperties')
        click('#copy')
        mouse.click(810,425)
        assert p.is_visible('#obstacle') and p.is_visible('#cancelMove')
        press('Escape')
        assert save()['objects'] == original
        click('#copy')
        mouse.click(1000,615)
        both = save()
        assert len(both['objects'])==2 and both['objects'][0]==original[0]
        click('#splitGround')
        pieces = save()['objects']
        assert len(pieces)==5 and pieces[0]==original[0]
        click('#moveHere')
        mouse.click(735,615)
        edited = save()['objects']
        assert edited[1]['position']!=pieces[1]['position']
        assert edited[:1]+edited[2:]==pieces[:1]+pieces[2:]
        press('Control+z')
        press('Control+z')
        assert save()['objects']==both['objects']
        click('#blank')
        p.set_input_files('#sceneFile',dict(name='street.json',mimeType='application/json',
                                           buffer=json.dumps(both).encode()))
        p.wait_for_selector('#draw .unit',state='attached')
        assert save()['objects']==both['objects']

        # Place and detach every separable group, including the pre-existing stop.
        for code,count in [('bus',4),('tree',5),('metro',3),('bike',5),('taxi',5),('shade',4),
                           ('transit.bus_stop.assembly',4)]:
            key = code if '.' in code else 'kit.'+code
            click('#blank')
            click('#kitFilter')
            click(f'#tiles [data-code="{key}"]')
            press('r')
            mouse.click(*point(0,0))
            assert p.is_visible('#finishPick'), key
            click('#finishPick')
            assert p.is_visible('#splitGround'), key
            click('#splitGround')
            parts = save()['objects']
            assert len(parts) == count and len({x['instanceId'] for x in parts}) == count, key
            assert all('/' not in x['instanceId'] for x in parts)
            if key.startswith('transit.'):
                assert [x['position'][2] for x in parts] == [0,150,150,150]
            press('Control+z')
            assert [x['code'] for x in save()['objects']] == [key]

        # A crossing 100 mm off the manual ramp must keep the opposite bank.
        p.set_viewport_size(dict(width=1400,height=900))
        click('#blank')
        click('[data-shelf="road"]')
        click('#tiles [data-code="road.straight"]')
        assert p.get_attribute('#tiles [data-code="road.straight"]','aria-pressed') == 'true'
        drag(point(-7200,0),point(7200,0))
        click('[data-brush="sidewalk.paving"]')
        # The brush stays armed between the two strokes.
        for y in (5100,-5100):
            drag(point(-6000,y),point(6000,y))
        click('#categories [data-shelf="road"]')
        click('#tiles [data-brush="curb.ramp"]')
        mouse.click(*point(100,3600))
        choose('횡단보도 조합')
        mouse.click(*point(0,0))
        ramp, crossing = save()['objects'][-2:]
        assert ramp['code']=='curb.ramp' and crossing['code']=='crossing.assembly'
        assert ramp['position'][0]-crossing['position'][0]==100
        slopes = p.locator('#draw [data-ground=slope]').evaluate_all(
            'nodes=>nodes.map(n=>n.closest(".unit").dataset.id)')
        assert sorted(slopes)==sorted([ramp['instanceId'],crossing['instanceId']])
        # A bollard does not stand among the cars. In front of the crossing it is in the way, and the page says so.
        choose('볼라드')
        mouse.click(*point(0,0))
        aside = save()['objects']
        assert aside[-1]['code']=='street_furniture.bollard' and abs(aside[-1]['position'][1])>3600, aside[-1]
        press('Control+z')
        assert save()['objects']==aside[:-1] and p.is_hidden('#warning')
        mouse.click(*point(0,4300))
        blocked = save()['objects']
        assert len(blocked)==len(aside) and p.is_visible('#warning'), blocked[-1]
        view = camera()
        click('#warning')
        assert camera()!=view and p.is_visible('#highlight [data-conflict]')
        assert save()['objects']==blocked
        press('Delete')
        assert p.is_hidden('#warning') and save()['objects']==blocked[:-1]
        assert not errors, errors
        print('PASS',source,'· first use, search, drop, repeat taps, camera, copy, split, reopen, ramps, locate conflict')
    finally:
        p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for entry in sys.argv[1:] or ['index.html','Open-Urban-Atlas.html']:
            run(browser,entry)
        browser.close()
