"""Resize a surveyed walk by dragging to the visible edge on a slope."""
import json
from math import dist

from playwright.sync_api import expect, sync_playwright
from test_map_controls import save
from test_mapimport import ROOT, upload


def run(browser, url):
    p = browser.new_page(viewport=dict(width=1440, height=960), offline=url.startswith('file:'))
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    p.goto(url)
    grip = p.locator('#highlight [data-grip=walkWidthMm]')

    def ends():
        return grip.evaluate("""g=>{
          const line=g.previousElementSibling
          return [0,1].map(f=>{
            const p=line.getPointAtLength(f*line.getTotalLength()).matrixTransform(line.getScreenCTM())
            return [p.x,p.y]
          })
        }""")

    # The third and fourth cases cross a ridge 5 m south of the centreline.
    # A single tangent plane at the starting point cannot predict this drag.
    for view, slope in [(0, 30), (180, 30), (0, None), (60, None)]:
        data = p.evaluate("""([view,slope])=>{
          const bounds=[-18000,-15000,18000,15000]
          const terrain=slope===null?
            AtlasTerrain.parse('[[0,0],[0,0],[2,2],[0,0]]',bounds):
            AtlasTerrain.slope(bounds,slope,180)
          const road={kind:'road',points:[[-16000,0],[16000,0]],widthMm:4000,
            walks:{right:{walkWidthMm:1800,walkHeightMm:150}}}
          const offset=view%90-45
          return {...ATLAS.scene,...AtlasInks.preset('diagram'),objects:[],mapShapes:[road],
            view:view-offset,viewOffsetDeg:offset,terrain}
        }""", [view, slope])
        upload(p, '#sceneFile', 'hill.json', json.dumps(data).encode())
        expect(p.locator('#degrees')).to_have_text(f'{view}°')
        expect(p.locator('#draw [data-map-walk]')).to_have_count(1)

        def point(width):
            return p.locator('#world').evaluate("""(w,[terrain,view,width])=>{
              const [x,y]=AtlasTerrain.project(terrain,[0,2000+width,150],view)
              const p=new DOMPoint(x,y).matrixTransform(w.getScreenCTM())
              return [p.x,p.y]
            }""", [data['terrain'], view, width])

        p.mouse.click(*point(900))
        expect(grip).to_have_count(1)
        fixed, edge = ends()
        for before, after in [(1800, 4800), (4800, 2800)]:
            start, end = point(before), point(after)
            target = [c+b-a for a, b, c in zip(start, end, edge)]
            p.mouse.move(*edge)
            p.mouse.down()
            p.mouse.move(*target, steps=6)
            anchor, live = ends()
            assert dist(anchor, fixed) < .15 and dist(live, target) < 3, (view, slope, live, target)
            p.mouse.up()
            anchor, edge = ends()
            assert dist(anchor, fixed) < .15 and dist(live, edge) < .15
            row = save(p)['objects'][0]['options']
            walk = row['walks']['right']
            assert abs(walk['walkWidthMm']-after) <= 100, (view, slope, walk)
            assert walk['walkHeightMm'] == 150 and row['roadWidthMm'] == 4000
    assert not errors, errors
    p.close()
    print('PASS · uphill and downhill walk drags, sampled ridge, fixed kerb and oblique camera')


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        try:
            run(chrome, (ROOT / 'index.html').as_uri())
        finally:
            chrome.close()
