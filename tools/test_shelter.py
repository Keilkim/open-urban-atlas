"""Check bus stop occlusion, glass, picking and export in the file:// editor."""
import base64
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(browser, entry):
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    page.set_default_timeout(7000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((ROOT / entry).as_uri())

    def load(rotation, mode, assembly):
        # Place the walker near the right end of the long wall. The original
        # whole-object depth order put the walker in front of the post at 135°.
        scene = page.evaluate("""([rotation,mode,assembly])=>{
            const item=(id,code,x,y,r,z)=>{
                const {version,sha256}=ATLAS.items[code]
                return {...Recipes.create(id,code,x,y,r,z),version,sha256}
            }
            const stop=item('stop','transit.bus_stop.'+(assembly?'assembly':'shelter'),0,0,rotation,0)
            const shelter=Recipes.expand(stop).parts.find(p=>p.code.endsWith('.shelter'))
            const rider=(id,x,y)=>{
                const [u,v,z]=Recipes.rot([x,y],rotation).map((n,i)=>n+shelter.position[i])
                return item(id,'people.walking',u,v,0,z)
            }
            const objects=[rider('rider',1500,100),stop]
            if(assembly)objects.push(rider('second',-1200,300),rider('outside',1500,1000))
            return {...ATLAS.scene,...AtlasInks.preset(mode),view:135,objects}
        }""", [rotation, mode, assembly])
        page.click('#blank')
        page.set_input_files('#sceneFile', {
            'name': 'stop.json', 'mimeType': 'application/json', 'buffer': json.dumps(scene).encode()
        })
        page.wait_for_selector('#draw [data-id="rider"]')
        return scene['objects']

    def export(kind):
        with page.expect_download() as download:
            page.click('#save')
            page.click('#'+kind+'Out')
        return download.value.path().read_bytes()

    def verify(angle, assembly):
        page.evaluate("""([angle,assembly])=>{
            const nodes=[...document.querySelectorAll('#draw > .unit')]
            const ref=u=>document.getElementById(u.getAttribute('href').slice(1))
            const face=name=>nodes.findIndex(n=>n.querySelector('use[href*="-shelter-'+angle+'-"][href$="-'+name+'"]'))
            const at=id=>nodes.findIndex(n=>n.dataset.id===id)
            const lo=face('rear'),hi=face('front'),open=angle===45||angle===315
            if(!(lo>=0&&lo<at('rider')&&at('rider')<hi))throw Error('Wrong passenger depth at '+angle)
            if(assembly&&(!(lo<at('second')&&at('second')<hi)||
                !(open?at('outside')>hi:at('outside')<lo)))throw Error('Wrong group order at '+angle)
            const parts=i=>[...ref(nodes[i].querySelector('use')).querySelectorAll('use')].map(n=>ref(n).id.split('-').at(-1)).join()
            if(parts(lo)!==(open?'far,back,bench':'far')||
               parts(hi)!==(open?'near,roof':'bench,back,near,roof'))throw Error('Wrong walls at '+angle)
            const glass=document.querySelectorAll('#libraryArt [id^="shape-transit-bus_stop-shelter-"][id$="-near"] polygon[opacity]')
            if(![...glass].some(g=>+g.getAttribute('opacity')>0&&+g.getAttribute('opacity')<1))throw Error('Opaque glass')
            for(const el of nodes){
                if(!el.getBBox().width)throw Error('Empty layer '+el.outerHTML.slice(0,160))
            }
        }""", [angle, assembly])

    try:
        for i, mode in enumerate(('diagram', 'original', 'mono', 'diagram')):
            rotation, assembly = i*90, i != 0
            objects = load(rotation, mode, assembly)
            for view in (135, 225, 315, 45):
                verify((view+rotation) % 360, assembly)
                page.click('#chooseView')
                page.click(f'#paletteDirections [data-angle="{(view + 90) % 360}"]')
            data = json.loads(export('json'))
            assert data['objects'] == objects and data['view'] == 135
            if assembly:
                continue

            page.evaluate("for(let i=0;i<5;i++)document.getElementById('increase').click()")
            point = page.locator('#draw [data-id="rider"]').evaluate("""n=>{
                const b=n.getBoundingClientRect()
                for(let y=b.top+5;y<b.bottom;y+=5)for(let x=b.left+5;x<b.right;x+=5){
                    const ids=document.elementsFromPoint(x,y).map(e=>e.closest('.unit')?.dataset.id).filter(Boolean)
                    if(ids[0]==='stop'&&ids[1]==='rider')return [x,y]
                }
            }""")
            assert point, 'A post or pane must cover the passenger'
            page.keyboard.down('Shift')
            page.mouse.click(*point)
            page.keyboard.up('Shift')
            if not page.is_visible('#inspector'):
                page.click('#toggleProperties')
            assert page.locator('#inspector > small').first.inner_text() == 'people.walking'
            page.click('#pointer')

            svg = ET.fromstring(export('svg'))
            ids = {e.get('id') for e in svg.iter() if e.get('id')}
            assert all(e.get('href')[1:] in ids for e in svg.iter() if e.tag.endswith('}use'))
            assert [e.get('data-id') for e in svg if e.get('class') == 'unit'] == ['stop','rider','stop']
            png = base64.b64encode(export('png')).decode()
            # Read the actual exported pixels. The gold outline should show
            # through the glazing and the dark frame should remain opaque.
            assert page.evaluate("""async data=>{
                const img=new Image()
                img.src='data:image/png;base64,'+data
                await img.decode()
                const c=document.createElement('canvas')
                c.width=c.height=500
                const ctx=c.getContext('2d')
                ctx.drawImage(img,0,0,500,500)
                const p=ctx.getImageData(0,0,500,500).data
                let frame=0,gold=0
                for(let i=0;i<p.length;i+=4){
                    if(p[i+3]<250)continue
                    if(p[i]<55&&p[i+1]<65&&p[i+2]<75)frame++
                    if(p[i]>p[i+2]+30&&p[i]>p[i+1]+6&&p[i]<230)gold++
                }
                return frame>2000&&gold>80
            }""", png)
        assert not errors, errors
        print('PASS ·', entry, '· 16 shelter views, passenger depth, exterior, glass, picking, JSON, SVG and PNG')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome', headless=True)
        try:
            check(chrome, 'index.html')
            if '--index' not in sys.argv:
                check(chrome, 'Open-Urban-Atlas.html')
        finally:
            chrome.close()
