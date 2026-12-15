"""Render scenes/avenue.png from the current offline catalogue with Playwright and Chrome."""
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'scenes' / 'avenue.png'

# Choose an informative projection for each object. The tree row uses a
# common mm-to-pixel scale. Small fixtures have individual display sizes.
GROUPS = [
    ('가로수', [
        ('landscape.zelkova', 135, 0),
        ('landscape.ginkgo', 45, 0),
        ('landscape.plane', 315, 0),
        ('landscape.cherry', 315, 0),
        ('landscape.sapling', 45, 0),
    ]),
    ('녹지와 쉼터', [
        ('landscape.tree_guard', 45, 142),
        ('landscape.green_strip', 225, 254),
        ('street_furniture.shade', 315, 202),
    ]),
    ('지하철 시설', [
        ('transit.subway_vent', 135, 174),
        ('transit.subway_stairs', 225, 184),
        ('transit.subway_elevator', 45, 250),
    ]),
]

PAGE = """<!doctype html>
<html lang="ko"><meta charset="utf-8"><style>
* { box-sizing:border-box }
body { margin:0; padding:49px 62px 35px; background:#fafbf7; color:#153f38;
       font:16px/1.45 -apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif }
header,footer { display:flex; justify-content:space-between; align-items:flex-end }
header { padding-bottom:24px; border-bottom:2px solid #1e594c }
header strong { font:700 15px Arial,sans-serif; letter-spacing:2.5px; color:#217761 }
header strong::before { content:''; display:inline-block; width:11px; height:11px;
                        margin-right:9px; background:#efb141; transform:rotate(45deg) }
h1 { font-size:46px; line-height:1.12; letter-spacing:-1.6px; margin:13px 0 0 }
aside { text-align:right; color:#507167; font-weight:500 }
aside b { display:block; color:#174f42; font-size:21px; margin-bottom:6px }
main { display:grid; grid-template-columns:.93fr 1.07fr; column-gap:42px }
section { padding:21px 0 31px; border-top:1px solid #a4bbb0 }
section:first-child { grid-column:span 2; border:0 }
h2 { font-size:23px; margin:0; display:flex; align-items:center; gap:12px }
h2 span { color:#398b72; font:600 17px Arial,sans-serif; letter-spacing:1px }
.row { display:grid; grid-auto-columns:minmax(0,1fr); grid-auto-flow:column; gap:18px }
figure { margin:0; text-align:center; align-self:end }
.art { height:267px; display:flex; align-items:flex-end; justify-content:center }
section:first-child .art { height:300px }
svg { display:block; width:100%; overflow:visible }
figcaption { margin-top:17px; color:#173f38; font-size:20px; font-weight:700; letter-spacing:-.3px }
figcaption small { display:block; color:#577168; margin-top:6px; letter-spacing:.35px;
                   font:500 15px/1.3 -apple-system,sans-serif; font-variant-numeric:tabular-nums }
footer { padding-top:17px; border-top:1px solid #a4bbb0; font-size:15px; color:#60796f }
</style>
<header>
  <div><strong>OPEN URBAN ATLAS</strong><h1>가로수와 거리 시설</h1></div>
  <aside><b>도시 에셋 11종 · 원본 배색</b>설계 치수　폭 × 깊이 × 높이 (m)</aside>
</header>
<main></main>
<footer><span>가로수 다섯 종은 같은 축척으로, 아래 시설은 세부가 보이도록 크기를 맞췄습니다.</span>
<span>편집기 시점　45° · 135° · 225° · 315°</span></footer>
</html>"""

RENDER = """async groups => {
 const seen = new Set()
 for (const [i, [title, items]] of groups.entries()) {
   const section = document.createElement('section')
   section.innerHTML = '<h2><span>0'+(i+1)+'</span>'+title+'</h2><div class="row"></div>'
   document.querySelector('main').append(section)
   for (const [code, angle, displayHeight] of items) {
     if (seen.has(code)) throw Error('Duplicate gallery entry '+code)
     seen.add(code)
     const item = ATLAS.items[code], bounds = item.views[angle].bounds
     const figure = document.createElement('figure')
     const height = displayHeight || bounds[3]*.033
     figure.innerHTML = '<div class="art"><svg viewBox="'+bounds.join(' ')+
       '" preserveAspectRatio="xMidYMax meet" height="'+height+'">'+VIEWS[code][angle]+
       '</svg></div><figcaption></figcaption>'
     const label = figure.querySelector('figcaption'), size = document.createElement('small')
     label.textContent = item.nameKo
     size.textContent = item.design.dimensions.map(mm=>mm/1000).join(' × ')
     label.append(size)
     section.querySelector('.row').append(figure)
   }
 }
 if (seen.size !== AtlasAvenue.codes.length || !AtlasAvenue.codes.every(code=>seen.has(code)))
   throw Error('Gallery and editor asset lists differ')
 await document.fonts.ready
 for (const art of document.querySelectorAll('.art')) {
   const svg = art.firstElementChild
   if (!svg.querySelector('polygon') || svg.clientHeight > art.clientHeight)
     throw Error('Missing or clipped artwork')
 }
}"""


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 1600, 'height': 900}, device_scale_factor=1.5)
        page.set_content(PAGE)
        for module in ['catalog', 'views', 'avenue']:
            page.add_script_tag(path=ROOT / 'app' / (module + '.js'))
        page.evaluate(RENDER, GROUPS)
        page.screenshot(path=OUTPUT, full_page=True)
        browser.close()
    print(OUTPUT)


if __name__ == '__main__':
    main()
