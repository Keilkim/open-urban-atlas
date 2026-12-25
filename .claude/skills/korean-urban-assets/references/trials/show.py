"""Draw one trial with the project's own drawing code and save pictures of it.

    python3 -B show.py entrance --project /path/to/the/project --out /tmp/pictures
    python3 -B show.py river --views 45,135,225,315
    python3 -B show.py river --views 75 --pitch 24           (turned and tilted freely)

Trials: river, boat, entrance, viaduct, underpass, station. Nothing is written into the
project: one line of app/editor.js is changed while the page loads, so that a trial can
add and cut what is drawn.
For day and night use the page itself: pictures saved here have no light.
"""
import argparse, base64, json
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
NEEDS = {'river': 'opening banks river', 'boat': 'opening banks boat-stream boat', 'entrance': 'opening banks entrance',
         'viaduct': 'raised viaduct', 'underpass': 'raised opening underpass', 'station': 'raised station'}
SORT = 'window.AtlasOpenings.sink(list,q=>flatProject(q,view)).sort('
HOOK = '(all=>window.AtlasSpike&&!preview?window.AtlasSpike(all,view,{flatProject,scene,Ink}):all)(' + SORT[:-6] + ').sort('

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('trial', choices=NEEDS)
ap.add_argument('--project', default='.')
ap.add_argument('--out', default='.')
ap.add_argument('--views', default='45,225')
ap.add_argument('--pitch', type=int, help='15 to 80, for a tilted view')
a = ap.parse_args()
project, out = Path(a.project).resolve(), Path(a.out).resolve()
editor = (project / 'app/editor.js').read_text()
assert editor.count(SORT) == 1, 'app/editor.js: the end of arrange() has changed, adapt SORT'
spec = json.loads((HERE / (a.trial + '.json')).read_text())
if 'with' in spec: spec['objects'] += json.loads((HERE / spec['with']).read_text())['objects']
with sync_playwright() as pw:
    chrome = pw.chromium.launch(channel='chrome', headless=True)
    page = chrome.new_page(viewport={'width': 1500, 'height': 1000})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/app/editor.js', lambda r: r.fulfill(body=editor.replace(SORT, HOOK), content_type='text/javascript'))
    page.goto((project / 'index.html').as_uri())
    for name in NEEDS[a.trial].split():
        page.evaluate((HERE / (name + '.js')).read_text())
    scene = page.evaluate('''spec=>({...ATLAS.scene,...AtlasInks.preset('diagram'),sceneId:'SC-LOCAL',view:45,
      objects:spec.objects.map(([id,code,x,y,r=0,z=0,o={}])=>{
        const {version,sha256}=ATLAS.items[code],type=AtlasLots.choice(code)
        return {...Recipes.create(id,code,x,y,r,z,type?{...AtlasLots.preset(type),...o}:o),version,sha256}
      })})''', spec)
    for angle in map(int, a.views.split(',')):
        # A scene keeps one of four views and an offset from it.
        scene['view'] = base = min((45, 135, 225, 315), key=lambda b: abs(angle - b))
        for key, value in (('viewOffsetDeg', angle - base), ('pitchDeg', a.pitch)):
            scene.pop(key, None)
            if value: scene[key] = value
        page.set_input_files('#sceneFile', {'name': 's.json', 'mimeType': 'application/json', 'buffer': json.dumps(scene).encode()})
        page.wait_for_timeout(900)
        notice = page.evaluate("document.getElementById('fileNotice').hidden?'':document.getElementById('fileNotice').textContent")
        assert not notice, notice
        data = page.evaluate('''async()=>{
          const draw=document.getElementById('draw'),defs=document.getElementById('libraryArt').innerHTML
          const b=draw.getBBox(),box=[b.x-600,b.y-600,b.width+1200,b.height+1200],w=1600,h=Math.round(w*box[3]/box[2])
          const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="'+box.join(' ')+'" width="'+w+'" height="'+h+
            '"><defs>'+defs+'</defs><rect x="'+box[0]+'" y="'+box[1]+'" width="100%" height="100%" fill="#fff"/>'+draw.innerHTML+'</svg>'
          const img=new Image();img.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));await img.decode()
          const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0)
          return c.toDataURL('image/png').split(',')[1]}''')
        out.mkdir(parents=True, exist_ok=True)
        file = out / f'{a.trial}_{angle:03d}{"_tilted" if a.pitch else ""}.png'
        file.write_bytes(base64.b64decode(data))
        print('saved', file)
    chrome.close()
if errors: raise SystemExit('page errors: ' + '; '.join(errors[:3]))
