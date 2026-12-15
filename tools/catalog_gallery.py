"""Refresh scenes/catalog.png from index.html with Playwright and local Chrome."""
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'scenes' / 'catalog.png'

# The editor creates raw recipe symbols lazily. Capture the complete SVG
# library after generating all the previews, including any nested references.
COLLECT = """() => {
 const entries = ATLAS.taxonomy.map(({code, name_ko}) => {
   const item = ATLAS.items[code], recipe = !!item.recipeId
   const angle = code === 'street_furniture.shade' ? 315 :
                 code === 'transit.subway_stairs' ? 225 : 45
   const svg = recipe ? recipePreview(code,angle) :
     '<svg viewBox="'+item.views[angle].bounds.join(' ')+'">'+VIEWS[code][angle]+'</svg>'
   return {code, name:name_ko, recipe, svg}
 })
 if (new Set(entries.map(e=>e.code)).size !== Object.keys(ATLAS.items).length)
   throw Error('Taxonomy and asset list differ')
 return {entries, defs:document.getElementById('libraryArt').outerHTML, road:ATLAS.colors.roadFill}
}"""

PAGE = """<!doctype html>
<html lang="ko"><meta charset="utf-8"><style>
* { box-sizing:border-box }
body { margin:0; padding:24px; color:#163d36; background:#f6f9f6;
       font:500 13px/1.4 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif }
header { display:flex; align-items:baseline; gap:20px; padding:6px 4px 20px }
strong { font:700 15px Arial,sans-serif; color:#217761; letter-spacing:2px }
strong::before { content:''; display:inline-block; width:10px; height:10px; background:#efb141;
                 transform:rotate(45deg); margin-right:9px }
h1 { font-size:24px; margin:0; letter-spacing:-.7px }
aside { font-size:15px; color:#486960; margin-left:auto }
main { display:grid; grid-template-columns:repeat(9,minmax(0,1fr)); gap:7px }
figure { margin:0; padding:9px 6px 10px; border:1px solid #d9e5de; background:white;
         border-radius:7px; text-align:center; overflow:hidden }
figure svg { display:block; width:100%; height:94px; border-radius:5px }
figure.painted svg { background:var(--road); padding:4px }
figcaption { margin-top:8px; font-size:13.5px; font-weight:600; white-space:nowrap; letter-spacing:-.35px }
.recipe figcaption::before,aside span::before { content:''; display:inline-block; width:6px; height:6px;
    background:#2f9272; margin-right:5px; vertical-align:2px; border-radius:50% }
#symbols { position:absolute; top:0; left:0 }
</style>
<header><strong>OPEN URBAN ATLAS</strong><h1></h1><aside></aside></header>
<svg id="symbols" width="0" height="0"></svg>
<main></main>
</html>"""

RENDER = """async ({entries,defs,road}) => {
 document.getElementById('symbols').innerHTML = defs
 document.body.style.setProperty('--road',road)
 const recipes = entries.filter(e=>e.recipe).length
 document.querySelector('h1').textContent = '전체 에셋 '+entries.length+'종'
 document.querySelector('aside').innerHTML = '개별 도형 '+(entries.length-recipes)+'종　<span>조합 '+recipes+'종</span>'
 const gallery = document.querySelector('main')
 for (const {code,name,recipe,svg} of entries) {
   const frame = document.createElement('figure')
   if (recipe) frame.classList.add('recipe')
   if (code.startsWith('traffic_control.marking.') || ['crossing.zebra','crossing.assembly'].includes(code))
     frame.classList.add('painted')
   frame.innerHTML = svg+'<figcaption></figcaption>'
   frame.querySelector('figcaption').textContent = name
   gallery.append(frame)
 }
 await document.fonts.ready
 for (const frame of gallery.children) {
   const label = frame.querySelector('figcaption')
   if (label.scrollWidth > label.clientWidth || !frame.querySelector('svg').getBBox().width)
     throw Error('Missing graphic or clipped caption '+label.textContent)
   const references = frame.querySelectorAll('use')
   if (frame.classList.contains('recipe') && !references.length)
     throw Error('Missing recipe parts '+label.textContent)
   for (const use of references) {
     const key = use.getAttribute('href').slice(1)
     if (!document.getElementById(key) || !use.getBBox().width) throw Error('Unresolved symbol '+key)
   }
 }
 return entries.length+' assets, '+recipes+' recipes'
}"""


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        editor = browser.new_page()
        editor.goto((ROOT / 'index.html').as_uri())
        assets = editor.evaluate(COLLECT)
        editor.close()
        sheet = browser.new_page(viewport={'width': 1536, 'height': 900}, device_scale_factor=1.5)
        sheet.set_content(PAGE)
        summary = sheet.evaluate(RENDER, assets)
        sheet.screenshot(path=OUTPUT, full_page=True)
        browser.close()
    print(OUTPUT, summary)


if __name__ == '__main__':
    main()
