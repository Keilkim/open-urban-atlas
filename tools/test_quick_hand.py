"""What a person met while trying the editor: quick releases, straight strokes, reasons that outlast
their cause, and work that seemed lost after a reload. Run after tools/build-web.mjs."""
from functools import partial
from threading import Thread
import sys

from playwright.sync_api import expect, sync_playwright
from test_web import WebServer, StaticFiles, DIST

SCENE = """async()=>{const [last]=await AtlasDrafts.list();return last?JSON.parse((await AtlasDrafts.read(last.id)).text):null}"""


class Server(StaticFiles):
    away = False

    def do_GET(self):
        if Server.away:
            self.close_connection = True
            return
        super().do_GET()


class Hand:
    def __init__(self, context, url):
        self.page = page = context.new_page()
        page.set_default_timeout(8000)
        self.errors = []
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.cdp = context.new_cdp_session(page)
        page.goto(url)

    def raw(self, kind, at, **more):
        self.cdp.send('Input.dispatchMouseEvent', dict(type=kind, x=at[0], y=at[1], **more))

    def drag(self, a, b, quick=False, silent=False):
        """quick: the browser tells of the open hand before it tells of the release. silent: it never tells of it."""
        mouse = self.page.mouse
        mouse.move(*a)
        mouse.down()
        mouse.move((a[0]+b[0])/2, (a[1]+b[1])/2, steps=4)
        mouse.move(*b, steps=4)
        if quick or silent:
            self.raw('mouseMoved', b, buttons=0)
        if silent:
            self.page.wait_for_timeout(250)
        mouse.up()
        self.page.wait_for_timeout(150)

    def scene(self):
        expect(self.page.locator('#saveStatus')).to_have_attribute('data-state', 'saved')
        return self.page.evaluate(SCENE)

    def roads(self):
        return [o for o in self.scene()['objects'] if o['code'].startswith('road.')]

    def blank(self, code):
        self.page.click('#blank')
        self.page.click(f'#tiles [data-code="{code}"]')


def strokes(hand):
    page = hand.page
    # A level pull across the screen runs at 45 degrees to the streets. It is still one straight street.
    for way in ({}, dict(quick=True), dict(silent=True)):
        hand.blank('road.straight')
        hand.drag((480, 330), (780, 330), **way)
        roads = hand.roads()
        assert len({o['rotation'] % 180 for o in roads}) == 1 and not any('corner' in o['code'] or 'turn' in o['code'] for o in roads), (way, roads)
        page.click('#undo')
        # With the direction held, up to the right.
        page.click('#turnPick')
        hand.drag((480, 500), (780, 330), **way)
        assert len(hand.roads()) == 1, (way, page.inner_text('#hint'))
        page.click('#undo')
    # The side of a lot stays where the hand let go of it.
    for way in ({}, dict(quick=True)):
        page.click('#blank')
        page.click('#tiles [data-brush=site]')
        hand.drag((560, 430), (760, 430))
        before = sorted(str(o['options']) + str(o['position']) for o in hand.scene()['objects'])
        page.click('#finishPick')
        grip = page.locator('#highlight [data-grip="plot"],#highlight [data-grip]').first.bounding_box()
        at = grip['x']+grip['width']/2, grip['y']+grip['height']/2
        middle = (660, 430)
        out = 1 if at[0] >= middle[0] else -1, 1 if at[1] >= middle[1] else -1
        hand.drag(at, (at[0]+out[0]*70, at[1]+out[1]*40), **way)
        assert sorted(str(o['options']) + str(o['position']) for o in hand.scene()['objects']) != before, (way, 'the lot kept its size')
    print('PASS · level strokes stay straight, quick and unreported releases keep streets and lots')


def reasons(hand):
    page = hand.page
    hand.blank('road.straight')
    hand.drag((480, 500), (780, 330))
    page.fill('#query', '정지선')
    page.locator('#tiles .tile', has_text='정지선').first.click()
    page.mouse.move(520, 300, steps=3)
    page.mouse.click(520, 300)
    expect(page.locator('#obstacle')).to_be_visible()
    # The red line stays with the thing after the press.
    page.wait_for_timeout(100)
    assert page.locator('#ghost.blocked .cross').count()
    page.mouse.move(630, 415, steps=4)
    page.wait_for_timeout(150)
    assert not page.locator('#ghost.blocked').count() and page.locator('#ghost .verdict').count(), 'the line does not fit its street'
    assert page.is_hidden('#obstacle'), page.inner_text('#obstacle')
    # The street that takes it glows green too. Pink next to red would read as a no.
    glow = page.evaluate("()=>[...document.querySelectorAll('#draw [data-aligned]')].map(n=>n.getAttribute('filter'))")
    assert glow and all('#0f9d58' in f and '#ff' not in f for f in glow), glow
    # What only stands on the ground shows that ground, and all of it with one line.
    page.click('#undo')
    page.fill('#query', '')
    page.click('#tiles [data-code="sidewalk.paving"]')
    hand.drag((560, 560), (860, 387))
    page.fill('#query', '벤치')
    page.locator('#tiles .tile', has_text='벤치').first.click()
    ground = "()=>{const n=document.querySelector('#carrier path');if(!n||!n.getClientRects().length)return null;const r=n.getBoundingClientRect();return [r.width,r.height]}"
    page.mouse.move(720, 462, steps=3)
    page.wait_for_timeout(120)
    walk = page.evaluate(ground)
    assert walk and page.locator('#carrier path').count() == 1 and walk[0] > 250, (walk, page.inner_text('#hint'))
    page.mouse.move(1000, 250, steps=3)
    page.wait_for_timeout(120)
    assert page.evaluate(ground) is None
    page.keyboard.press('Escape')
    assert page.evaluate(ground) is None
    print('PASS · the reason goes as soon as the thing fits, the ground below it has one green line')


def trees(hand):
    # Pressed on the street beside a tree, a second one goes along the same sidewalk until the leaves are clear.
    page = hand.page
    for name, clear in (('sapling', 2500), ('plane', 6800)):
        code = 'landscape.'+name
        hand.blank('road.straight')
        hand.drag((400, 560), (860, 295))
        page.click('#tiles [data-code="sidewalk.paving"]')
        hand.drag((480, 620), (940, 355))
        got = []
        for at in ((690, 490), (638, 460)):
            page.fill('#query', page.evaluate('c=>ATLAS.items[c].nameKo', code))
            page.wait_for_timeout(200)
            page.locator(f'#tiles [data-code="{code}"]').first.click()
            page.mouse.move(*at, steps=4)
            page.mouse.click(*at)
            page.wait_for_timeout(200)
            got = [o['position'] for o in hand.scene()['objects'] if o['code'] == code]
        assert len(got) == 2, (name, got, page.inner_text('#hint'))
        (x, y, z), (u, v, w) = got
        off = ((x-u)**2+(y-v)**2)**.5
        assert off >= clear and z == w > 0, (name, got, off)
        page.fill('#query', '')
    print('PASS · a tree that moves aside keeps its leaves clear and stays on the sidewalk')


def returning(context, url):
    hand = Hand(context, url+'/?map')
    page = hand.page
    page.click('#quickMap')
    expect(page.locator('#mapSize')).to_have_text('145 × 130 m')
    page.click('#mapBlocks')
    page.click('#mapApply')
    expect(page.locator('#mapCredit')).to_be_visible()
    page.click('#undo')
    expect(page.locator('#mapCredit')).to_be_hidden()
    page.click('#redo')
    expect(page.locator('#mapCredit')).to_be_visible()
    before = hand.scene()['objects']
    shop = next(i for i, o in enumerate(before) if o['code'].startswith('building.'))
    return hand, page, before, shop


def reloads(context, url):
    hand, page, before, shop = returning(context, url)
    # Any house: a storey more, and back again.
    box = page.locator('#canvas').bounding_box()
    raised = False
    for i in range(60):
        x, y = box['x']+box['width']*(.3+.4*(i % 10)/9), box['y']+box['height']*(.3+.35*(i//10)/5)
        page.mouse.click(x, y)
        if page.locator('#highlight [data-grip="floors"]').count():
            page.locator('#highlight [data-grip="floors"]').first.focus()
            page.keyboard.press('ArrowUp')
            page.wait_for_timeout(200)
            raised = hand.scene()['objects'] != before
            if raised:
                break
    assert raised, 'no house could be raised'
    page.click('#undo')
    assert hand.scene()['objects'] == before
    # Watch the first pictures after a reload: the example must never be among them.
    page.add_init_script("""window.seen=[];const look=()=>{const w=document.querySelector('#world'),t=document.querySelector('#sceneTitle');
      if(w&&t)seen.push([t.textContent,getComputedStyle(w).visibility,getComputedStyle(t).visibility]);if(seen.length<90)requestAnimationFrame(look)};requestAnimationFrame(look)""")
    page.reload()
    expect(page.locator('#mapCredit')).to_be_visible()
    shown = page.evaluate("seen.filter(([t,v,h])=>v==='visible'||h==='visible').map(([t])=>t)")
    assert '서울 사거리' not in shown, shown
    assert hand.scene()['objects'] == before
    # The server is away for one reload. The next one still knows the work.
    Server.away = True
    try:
        page.reload()
    except Exception:
        pass
    page.wait_for_timeout(200)
    Server.away = False
    page.reload()
    expect(page.locator('#mapCredit')).to_be_visible()
    assert hand.scene()['objects'] == before
    # So does the address typed again in the same tab.
    page.goto(url+'/')
    expect(page.locator('#mapCredit')).to_be_visible()
    # A new tab is a new visit. It says that there is work and opens it with one press.
    hand = Hand(context, url+'/')
    page = hand.page
    expect(page.locator('#resumeLast')).to_be_visible()
    assert page.is_hidden('#mapCredit') and page.is_hidden('#keepExample')
    page.click('#resumeLast')
    expect(page.locator('#mapCredit')).to_be_visible()
    expect(page.locator('#exampleNote')).to_be_hidden()
    assert hand.scene()['objects'] == before and len(page.evaluate('AtlasDrafts.list()')) == 1
    page = Hand(context, url+'/').page
    expect(page.locator('#resumeLast')).to_be_visible()
    page.click('#blank')
    expect(page.locator('#resumeLast')).to_be_hidden()
    assert not hand.errors, hand.errors
    print('PASS · reload after undo and redo, an error page in between, a new visit with the last work one press away')


if __name__ == '__main__':
    with WebServer(('127.0.0.1', 0), partial(Server, directory=str(DIST))) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        url = f'http://127.0.0.1:{server.server_port}'
        try:
            with sync_playwright() as pw:
                chrome = pw.chromium.launch(channel='chrome')
                parts = sys.argv[1:] or ['strokes', 'reasons', 'trees', 'reloads']
                for part in parts:
                    context = chrome.new_context(viewport=dict(width=1366, height=850))
                    if part == 'reloads':
                        reloads(context, url)
                    else:
                        hand = Hand(context, url+'/')
                        dict(strokes=strokes, reasons=reasons, trees=trees)[part](hand)
                        assert not hand.errors, hand.errors
                    context.close()
                chrome.close()
        finally:
            server.shutdown()
            worker.join()
