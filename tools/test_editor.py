"""Run local Chrome smoke tests against the file:// editor. Requires Python Playwright."""
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
import json
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

def run(browser, folder):
    page=browser.new_page(viewport={'width':1440, 'height':900},accept_downloads=True)
    page.set_default_timeout(7000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda msg: errors.append(msg.text) if msg.type=='error' else None)
    page.goto((ROOT/'index.html').as_uri())
    click=page.click
    # Things, not drawings: the forecourt of a house is a drawing of its own.
    count=lambda: page.locator('#draw .unit:not(:has(use[href$="-ground"]))').count()

    def export(kind):
        click('#save')
        with page.expect_download() as d:
            click('#'+kind+'Out')
        path=folder/('test.'+kind)
        d.value.save_as(path)
        return path

    kinds=page.evaluate("ATLAS.taxonomy.map(row=>row.kind)")
    views=kinds.count('asset')*4
    recipes=kinds.count('recipe')
    approved=page.evaluate("Object.keys(AtlasApproved).length")
    visible=page.evaluate("ATLAS.taxonomy.filter(({code})=>AtlasShelves.basic(code)).length")
    assert page.locator('#tiles .tile').count()==visible+approved
    assert not page.locator('#tiles [data-code="landscape.tree_support"]').count()
    assert page.locator('#tiles [data-code^="community."]').count()==approved
    assert page.evaluate("""async ()=>{
      const urls=Object.values(ATLAS.items).flatMap(m=>Object.values(m.views||{}).map(v=>v.url))
      for(let i=0;i<urls.length;i+=20){
        await Promise.all(urls.slice(i,i+20).map(async u=>{const img=new Image();img.src=u;await img.decode()}))
      }
      return urls.length
    }""")==views
    assert page.evaluate("""()=>{
      const recipes=Object.keys(ATLAS.items).filter(c=>ATLAS.items[c].recipeId)
      const good=recipes.every(c=>[45,135,225,315].every(v=>{
        const tmp=document.createElement('div')
        tmp.innerHTML=recipePreview(c,v)
        return tmp.querySelector('use,path')&&Array.from(tmp.querySelectorAll('use')).every(x=>document.querySelector(x.getAttribute('href')))
      }))
      return good ? recipes.length : -1
    }""")==recipes
    n=count()
    for v in [135,225,315,45]:
        click('#chooseView')
        click(f'#paletteDirections [data-angle="{v}"]')
        assert page.inner_text('#degrees')==str(v)+'°' and count()==n
    svg=export('svg')
    assert ElementTree.parse(svg).getroot().tag.endswith('svg')
    assert export('png').read_bytes().startswith(b'\x89PNG')
    original=json.loads(export('json').read_text())
    assert original['relations'] and original['publication']['status']=='draft'
    click('#blank')
    assert count()==0
    click('#undo')
    assert count()==n
    click('#redo')
    assert count()==0
    surface=page.locator('#canvas')
    viewport=surface.bounding_box()
    x,y=viewport['x']+viewport['width']/2, viewport['y']+viewport['height']/2
    # A crossing needs a road; the two banks supply tactile blocks and masts.
    click('#tiles [data-code="road.straight"]')
    page.mouse.click(x,y)
    click('#pointer')
    page.evaluate("pickAsset('sidewalk.paving')")
    click('#pickSettings')
    click('#widen')
    click('#widen')
    for side in (-5100,5100):
        pt=page.locator('#world').evaluate("""(n,y)=>{
            const p=new DOMPoint(-y*.8660254,y/2).matrixTransform(n.getScreenCTM())
            return [p.x,p.y]
        }""",side)
        page.mouse.click(*pt)
    click('#pointer')
    page.evaluate("pickAsset('crossing.assembly')")
    page.mouse.click(x,y)
    click('#pointer')
    original_count=count()
    page.mouse.click(x+15,y+9)
    click('#toggleProperties')
    if not page.is_visible('#widen'):
        bar=page.locator('#draw use[href*="zebra"]').first
        bar.evaluate("n=>n.closest('.unit').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}))")
    click('#widen')
    assert count()==original_count+2
    click('#signals')
    assert count()==original_count-2
    click('#undo')
    assert count()==original_count+2
    click('#undo')
    assert count()==original_count
    click('#blank')
    click('.tile[data-code="building.commercial"]')
    page.mouse.click(x,y)
    click('#pointer')
    page.mouse.move(x,y-85)
    page.mouse.down()
    page.mouse.move(x+55,y-105,steps=5)
    page.mouse.up()
    click('#rotate')
    click('#copy')
    assert count()==2
    click('#remove')
    assert count()==1
    item=export('json')
    saved=json.loads(item.read_text())
    assert saved['objects'][0]['rotation']==90
    assert saved['objects'][0]['position'][:2]!=[0,0]
    click('#blank')
    page.set_input_files('#sceneFile',item)
    page.wait_for_function('''document.querySelectorAll('#draw .unit:not(:has(use[href$="-ground"]))').length===1''')
    loaded=json.loads(export('json').read_text())
    assert loaded['objects']==saved['objects']
    saved['objects'][0]['sha256']='bad'
    item.write_text(json.dumps(saved))
    page.set_input_files('#sceneFile',item)
    page.wait_for_function("document.getElementById('hint').textContent.includes('다른 버전')")
    assert count()==1
    click('#more')
    click('#manage')
    for code in ('curb.straight.high','sidewalk.driveway'):
        page.fill('#ouam-q',code)
        click(f'.ouam-entry[data-code="{code}"]')
        assert not page.locator('[data-m=place]').count()
    page.fill('#ouam-q','curb.ramp')
    click('.ouam-entry[data-code="curb.ramp"]')
    assert page.is_enabled('[data-m=place]')
    click('[data-m=toggle]')
    with page.expect_download() as dl:
        click('[data-m=csv]')
    assert 'KR-DRAFT-CURB-RAMP' in Path(dl.value.path()).read_text(encoding='utf-8-sig')
    click('[data-m=labels]')
    page.wait_for_selector('#ual-dialog[open]')
    page.keyboard.press('Escape')
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth<=390')
    assert not errors,errors
    print(f'PASS · {views} views, {recipes} recipes, 4 camera angles, edit, undo/redo, JSON, SVG, PNG, sets, labels and mobile width')
    page.close()

if __name__=='__main__':
    with TemporaryDirectory() as path, sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True)
        run(browser,Path(path))
        browser.close()
