"""A drawing with many things is shown as plain solids while the view turns and while its light
changes: at the same places, in the same colours, on level ground, on a slope and with raised lots."""
import base64
import json

from playwright.sync_api import sync_playwright
from test_free_orbit import View
from test_map_controls import save
from test_mapimport import ROOT, upload

DAY = dict(time=0, sunX=-37, sunY=9, shadow=23, lamps=0, windows=0, tint=26)
NIGHT = dict(time=100, sunX=-38, sunY=26, shadow=20, lamps=92, windows=88, tint=24)
# Two streets, lots with houses beside them and rows of trees, lamps, cars and people.
TOWN = """terrain=>{
  const R=Recipes,L=AtlasLots,list=[]
  const put=(id,code,x,y,rot=0,options={})=>list.push(R.create(id,code,x,y,rot,0,options))
  for(const [k,x] of [[0,-18000],[1,18000]]){
    for(let j=0;j<6;j++)put('road'+k+j,'road.straight',x,j*12000-30000,90,{lengthMm:12000})
    for(let j=0;j<4;j++){
      const y=j*15000-24000,kind=['retail','office','piloti','apartment'][(j+k)%4]
      put('lot'+k+j,'sidewalk.paving',x+13000,y,0,{site:true,lengthMm:12000,walkWidthMm:14000,walkHeightMm:0,pavingGroup:'lot'+k+j})
      put('house'+k+j,L.types[kind].code,x+13000,y,270,L.preset(kind))
    }
    for(let j=0;j<24;j++)for(const s of [-1,1])put('tree'+(s<0?'a':'b')+k+'-'+j,j%6?'landscape.tree':'street_furniture.streetlight',x+s*5000,j*2900-34000,s>0?90:270)
    for(let j=0;j<8;j++)put('car'+k+j,'vehicle.car',x+(j%2?1700:-1700),j*8000-28000,j%2?90:270)
    for(let j=0;j<12;j++)put('person'+k+j,'people.walking',x+(j%2?6300:-6300),j*5000-27000)
  }
  const objects=list.map(o=>({...o,version:ATLAS.items[o.code].version,sha256:ATLAS.items[o.code].sha256}))
  return {...ATLAS.scene,...AtlasInks.preset('original'),view:45,objects,...terrain?{terrain:eval(terrain)}:{}}
}"""
BOUNDS = '[-42000,-44000,46000,44000]'
GROUND = {
    'level': None,
    'slope': f'AtlasTerrain.slope({BOUNDS},12,30)',
    'raised': None,
}
# The heights of the four lots beside each street, with their houses on top.
RAISED = [1500, 3000, 2500, 4000]
# Far apart, so that none stands before another: place and height.
TOWERS = dict(lotte_world_tower=(-150000, -150000, 555000), trade_tower=(150000, -150000, 228000), building_63=(0, 170000, 249000))
# Buildings that somebody made from pictures, each from the front and from the side: bricks with lit
# windows and two lamps, a gabled one with pictured sides, and a gate with a lamp of its own colour.
OWN = """()=>{
  const R=Recipes,list=[],panes=(nx,ny,[x,y,u,v],s,color,lit)=>Array.from({length:nx*ny},(_,i)=>{
    const w=(u-x)/nx,h=(v-y)/ny
    return {x:x+(i%nx+(1-s)/2)*w,y:y+(Math.floor(i/nx)+(1-s)/2)*h,w:w*s,h:h*s,color,...(lit&&{lit})}
  })
  const wall=[.04,.05,.96,.78],drawings={
    'drawing.1':{nameKo:'벽돌 건물',kind:'building',profile:[[0,0],[1,0],[1,1],[0,1]],widthMm:12400,depthMm:9300,heightMm:16200,color:'#b8654a',
      details:[...panes(4,5,wall,.78,'#5d3527'),...panes(4,5,wall,.6,'#cfe3ea',true),{x:.1,y:.84,w:.35,h:.15,color:'#3d2a20',lit:true},
        {x:.5,y:.8,w:.45,h:.05,color:'#e9c04e',lit:'#ffd76a'}],lights:[[.2,.8],[.8,.8]]},
    'drawing.2':{nameKo:'박공집',kind:'building',profile:[[0,.3],[.5,0],[1,.3],[1,1],[0,1]],widthMm:9800,depthMm:12500,heightMm:9000,color:'#e8d8b4',
      details:[...panes(3,1,[.05,.4,.95,.62],.6,'#6f93a6',true),{x:.4,y:.72,w:.2,h:.28,color:'#7a4c2c'}],
      faces:{top:{color:'#7d4a3a',details:[{x:.1,y:.3,w:.1,h:.2,color:'#2f3e4a'}]},back:{color:'#d9c391',details:panes(2,1,[.1,.45,.9,.8],.6,'#466a7d')},
        left:{color:'#e2cfa6',details:panes(3,1,[.1,.5,.9,.8],.6,'#6f93a6',true)},right:{color:'#e2cfa6',details:panes(3,1,[.1,.5,.9,.8],.6,'#6f93a6',true)}}},
    'drawing.3':{nameKo:'문 건물',kind:'building',profile:[[0,0],[1,0],[1,1],[.72,1],[.72,.55],[.28,.55],[.28,1],[0,1]],widthMm:20000,depthMm:6000,heightMm:13000,color:'#9fb7a4',
      details:panes(8,2,[.03,.06,.97,.5],.6,'#35525a',true),lights:[[.5,.53]],lightSettings:[{color:'#7fd4ff',intensity:150}]}}
  Object.keys(drawings).forEach((code,k)=>[0,90].forEach((turn,j)=>
    list.push(R.create('own'+k+j,code,k*26000-26000,j*32000-16000,turn,0,AtlasFacility.placement(drawings[code])))))
  for(let i=0;i<150;i++){
    const {version,sha256}=ATLAS.items['landscape.tree']
    list.push({...R.create('tree'+i,'landscape.tree',i%75*1300-48000,i<75?-42000:42000),version,sha256})
  }
  return {...ATLAS.scene,...AtlasInks.preset('original'),view:45,objects:list,drawings}
}"""
SHOWN = "()=>[!document.getElementById('masses')?.hidden,draw.querySelectorAll(':scope>[data-id^=tree]').length]"
# What a grid of points of the window shows: the piece of ground there, whatever stands on it,
# and whether something stands there or the side of a cut slope is seen. While the view turns
# those are painted on a sheet above the page.
GRID = """()=>{
  const b=canvas.getBoundingClientRect(),sheet=document.getElementById('masses'),k=sheet.width/b.width,out=[]
  const seen=sheet.hidden?null:sheet.getContext('2d',{willReadFrequently:true}).getImageData(0,0,sheet.width,sheet.height)
  const sides=[...draw.querySelectorAll('[data-terrain]>path')].filter(n=>['#ddd9c9','#c8c8b9'].includes(n.getAttribute('fill')))
  const cut=(x,y)=>sides.some(n=>n.isPointInFill(new DOMPoint(x,y).matrixTransform(n.getScreenCTM().inverse())))
  for(let i=1;i<48;i++)for(let j=1;j<36;j++){
    const x=b.x+b.width*i/48,y=b.y+b.height*j/36,all=document.elementsFromPoint(x,y)
    const flat=all.find(n=>n.closest('#draw>[data-flat]'))
    const stands=seen?seen.data[(Math.round((y-b.y)*k)*seen.width+Math.round((x-b.x)*k))*4+3]>0:
      !!all[0].closest('#draw>.unit:not([data-flat])')||cut(x,y)
    if(all.includes(canvas))out.push([Math.round(x),Math.round(y),flat?flat.closest('[data-id]').dataset.id:'',stands])
  }
  return out
}"""
FREE = "points=>points.map(([x,y])=>{const n=document.elementFromPoint(x,y).closest('#draw>[data-id]');return !!n&&n.dataset.id.startsWith('lot')})"
DRAWN = """()=>[...draw.children].map(n=>[n.dataset.id||'',...['transform','class','display','fill'].map(k=>n.getAttribute(k)||''),n.innerHTML].join('|'))"""


def pixels(page, points):
    """The colours on the screen."""
    return page.evaluate("""async ([png,points])=>{
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode()
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height
      const ctx=c.getContext('2d',{willReadFrequently:true}),k=img.width/innerWidth;ctx.drawImage(img,0,0)
      return points.map(([x,y])=>[...ctx.getImageData(Math.round(x*k),Math.round(y*k),1,1).data].slice(0,3))
    }""", [base64.b64encode(page.screenshot()).decode(), [list(p) for p in points]])


class Town(View):
    def town(self, ground, environment):
        p = self.page
        data = p.evaluate(TOWN, GROUND[ground])
        for o in data['objects'] if ground == 'raised' else ():
            high = RAISED[int(o['instanceId'][-1])] if o['instanceId'].startswith(('lot', 'house')) else 0
            if 'site' in o['options']:
                o['options']['walkHeightMm'] = high
            elif high:
                o['position'][2] = high
        if environment:
            data['environment'] = environment
        upload(p, '#sceneFile', 'town.json', json.dumps(data).encode())
        p.wait_for_function("n=>draw.querySelectorAll(':scope>.unit').length>=n", arg=len(data['objects']))
        self.settled()
        assert p.evaluate(SHOWN) == [False, 96] and len(data['objects']) > 150
        return data

    def lots(self):
        """Places on the tops of the raised lots and on the walls between them."""
        return [self.pixel(x + 13000 + dx, y * 15000 - 24000 + dy, z) for x in (-18000, 18000) for y, high in enumerate(RAISED)
                for dx in (-5300, 5300) for dy, z in ((-6300, high), (6300, high), (7000, high / 2), (-7000, high / 2))]

    def settled(self):
        self.page.wait_for_function("()=>document.getElementById('masses').hidden&&!canvas.classList.contains('orbiting')")
        self.page.wait_for_timeout(120)

    def fresh(self):
        """The drawing is what the same file shows when it is opened."""
        p = self.page
        now, scene = p.evaluate(DRAWN), save(p)
        upload(p, '#sceneFile', 'again.json', json.dumps(scene).encode())
        self.settled()
        again = p.evaluate(DRAWN)
        assert len(now) == len(again), (len(now), len(again))
        for a, b in zip(now, again):
            assert a == b, (a[:300], b[:300])


def turning(browser, url):
    """The ground lies where it is drawn after the release, and the houses stand on it."""
    v = Town(browser, url)
    p = v.page
    p.click('#turnSnap')
    if p.is_visible('#closeLight'):
        p.click('#closeLight')
    # 25 px are 9 degrees, and a long pull up or down ends at the steepest or the flattest view. A file keeps whole degrees.
    for ground, environment, dx, dy in (('level', DAY, 75, -400), ('slope', None, -100, 0), ('level', NIGHT, -75, 400), ('slope', DAY, 125, 0),
                                        ('raised', DAY, 75, -120), ('raised', NIGHT, -100, 0)):
        scene = v.town(ground, environment)
        v.turn(dx, dy, 'right', (690, 400), release=False)
        p.wait_for_timeout(120)
        assert p.evaluate(SHOWN) == [True, 0], ground
        held, before = v.camera(), p.evaluate(GRID)
        assert len({q[2] for q in before}) > (5 if ground == 'raised' else 15), (ground, 'the streets and lots stay on the screen')
        colours = pixels(p, before)
        lots = v.lots() if ground == 'raised' else []
        tops = pixels(p, lots)
        p.mouse.up(button='right')
        v.settled()
        assert v.camera() == held and p.evaluate(SHOWN) == [False, 96]
        after = p.evaluate(GRID)
        assert [q[:2] for q in before] == [q[:2] for q in after]
        rows = list(zip(before, after, colours, pixels(p, after)))
        # The same street lies under the same pixel, and the houses reach as high as they do.
        lies = [(a, b) for a, b, *_ in rows if a[2] != b[2]]
        stands = [(a, b) for a, b, *_ in rows if a[3] != b[3]]
        assert len(lies) < len(rows) * .005 and len(stands) < len(rows) * .05, (ground, len(rows), len(lies), len(stands), lies[:9])
        # Bare ground has its colour, with the shadows and pools of light on it.
        bare = [(a, c, d) for a, b, c, d in rows if not a[3] and not b[3]]
        off = [q for q in bare if max(abs(i - j) for i, j in zip(*q[1:])) > 14]
        assert len(bare) > 400 and len(off) < len(bare) * .04, (ground, len(bare), len(off), off[:9])
        # So have the tops and the walls of raised lots, wherever nothing stands before them.
        free = [q for q in zip(lots, tops, pixels(p, lots), p.evaluate(FREE, lots)) if q[3]]
        other = [q for q in free if max(abs(i - j) for i, j in zip(*q[1:3])) > 14]
        assert (len(free) > 15 or not lots) and len(other) <= len(free) * .1, (len(free), other)
        print('  ', ground, 'of', len(rows), 'points', len(lies), 'other ground,', len(stands), 'other outline,', len(off), 'of', len(bare), 'other colour', flush=True)
        v.sound()
        v.fresh()
    v.close()


def lighting(browser, url):
    """Another hour and another brightness show at once in their own colours."""
    v = Town(browser, url)
    p = v.page
    for ground in GROUND:
        v.town(ground, DAY)
        ring = p.locator('#lightHours i').bounding_box()
        strip = p.locator('#lightHours').bounding_box()
        x, y = ring['x'] + ring['width'] / 2, ring['y'] + ring['height'] / 2
        road = "()=>['asphalt','edge-left'].map(k=>getComputedStyle(draw.querySelector(':scope>[data-flat] [data-ground=\"'+k+'\"]')).fill).concat(getComputedStyle(canvas).backgroundColor)"
        colours = [p.evaluate(road)]
        p.mouse.move(x, y)
        p.mouse.down()
        for k in (.4, .7, 1):
            p.mouse.move(x + (strip['x'] + strip['width'] - 16 - x) * k, y, steps=3)
            p.wait_for_timeout(60)
            assert p.evaluate(SHOWN) == [True, 0], (ground, k)
            colours.append(p.evaluate(road))
        assert len({c[0] for c in colours}) == 4, colours
        p.mouse.up()
        v.settled()
        assert p.evaluate(SHOWN) == [False, 96] and p.evaluate(road) == colours[-1]
        night = save(p)['environment']
        assert night['time'] > 80 and night['lamps'] > 50
        b = p.locator('#light-brightness').bounding_box()
        p.mouse.move(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
        p.mouse.down()
        p.mouse.move(b['x'] + b['width'] - 12, b['y'] + b['height'] / 2, steps=5)
        p.wait_for_timeout(60)
        brighter = p.evaluate(road)
        assert p.evaluate(SHOWN) == [True, 0] and brighter != colours[-1]
        p.mouse.up()
        v.settled()
        assert p.evaluate(road) == brighter and save(p)['environment']['brightness'] > 80
        # One pull is one step back.
        p.click('#undo')
        assert save(p)['environment'] == night
        p.click('#undo')
        assert save(p)['environment'] == DAY and p.evaluate(road) == colours[0]
        p.click('#redo')
        v.settled()
        v.fresh()
    v.close()


def landmarks(browser, url):
    """A landmark keeps its shape and its colours, and at night its lit floors."""
    v = Town(browser, url)
    p = v.page
    p.click('#turnSnap')
    if p.is_visible('#closeLight'):
        p.click('#closeLight')
    trees = [['tree%d' % i, 'landscape.tree', i % 40 * 4000 - 80000, i // 40 * 12000 - 18000] for i in range(160)]
    for mode, environment in (('original', DAY), ('original', NIGHT), ('diagram', None)):
        look = p.evaluate('mode=>AtlasInks.preset(mode)', mode)
        if environment:
            look['environment'] = environment
        v.load(*trees, *[[k, 'landmark.' + k, x, y] for k, (x, y, _) in TOWERS.items()], **look)
        v.turn(-100, 60, 'right', (690, 400), release=False)
        p.wait_for_timeout(120)
        assert not p.evaluate("()=>document.getElementById('masses').hidden"), mode
        before, points = p.evaluate(GRID), []
        for k, (x, y, high) in TOWERS.items():
            for u, w in v.spots([[x, y, high * i / 60] for i in range(12, 52)]):
                points += [[k, u + d, w] for d in (-9, -4, 4, 9)]
        colours = pixels(p, [q[1:] for q in points])
        p.mouse.up(button='right')
        v.settled()
        after = p.evaluate(GRID)
        stands = [(a, b) for a, b in zip(before, after) if a[3] != b[3]]
        assert len(stands) < len(before) * .02, (mode, stands[:9])
        shown = pixels(p, [q[1:] for q in points])
        for k in TOWERS:
            held, free = ([sum(c[i] for q, c in zip(points, colour) if q[0] == k) / 160 for i in range(3)] for colour in (colours, shown))
            assert max(abs(a - b) for a, b in zip(held, free)) < 35, (mode, k, held, free)
        v.sound()
    v.close()


def own_buildings(browser, url):
    """A building of one's own looks the same while the view turns: shape, colours, lit windows and lamps."""
    v = Town(browser, url)
    p = v.page
    p.click('#turnSnap')
    if p.is_visible('#closeLight'):
        p.click('#closeLight')
    data = p.evaluate(OWN)
    houses = [o for o in data['objects'] if o['instanceId'].startswith('own')]
    for environment in (DAY, NIGHT):
        upload(p, '#sceneFile', 'own.json', json.dumps({**data, 'environment': environment}).encode())
        p.wait_for_function("()=>draw.querySelectorAll(':scope>[data-id^=own]').length===6")
        v.settled()
        shining = []
        for dx, dy in ((-150, 60), (500, -40)):
            v.turn(dx, dy, 'right', (690, 400), release=False)
            p.wait_for_timeout(120)
            assert not p.evaluate("()=>document.getElementById('masses').hidden")
            points, lamps = [], []
            for o in houses:
                (x, y, _), size = o['position'], o['options']
                w, d, h = size['widthMm'] / 2, size['depthMm'] / 2, size['heightMm']
                def at(u, q, z):
                    return v.pixel(x + (u if o['rotation'] == 0 else -q), y + (q if o['rotation'] == 0 else u), z)
                ring = [at(u, q, z) for u in (-w, w) for q in (-d, d) for z in (0, h)]
                (l, r), (t, b) = ([min(q[i] for q in ring), max(q[i] for q in ring)] for i in (0, 1))
                points += [[o['instanceId'], l + (r - l) * i / 31, t + (b - t) * j / 31] for i in range(1, 31) for j in range(1, 31)]
                for (u, q), own in zip(data['drawings'][o['code']].get('lights', []), 'ab'):
                    lamps.append([o['instanceId'] + own, *at((2 * u - 1) * w, d, h * (1 - q))])
            points, lamps = (p.evaluate("list=>list.filter(([id,x,y])=>document.elementFromPoint(x,y)?.closest('#canvas'))", some) for some in (points, lamps))
            held = pixels(p, [q[1:] for q in points + lamps])
            # A lamp is a few pixels wide and the view may rest one pixel further: its brightest point counts.
            around = pixels(p, [[x + i, y + j] for _, x, y in lamps for i in range(-2, 3) for j in range(-2, 3)])
            glow = [max(map(sum, around[k * 25:k * 25 + 25])) for k in range(len(lamps))]
            p.mouse.up(button='right')
            v.settled()
            free = pixels(p, [q[1:] for q in points + lamps])
            for o in houses:
                pairs = [(a, b) for q, a, b in zip(points, held, free) if q[0] == o['instanceId']]
                off = sum(max(abs(m - n) for m, n in zip(a, b)) > 40 for a, b in pairs)
                assert off < len(pairs) * .04, (environment['time'], dx, o['instanceId'], off, len(pairs))
            for q, a, b, light in zip(lamps, held[len(points):], free[len(points):], glow):
                assert max(abs(m - n) for m, n in zip(a, b)) < 60, (environment['time'], dx, q, a, b)
                shining += [q[0]] * (light > 650)
        # A lamp is on at night, and only seen from the side that it hangs on.
        assert len(set(shining)) >= 4 and len(shining) == len(set(shining)) if environment['lamps'] else not shining, shining
        v.sound()
    v.close()


def houses_and_bridges(browser, url):
    """Villas with their stairs, shops with their awnings and footbridges with their rails do not jump on release."""
    v = Town(browser, url)
    p = v.page
    p.click('#turnSnap')
    if p.is_visible('#closeLight'):
        p.click('#closeLight')
    street = dict(lengthMm=60000, roadWidthMm=13200)
    kinds = ['piloti', 'retail', 'apartment', 'piloti']
    data = p.evaluate("""([kinds,street])=>{
      const R=Recipes,L=AtlasLots,list=[R.create('road','road.straight',0,0,0,0,street)]
      kinds.forEach((kind,i)=>list.push(R.create(kind+i,L.types[kind].code,i*26000-39000,-24000,0,0,L.preset(kind))))
      for(const [i,x] of [-15000,15000].entries())
        list.push(R.create('bridge'+i,'crossing.footbridge',x,0,0,0,{widthMm:3000,roadWidthMm:13200,stairWidthMm:1900,stairA:'right',stairB:'right'}))
      list.push(R.create('lift0','crossing.footbridge',0,46000,0,0,{widthMm:3000,roadWidthMm:7200,stairWidthMm:1900,stairA:'right',stairB:'right',lift:true,liftA:true,liftB:true}))
      for(let i=0;i<150;i++)list.push(R.create('tree'+i,'landscape.tree',i%75*1300-48000,i<75?-44000:26000))
      return {...ATLAS.scene,...AtlasInks.preset('diagram'),view:45,objects:list.map(o=>({...o,version:ATLAS.items[o.code].version,sha256:ATLAS.items[o.code].sha256}))}
    }""", [kinds, street])
    sizes = {'piloti': (7600, 6000, 12000), 'retail': (8000, 6000, 7500), 'apartment': (20600, 9900, 35400)}
    for mode, environment in (('diagram', None), ('original', DAY), ('original', NIGHT)):
        data.update(p.evaluate('mode=>AtlasInks.preset(mode)', mode))
        data['environment'] = environment
        upload(p, '#sceneFile', 'houses.json', json.dumps({k: q for k, q in data.items() if q is not None}).encode())
        p.wait_for_function("()=>draw.querySelectorAll(':scope>[data-id^=tree]').length===150")
        v.settled()
        for dx, dy in ((-150, 40), (330, -30)):
            v.turn(dx, dy, 'right', (690, 400), release=False)
            p.wait_for_timeout(120)
            assert not p.evaluate("()=>document.getElementById('masses').hidden")
            names, places = [], []
            for o in data['objects']:
                kind, (x, y, _) = o['instanceId'][:-1], o['position']
                if kind in sizes:
                    w, d, h = sizes[kind]
                    # The walls that are seen, and a little of the roof.
                    side = 1 if v.pixel(x, y + 1000)[1] > v.pixel(x, y)[1] else -1
                    places += [[x + w * (a / 24 - .5), y + side * d / 2, h * z / 24] for a in range(1, 24) for z in range(1, 24)]
                elif kind == 'bridge':
                    places += [[x + a * 330, y - 8400, z] for a in range(-30, 31) for z in (4900, 5150, 5300, 5700, 6100)]
                names += [o['instanceId']] * (len(places) - len(names))
            points = [[name, *at] for name, at in zip(names, v.spots(places))]
            points = p.evaluate("list=>list.filter(([id,x,y])=>document.elementFromPoint(x,y)?.closest('#canvas'))", points)
            held = pixels(p, [q[1:] for q in points])
            p.mouse.up(button='right')
            v.settled()
            free = pixels(p, [q[1:] for q in points])
            for name in sorted({q[0] for q in points}):
                pairs = [(a, b) for q, a, b in zip(points, held, free) if q[0] == name]
                off = sum(max(abs(m - n) for m, n in zip(a, b)) > 60 for a, b in pairs) / len(pairs)
                assert len(pairs) > 200 and off < .04, (mode, dx, name, round(off, 3), len(pairs))
        v.sound()
    v.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        chrome = driver.chromium.launch(channel='chrome')
        page = (ROOT / 'index.html').as_uri()
        for case in (turning, lighting, landmarks, own_buildings, houses_and_bridges):
            case(chrome, page)
            print('ok', case.__doc__, flush=True)
        chrome.close()
        print('PASS · plain solids while a large drawing turns or changes its light, level, on a slope and with raised lots, with landmarks, own buildings, villas, shops and footbridges')
