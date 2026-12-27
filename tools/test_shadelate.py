"""The web version fetches its pictures while a scene opens. Whatever comes late is lit and shaded like
the rest: once all is there the drawing is the same as if it had been there from the start. Needs dist/."""
import json
from functools import partial
from threading import Thread

from playwright.sync_api import sync_playwright
from test_map_controls import save
from test_mapimport import upload
from test_web import DIST, StaticFiles, WebServer

SCENE = """([empty,time])=>{
  const list=[],put=(id,code,x,y,options={})=>{const {version,sha256}=ATLAS.items[code];list.push({...Recipes.create(id,code,x,y,0,0,options),version,sha256})}
  put('high',AtlasLots.types.office.code,-14000,0,AtlasLots.preset('office',{frontage:'none',widthMm:12000,depthMm:20000,floors:9}))
  put('house','building.house',2000,-4000)
  put('car','vehicle.taxi',0,3000)
  put('tree','landscape.cherry',6000,5500)
  put('walker','people.wheelchair',-4000,6000)
  put('bench','street_furniture.bench',0,7500)
  return {...empty,...AtlasInks.preset('diagram'),view:45,objects:list,environment:{time,sunX:-60,sunY:-8,shadow:60,lamps:time?92:0,windows:time?88:0,tint:26}}
}"""
SHADED = "()=>[...draw.querySelectorAll(':scope>[data-id]')].filter(n=>n.querySelector('.wallshade path')).map(n=>n.dataset.id).sort()"
PENDING = "()=>document.querySelectorAll('[data-art-pending]').length"
# Numbers in the names of shared definitions depend on the order in which they were made.
DRAWN = "()=>[...draw.querySelectorAll(':scope>[data-id]')].map(n=>[n.dataset.id,n.getAttribute('transform'),[...n.querySelectorAll('*')].map(q=>[q.tagName,...['d','fill','opacity','stroke','style','transform','class'].map(k=>(q.getAttribute(k)||'').replace(/#[\\\\w-]+/g,'#'))].join('|')).join('\\\\n')].join('\\\\n'))"


def opened(chrome, base, time, slow):
    page, errors = chrome.new_page(viewport=dict(width=1320, height=860)), []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(base)
    page.wait_for_selector('#blank')
    page.click('#blank')
    data = json.dumps(page.evaluate(SCENE, [save(page), time])).encode()
    held = []
    if slow:
        names = set(page.evaluate("()=>Object.entries(AtlasArtFiles).filter(([c])=>!VIEWS[c]).map(([,f])=>f)"))
        page.route(lambda url: any(url.endswith(n.lstrip('./')) for n in names), lambda route: held.append(route))
    upload(page, '#sceneFile', 'late.json', data)
    page.wait_for_selector('#draw>[data-id=high]', state='attached')
    if slow:
        page.wait_for_timeout(500)
        first = page.evaluate(SHADED), page.evaluate(PENDING)
        # One after another they arrive, with nobody touching the page.
        while held:
            held.pop(0).continue_()
            page.wait_for_timeout(120)
    else:
        # Opened a second time, every picture is there from the start.
        first = None
        page.wait_for_function("()=>!document.querySelector('#draw [data-art-pending]')")
        page.click('#blank')
        page.wait_for_function("()=>!document.querySelector('#draw>[data-id=high]')")
        upload(page, '#sceneFile', 'late.json', data)
        page.wait_for_selector('#draw>[data-id=high]', state='attached')
        assert not page.evaluate(PENDING)
    page.wait_for_function("()=>!document.querySelector('#draw [data-art-pending]')")
    page.wait_for_timeout(500)
    result = first, page.evaluate(SHADED), page.evaluate(DRAWN)
    assert not errors, errors
    page.close()
    return result


if __name__ == '__main__':
    server = WebServer(('127.0.0.1', 0), partial(StaticFiles, directory=DIST))
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}/'
    try:
        with sync_playwright() as driver:
            chrome = driver.chromium.launch(channel='chrome')
            for time in (0, 100):
                (before, pending), shaded, late = opened(chrome, base, time, True)
                _, ready, drawn = opened(chrome, base, time, False)
                print('night' if time else 'day', 'while', pending, 'pictures are missing', before, 'then', shaded, flush=True)
                assert pending > 2 and len(before) < len(shaded), (pending, before)
                assert shaded == ready and len(shaded) >= 5, (shaded, ready)
                for a, b in zip(late, drawn):
                    assert a == b, (a.split('\n')[0], next(((p[:200], q[:200]) for p, q in zip(a.split('\n'), b.split('\n')) if p != q), (len(a), len(b))))
                assert len(late) == len(drawn)
            chrome.close()
    finally:
        server.shutdown()
    print('PASS · pictures that arrive late are lit and shaded like the rest, by day and at night')
