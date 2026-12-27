# How to add a drawing to Open Urban Atlas

True for the project's files of 2026-12-25 with streams, roundabouts, public buildings and the 육교 in them. **[P]** was run. **[N]** is not proven.
A place is a file and a text that stands in it: search for the text. Run commands from the project folder, on a branch or a copy.
Sizes and law of a thing: `python3 .claude/skills/korean-urban-assets/scripts/rule.py <name>`.
`patches/examples.patch` beside this file shows two finished examples of Route A + B, 전망데크 and 징검다리 (with new groups, colour, floor), and one of Route D, 개울 건너기. Read it for exact text, do not install it.

**Finished examples in the app.** Copy the nearest one:

| Kind | Example | Its files |
|---|---|---|
| resized by a table row, own drawing code | 하천 | `app/sizes.js`, `app/streams.js`, `app/streamart.js`, `app/streamplan.js` |
| over a street, with stairs, lift, floors | 육교 | `app/overpass.js`, on map streets `app/mapbridge.js` |
| a junction set in named sizes | 회전교차로 | `app/roundabout.js` |
| a building of several volumes | 14 public buildings | `app/civicplans.js`, painter `app/civic.js` |
| a set with its own floor | 놀이터, 농구장, 풋살장 | `app/kits.js` `function yard(` |
| a catalogue building with a height, resized by a table row | 공사 중인 건물 | `app/sizes.js`, `art/construction.js` |
| a row that is one object with grips at its ends | 보호펜스, 생울타리, 자전거 통행로 | tile `stretchPolicy` in `art/*.json`, `app/modulerow.js` (`codes`, `joints`), one drawing per piece |
| ground that joins with its neighbours and is drawn anew for each place | 산 | `app/mountains.js` (what is where), `art/mountain.js` (picture), `app/constraints.js` `hill(`, `app/editor.js` `hillAt`. In the white line style every colour without a role turns to paper white, so light and shade vanish: a shape that shows by shade alone needs its greys in `app/inks.js` `hillTone`. Judge a drawing in that style first, it is the one people see |
| people | 보행자, 서 있는 사람, 개와 산책하는 사람 | `art/figure.js` (one body for all, also for cyclists), `art/people.js` (clothes, poses), `app/suncast.js` |
| a look chosen from a menu, no new size | 돌담 of 하천, 보도블록 of 보도 | `app/streamart.js` `stones(`, `app/pavers.js` |
| stands only in another thing and opens the sidewalk before it | 공사장 입구 in 공사장 울타리 | `app/mounts.js` `gateContact`, `app/access.js` `siteEntry`, `app/constraints.js` `gateIssue` |

## 1. Choose the route

| You want | Route | Hand edits | Build |
|---|---|---|---|
| a drawing with one size | A | 4 | yes |
| a drawing people resize inside limits | A + B | 4 + 1 table row + 2 test numbers | yes |
| one more type in a building family that exists | C | 5 | no |
| the first type of a new building family | A + C | 4 + 9 | yes |
| one more public building | C2 | 1 plan + 1 line in `lots.js` | no |
| a set of existing drawings | D | 1 block + 1 order entry + 5 test lines | no |
| another junction, or another size of the 회전교차로 | E | see there | no |

Not here: whatever goes over or under a street or cuts the ground (고가도로, 지하차도, 하천). Read `over-under.md`.

## 2. Choose the code name first [P]

A code is `group.name`; `rule.py` proposes one. The group decides the shelf and what the thing does next to others:

| Group | |
|---|---|
| a new word (`structure.` `park.` `sports.`) | nothing: it stands in, over or under anything without a warning |
| `street_furniture.` `landscape.` | the same, but it rises onto a sidewalk and moves with it |
| `utility.` `signage.` | rises onto a sidewalk, stays behind when that moves |
| `transit.` | like `utility.`; refused on a street, and a street drawn over it removes it |
| `vehicle.` | like `utility.`; steps aside from another vehicle |
| `road.` | a sidewalk leaves its place free, a building refuses it |
| `curb.` | has no card |

대지 runs on under everything. **To make a thing keep its ground**, put its code into both `app/constraints.js` `const roadsideCodes` and `app/constraints.js` `const solidFixtures`. Street furniture that is solid, such as a goal, stands in the list `equipment` that both use. It is then refused on a street, steps aside from buildings and its like, and a street or building put on it removes it with a notice.

## 3. Route A: a drawing [P]

**A1. Draw.** Use the art file that already holds the group: `art/more-city.js` (building, signage, utility), `art/more-ground.js` (road, sidewalk, curb, crossing, drainage, micro_detail), `art/more-mobility.js` (vehicle, people, transit, street_furniture, landscape), `art/traffic.js` (traffic_control). Not `street.js`, `city.js` or `mobility.js`: they have no `.json`. A new word starts a new file (A5). Write `function name(p){…}` and add `'group.name':name` to `module.exports` at the end.
```
p.box(x,y,z, w,d,h, colour, line=22)          x,y,z = lowest corner; draws the visible faces
p.poly([[x,y,z],…], colour, line=22, shade=1, opacity=1)      p.line([[x,y,z],…], colour, width)
p.cyl(x,y,z, radius, height, colour)          p.text(x,y,z, text, size, colour)
```
- Millimetres. (0,0,0) is the middle of the footprint on the ground, x is width, y is depth, the front faces +y.
- Later calls cover earlier ones. Draw the far parts first: far means a small `x*p.dx+y*p.dy`. `p.sx`, `p.sy` (1 or -1) say which side faces the viewer.
- Colours are names: buildingFill windowFill roofFill roadFill laneMarking sidewalkFill curbFill tactileFill metalFill glassFill vegetationFill. A plain `#hex` turns white in the normal drawing style.
- Draw posts and rails with `p.box`. A `p.line` counts for the outer outline only in people, vehicle, street_furniture and landscape, from 24 mm: keep ropes at 22. Lines of 75 and more are bodies and get their outline at free angles from `app/inks.js`. An open frame of thick bars needs its code in `tools/build_outlines.py` `FRAMES`, or its inner side has no line.
- Renaming a thing in `data/taxonomy.csv` needs the whole build and changes its checksum: A6 and section 9.

**A2. Size.** In the `.json` with the same file name add `"group.name": [[width,depth,height],[attribute values]]`. Collisions, snapping and shadows use this box.

**A3. Name.** Append one line to `data/taxonomy.csv`: code, Korean name, `asset`, what it is, what it is not, attribute keys, photo kind, `P1` or `P2`.

    water.stepping_stones,징검다리,asset,얕은 개울을 걸어서 건너도록 일정한 간격으로 놓은 디딤돌 줄,상판이 이어진 다리는 별도,material|rowCount|spacingMm,context_detail,P1

Values in A2 follow the order of the keys. Keys and allowed values are in `data/attributes.csv`: material (concrete stone steel metal plastic glass wood asphalt brick mixed), heightMm, widthMm, floorCount, roofType (flat pitched arched). Photo kind: single, two_angles, facade, front_side, context_detail. No commas inside a field.

**A4. Count.** `tools/check_pack.py` `len(recipes)) == (`: raise the first of the three numbers by one.

**A5. Only what you need.**

| Need | Edit |
|---|---|
| everyday names (the Korean name already works) | `app/palette.js` `const everyday`: `'group.name': '파고라 그늘집',`. The exact word brings the card first and Enter takes it; a word may stand there only once. Words that should also find it: `app/palette.js` `const extras` |
| people stand on it or under its roof | `app/sizes.js` `const stand`: `'group.name':450`, the height of the floor in mm, 0 for a roof on posts. With railings or a roof also draw it in two halves: `p.layer?.('rear')`, then the floor and the far sides; `p.layer?.('front')`, then the near sides and the roof. Sort whole sides with their posts: a side is near if its middle has `x*p.dx+y*p.dy>=0`. Both halves need something in every view. Not for a flat floor: that only needs the ground layer 3 in `app/editor.js` |
| people sit on it | `app/mounts.js` `const benches`: `seats` along x, `y` of a straight back, `box` and `top` where a hand means it. In the drawing `p.layer?.('rear')`, then the seat; `p.layer?.('front')`, then what covers whoever sits there; add the code in `tools/build_shelterparts.js` and to `whole` in `app/shelter.js`. `tools/test_sitting.js` and `.py` show the rest |
| dragging lays a row (else it follows the hand) | `app/modules.js` `const apart`: `'group.name':5000`, middle to middle |
| a roof on posts (else the shadow is a solid block) | before `app/suncast.js` `}else box(0,0,w,d,h)`: `}else if(code==='group.name'){box(0,0,w,d,h,h-200);for(const x of sides)for(const y of sides)box(x*(w/2-150),y*(d/2-150),150,150,h-200)`. The last numbers of `box` are top and bottom. Posts and beams: `rod(from,to,width)`, as for hoop, goal, slide and swing there |
| a new art file (small letters and hyphens) | its name in three lists: `art/models.js` `'landmark'`, `tools/build_pack.py` `for module in (`, `tools/check_pack.py` `"art/landmark.js"` |
| a new group | its Korean name in `app/editor.js` `const groups=` and `app/manager.js` `building:'건물'`; its shelf in `app/shelves.js` `const families` (else 시설); its main colour in `app/inkpanel.js` `const role=` |
| a new group that stands on sidewalks | the patterns in `app/ground.js` `/^(building\|people` (rises onto it) and `app/constraints.js` `const movable` (moves with it) |
| a new colour | `art/pen.js` `shadowFill`, the list of roles at the top of `app/inks.js`, its Korean name in `app/inkpanel.js` `vegetationFill:'` |

Nine shelves exist and a tenth does not fit: `tools/test_phone.py` asks for buttons 40 px wide.
Words on screen are 해요체 with one name per thing: 차도, 보도, 대지, 모퉁이, 실행 취소, m².
A structure with rules of its own also gets a short paragraph in the help, `helpStreet` in `index.html`; `tools/test_words.js` checks its wording.

**A6. Build**, always in this order. Never edit the results by hand.
```
python3 -B tools/build_pack.py     # assets/ recipes/ scenes/intersection.json app/catalog.js app/views.js data/draft-members.csv
node tools/build_mapmodels.js      # app/mapmodels.js
VENV/bin/python -B tools/build_outlines.py     # app/outlines.js app/shelterparts.js, 10 s to 2 min
python3 -B tools/check_pack.py     # must say PASS
```
VENV is a folder outside the project, made once: `python3 -m venv VENV && VENV/bin/pip install shapely==2.0.7`. For a release also `node tools/build-web.mjs` and `python3 -B tools/portable.py`.

Without the Python package Shapely, `node tools/build_silhouettes.js <codes>` does the same for the codes that are named. It needs nothing installed. After each `build_pack.py` the marks of changed drawings are new: put the marks of the last release into `priorDraft` in `app/scene.js`, or scenes that people saved are refused.

**A7. Look at it.** Before the build, four sides in one picture (change the code name; `{}` may hold sizes such as `{"widthMm":9000}`):
```
node -e 'require("./app/sizes");const {pen}=require("./art/pen"),D=Object.assign({},...require("./art/models").map(n=>require("./art/"+n)));const [c,o]=process.argv.slice(1);let h="<body style=display:flex>";for(const v of [45,135,225,315]){const p=pen(v);p.size=AtlasSizes.of(c,JSON.parse(o));D[c](p);h+=p.finish().svg.replace(/width="800" height="[^"]*"/,"width=340")}process.stdout.write(h)' group.name '{}' > /tmp/look.html
python3 -m playwright screenshot --channel chrome --viewport-size 1420,460 file:///tmp/look.html /tmp/look.png
```
After the build, the real page. The card stays in the hand until 완료:
```
python3 -B - <<'E'
from playwright.sync_api import sync_playwright as S
import pathlib
with S() as s:
    p=s.chromium.launch(channel='chrome').new_page(viewport={'width':1440,'height':920}); bad=[]; p.on('pageerror',lambda e:bad.append(str(e)))
    p.goto(pathlib.Path('index.html').resolve().as_uri()); p.click('#blank'); p.evaluate("pickAsset('group.name')")
    p.mouse.click(860,480); p.click('#finishPick'); p.wait_for_timeout(500); p.screenshot(path='/tmp/page.png')
    print('placed', p.locator('#draw .unit').count(), 'errors', bad)
E
```
## 4. Route B: sizes people change, inside limits [P]

Do route A with these differences.
**B1.** The drawing takes its size from `p.size`: `const {widthMm:w,depthMm:d}=p.size`. No fixed lengths.
**B2.** In `app/sizes.js` add one row to `rows` (the law in a comment above it), and ready-made sets of sizes to `kinds`.
```
'park.viewing_deck':[
 {axis:0,key:'widthMm',label:'폭',length:6000,min:2000,max:20000,step:500},
 {axis:1,key:'depthMm',label:'깊이',length:3000,min:2000,max:4500,centered:true,values:[2000,3000,4500],names:['좁게','보통','넓게']},
 {key:'barGapMm',label:'난간 살 사이',length:120,min:80,max:150,step:10},
 {key:'rail',label:'난간',length:'살 난간',values:['살 난간','유리 난간']}]
// and in kinds:
'park.viewing_deck':{'전망데크':{},'넓은 전망데크':{widthMm:10000,depthMm:4500,rail:'유리 난간'}}
```
- `axis` 0 width, 1 depth, 2 height, always with the keys `widthMm`, `depthMm`, `heightMm`: these get grips. Rows without `axis` are a menu or a number in 속성; without `label` they are not shown and only `kinds` change them. Hide what a beginner would not touch.
- `length` is the default. With an `axis` it must equal the size in A2. A number needs `min`, `max`, `step`; named steps need `values`, and `centered:true` if they have an `axis`. `unit` (개, %, °) if it is not millimetres. Names longer than about 7 letters are cut off in the closed menu.
- `axis:null` with a `label` is a menu too and is left alone by the size tests.
- `kinds`: the first is `{}`, the default size. The others list only what differs. Choosing one leaves sizes alone that no name mentions, so a dragged length stays. The search finds these names.
- Put the long direction first (`axis:0`, no named steps): a drag while placing then draws it like a line, along or across.
- A count along the length is a length: a stone every 600 mm is step 600 and `widthMm/600` stones. Limit the clear width and draw railings outside it.
- From `rule.py`: 기본 becomes `length`, 한계 `min` and `max`, 간격 `step`. "정한 값 없음": the law gives none, choose one. A choice of words becomes a row without `axis` with these `values`; 종류 become `kinds`. The size along the walk is `widthMm` even if the table says `lengthMm`. Leave out what the drawing does not show.

**B3.** Raise by one: `tools/test_interface.py`, the number before the second `+ approved`, and `tools/test_layers.py` `dynamic_count=`. Every card that can be adjusted counts there, also one without a table row.
**B4.** Build (A6), then `node tools/run-tests.mjs sizes --jobs=1`. It checks every row by itself and names the one that is wrong or that the drawing does not use.

Users then have: a click for the default size, a drag for another; grips after 완료; fields in 속성. A number too large becomes the largest allowed. If a limit changes later, old files open with the nearest allowed value.
Do not use `options.buildingType` for this (it brings floors and a front yard), nor `stretchPolicy` (a new limit there makes saved files unreadable).

## 5. Route C: buildings with width, depth and floors [P]

One more type, here 도서관: what `rule.py` calls `building.library` becomes the type `library` of the family `building.public`. No build. **The type key must be the id in `rule.py`** (`library`, `gymnasium`): it recognises finished work by it.

1. After `app/lots.js` `complex:kind(`: name, limits, search words. Each list is `[min, max, default]` for width, depth, floors:
   `library:kind('public','도서관','넓은 유리창과 여러 층 열람실',[12000,60000,32000],[8000,38000,20000],[1,6,3],'도서관 공공도서관 열람실')`
2. After `app/buildings.js` `complex:`: `library:[32000,20000,3,4500,4200]`: default width, depth, floors, ground-floor height, height of each floor above.
3. After the last `officetel(f)` in `app/buildings.js`, the front it gets: `else if(type==='library')office(f)`. Ready fronts: `office`, `retail`, `officetel`; without a line it looks like flats. A new front is a function like `app/buildings.js` `function office(f)`.
4. `app/lots.js` `const cards=`: add `'library'`, or it shows only in search and in the 건물 형태 menu.
5. After `tools/test_buildings.js` `complex:[`: family, the five numbers of step 2, then names of three parts its front draws.

First type of a new family: do A1 to A4 for `building.<family>` (this picture is only the fallback), steps 1, 2, 3 and 5, the build (A6), and
- `app/constraints.js` `const solids`: add the family.
- `app/mounts.js`, the list that holds `'building.industrial':[`: its wall box. `app/shelves.js` `building:[`: card order.
- `app/buildings.js` `function roofFeatures`, only if the default roof boxes do not fit. The two test numbers of B3.

Width is 6 to 60 m and depth 5 to 38 m, so the long side is the width. Floors `[1,1,1]` are fine: such a type has no floors grip.

**Deeper than 38 m**, for one type only: raise it in two places, the list in `types` of `app/lots.js` (else a saved one is refused) and the clamp in `app/buildings.js` (else it is drawn 38 deep). The gym has 42 m in both. The third size of `sizes` in `tools/test_buildings.js` then needs the same number. Never lower a limit later, saved files would not open.

**Ready sizes** (작게, 보통, 크게): one type with a list `sizes`, not one type per size. The 크기 menu under 건물 형태 comes by itself. A menu that can make a building larger calls `edit(fn,{aside:true})` in `app/editor.js`: without room at its place it then moves to the nearest free one instead of being refused in silence.

### C2: one more public building [P]
1. `app/lots.js`, beside `library:kind('public'`: as in step 1 above, with the front it has.
2. `app/civicplans.js`: `plans.<type>=(g,{body,wing,porch,canopy,sign,…})=>{…}`. `g` has `w,d` the ground, `W,F,B` half width, front, back, and `top,base,step,floors`. The library at the top of `app/civic.js` explains each tool: `body` `wing` `extrude` `gable` volumes, `porch` landing, steps and ramp, `canopy` `sign` `flags` `units` `solar` `fence` `box` `pave`. A face is dressed with `f.windows`, `f.glazing`, `f.door`, `f.band`, `f.rect`, `f.text`.
3. Nothing else: shadow, night light, the simple drawing while turning, roof things and grips take the volumes from the plan.
- Volumes may only touch. Volumes that run into each other have no drawing order; `tools/test_civic.js` allows 150 mm. A round tower at a wall takes the wall option of `round(…)`.
- Call `porch` before `canopy`, so that its posts stand on the landing. Keep the ramp and the door free of posts.
- A painter that mixes panes and lines draws all panes, then the lines, then `flush()`.
- `shadowLayer` in `app/editor.js` leaves `building.public` out: its ellipse comes from one catalogue size.
- Test: `node tools/run-tests.mjs civic buildings.js mounts.js lots --jobs=1`, then `python3 -B tools/test_civic.py --index`.

## 6. Route D: a set of existing drawings [P]

1. `app/kits.js`, after the last `kit(...)`: name, group, Korean name, contents, search words, `[width,depth,height]`, parts, fingerprint. A part is `[own name, code, x, y, turn, part it belongs to]`.

       kit('stream','water','개울 건너기','징검다리 · 안내판 · 벤치 · 화분','돌다리 개울 산책로 쉼터',[10700,2100,2500],[
        ['stones','water.stepping_stones',0,0],['guide','signage.wayfinding',-3200,-700,0,'stones'],
        ['seat','street_furniture.bench',3450,-700,0,'stones'],['planter','street_furniture.planter',-4700,-700,0,'guide']],'FINGERPRINT')
2. This prints the fingerprint to paste: `node -e 'globalThis.window=globalThis;require("./app/kits");for(const [k,i] of Object.entries(AtlasKits.items)){const h=require("crypto").createHash("sha256").update(JSON.stringify(i.layout)).digest("hex");if(h!==i.sha256)console.log(k,h)}'`
3. `app/shelves.js` `kits:[`: add `'kit.stream'` to the order.
4. Tests: the names in `tools/test_kits.js`, and its group check only for a new group; plus one at `tools/test_picturewalk.py` `len(shelf('kits'))`, three counts in `tools/test_personas.py` (all say 18 now).
5. **With a floor of its own** (a court): `yard(…)` in place of `kit(…)`. It keeps its ground like a building, through `isYard`. The code of its floor drawing ends in `_floor`: that is painted as ground and stays off the shelves.

At least three parts, each linked to another. No building, road, sidewalk, curb or traffic_control parts. Width at least 2 x |x| + part width, the same for depth; height = tallest part. Parts always have their default size.

## 7. Route E: junctions, and the 회전교차로 as the example [P]

`app/roundabout.js` draws the real 회전교차로. `options.ring` is `mini` 초소형, `small` 소형, `single` 1차로형 or `double` 2차로형; a record without it is an old file and keeps the small picture of `app/recipes.js`. Another size is one more row in its table, with numbers from `rule.py 회전교차로`. Arms are 21 m (초소형) to 39 m (2차로형) from the middle, because a crossing stands 6 m behind the yield line. In 초소형 and 소형 the whole island is driven over: no tree. Traffic goes counter-clockwise (도로교통법 제25조의2제1항).

What a new kind of junction needs, in the order in which it hurts when forgotten:
1. **Old files.** Every edit of `app/recipes.js` changes the fingerprints of all nine sets. `app/scene.js` `const priorDraft` holds lists of older values: first add the nine `sha256` of today from `app/catalog.js`.
2. **Its ground**: `shape(o)` and `boxes(o)` in `app/setfit.js`. Boxes in whole decimetres, or the slab rounding shifts the set off the street by fractions of a millimetre. Several boxes on one arm: `mend()` and `relay()` there join the leftovers beside it. Try sidewalks of 3, 4.5 and 6 m through all sizes and back, then take the set away and compare the paved area.
3. **Arms that differ in width**: `meeting()` and `beside()` in `app/setfit.js` measure each one, `dress()` in `app/roundabout.js` writes `armWidthsMm` and `armWalksMm`.
4. **Who has to know it**: `app/constraints.js`, `app/assembly.js`, `app/ground.js`, `app/frontage.js` (direction of the lanes), `app/standing.js`, `app/snapping.js` (`localSize` and `exits`: without the second no street clicks to it), `app/shelves.js`, `app/parkanalysis.js`, `app/overpass.js`, `app/maproom.js`. `grep -n AtlasRoundabout app/*.js` shows each place.
5. **Painting order**: `const floors` in `app/editor.js`, 1.4 for the ring, above streets and sidewalks.
6. **A size changed later** cuts the streets again: `planEdit` in `app/editor.js` calls `planSet` for it.
7. **Round edges against raised lots**: `rims(o)` gives the arcs, `app/plots.js` cuts lots higher than 200 along them, `app/terraces.js` builds the wall.
8. Look at it in the coloured style and in a plain one: centre lines and kerb faces have other colours there. On the near side the asphalt leaves out the corner that the neighbour's raised kerb hides.
Open [N]: it does not stand on streets imported from a map, and does not adapt by itself when a street is widened later.

### People: who, never how

The shelf lists who someone is. The place decides the pose (변형 에셋), so there is no card for 앉은 사람 or 서 있는 사람.

- Several people are a list in `company` of `app/recipes.js`: name, clothes, where they walk, how far along a bench they sit. The clothes are `looks` in `art/people.js` and need a row in `AtlasSizes` for walking and for sitting.
- How many places they take on a bench is `crew` in `app/mounts.js`. Place -1 and the place after the last seat are beside the bench, for a pram or a wheelchair. Which ends have room is `ends` in `benches`.
- What comes along (pram, dog) is a drawing of its own for the time on the bench, hidden from the shelf by `poses` in `app/shelves.js`.
- One person alone is `kind` asset, not recipe: `tools/check_pack.py` wants relations in every recipe, and counts both.
- Tests: `tools/test_company.py`, `tools/test_sitting.py`, `tools/test_sitting.js`.

## 8. Enough tests [P]

`python3 -B tools/check_pack.py`, `node tools/build_mapmodels.js --check`, and for each route:

| Route | `node tools/run-tests.mjs … --jobs=1` | One browser test |
|---|---|---|
| A | `mapmodels scene_validation words search`; with `stand` also `sizes streetlevels` | the page check in A7; with `stand` `python3 -B tools/test_shelter.py --index` |
| B | the same and `sizes snapping` | test_layers |
| C | `buildings.js mounts.js scene_validation words` | `python3 -B tools/test_lots.py --index` |
| D | `kits scene_validation words` | `python3 -B tools/test_picturewalk.py index.html` |

test_interface and test_layers always open two pages. For one: `python3 -B -c "import sys;sys.path.insert(0,'tools');import test_layers as t;from playwright.sync_api import sync_playwright as S;s=S().start();t.check(s.chromium.launch(channel='chrome'),'index.html');s.stop()"`

## 9. Message and cause [P]

| What you see | What was missed |
|---|---|
| `AssertionError` at `tools/build_pack.py` `assert set(DESIGN)` | name, size and drawing do not all exist, or a new art file is not in both lists |
| `초안의 현장 확인 대상·창작 도안·조합 수 불일치` | A4 |
| `<code> 제작 출처` | new art file missing at `tools/check_pack.py` `"art/landmark.js"` |
| `Rebuild with node tools/build_mapmodels.js` | models not rebuilt |
| `assert.ok(group.length)` from `build_outlines.py` | one half of a floor with railings is empty in some view (A5) |
| the card shows but nothing can be placed; `reading '45'` | outlines not rebuilt |
| old files: `다른 버전의 그림으로 만든 장면이라 그대로 열 수 없어요.` | an existing drawing was changed. Add its old `sha256` from `app/catalog.js` to the list in `app/scene.js` `const priorDraft` |
| a structure without artwork shows 세트 on its card, or can be taken apart | `isKit` in `app/shelves.js` decides the first, `components()` in `app/palette.js` the second |
| a new code fails in `tools/test_editor.py` | a structure with a `recipeId` needs a row in `atlas.taxonomy` (kind `recipe`) |

## 10. Traps and limits

- In `arrange()` of `app/editor.js` an object can be the one of the scene itself. Put marks for the hand, such as `copy:'ghost'`, on a copy, or they end up in the saved file. [P]
- Save only sizes that differ from the default, or a scene changes by being saved and opened. [P]
- `scenes/widths.json`, `layers.json` and `scramble.json` keep old fingerprints on purpose, as tests of old files. Opening one brings today's: compare with the scene as opened, not with the file. The other scenes need today's values from `app/catalog.js`. [P]
- Never put a new table in `app/recipes.js`: one added comment changes nine fingerprints, and saved files with a crossing are refused. [P]
- Things are painted in the order of their middle points: what stands under a roof is drawn over it without `stand` (A5). Traffic under a deck: `over-under.md`. [P]
- Moving a floor leaves the people on it behind, on the ground, as a bus stop does. [P]
- A press on the far edge of a raised floor lands on the ground behind it. In tests press its middle. [P]
- A resized copy has a slightly thinner outline than the default size. [P]
- No test checks the numbers of drawings and sets in `README.md` `가지 묶음` and `도형 1` and `docs/usability.md` `개 묶음`.
- Map import with new drawings. [N]
- A drawing that becomes resizable must stay the same, letter for letter, at its default size. Then its `sha256` stays and old files open. Compare `finish()` with the one of `git show HEAD:art/…`. [P]
- A thing that hangs on another one (`app/mounts.js`) is left off the shelves by `available` in `app/shelves.js`. Name it there if people look for it. [P]
- What opens a sidewalk is worked out from the scene in `resolve` of `app/access.js` and never saved. It then works in any order of drawing. On the streets of an imported map it does nothing. [P]
- Law for the fence of a building site: at least 1.8 m high, 3 m with homes or shops within 50 m (대기환경보전법 시행규칙 별표 14 제1호나목). The drawn one is 2.4 m, one height only. [N]

## 11. Scenes and mouse tests: what costs an hour if you do not know it [P]

- A sidewalk loads with at most 12 cells (36 m), `repeat` whole; a street with at most 86.4 m; a tile of a lot in whole decimetres up to 12 m, or it falls back to 3 m. `environment` is a preset or absent. Object names are simple: `r0`, `b1`.
- A free angle is `view` (45, 135, 225, 315) plus `viewOffsetDeg` (-45 to 44) plus `pitchDeg` (15 to 80). In Node first load `app/recipes.js` and `app/bearing.js`, then `AtlasBearing.setPitch`.
- `Recipes.rot` knows only 0, 90, 180 and 270. Other angles: `AtlasBearing.rot`. Vehicles on a ring need `maporient` in the list of loaded modules.
- `AtlasScene.decode` before checking a saved file: map shapes are saved as objects with `mapPreset`, whose points are relative.
- A real map without the internet: click `#quickMap`, `#mapOriginal`, `#mapApply`. Two map streets meet only if they share a point. Map houses have `floors` and `style`.
- The panel is `#inspector`, opened by `#toggleProperties`, or `#pickSettings` while placing. Widths: `#streetWidth`, `#walkWidth`, `#mapWalkWidth`. Brush cards hide while a word is in `#query`.
- A set is selected by a click before it can be dragged. A press that moves a little while placing is a drag: try every new thing with a drag along, across and back. Crowns of trees catch clicks meant for the ground behind them. Read `#obstacle` before you click anything else.
- `tools/test_web.py` needs `node tools/build-web.mjs` first. `test_interrupted`, `test_layers` and others have limits of 5 or 6 seconds: on a busy computer repeat a failure alone before looking for a fault.

## 12. The size table [P]

`app/sizes.js` makes `AtlasSizes`; its comments explain each function. Drawing, picture cache, panel, grips, snapping, collisions, saving, search and cards all read it, so a limit is written once. `Sizes.of` gives every size with defaults, `read` a saved one with the nearest allowed value. `tools/test_sizes.js` is its test; `tools/test_sizes.py` is another thing, typed sizes of streets.

## Before handing over: where it meets the others

A new thing that passes its own tests still fails where it meets another new one. In December 2026 this check found 40 faults after all tests had passed. Try each of these with the new thing, and add the cases to `tools/test_meetings.py` and the Node test of its subject:

- a raised lot (0.5, 1.5, 3 m) beside it and under it, then lowered and deleted; a stream drawn at it, under it and pushed nearer; a junction of every kind (`road.intersection.three_way`, `irregular`, a bus stop and a set of signals have bounds of size 0: use `AtlasSetFit.boxes`, `Streams.covers`);
- move, copy (복제), turn by R and by the button, delete, and undo after each: a cut without a step to undo is a fault;
- more than 150 parts and the view turned by hand: `massing.js` draws a simple picture then, and a new `art` or an own space without a catalogue entry breaks it; the light slider does so from 60 parts;
- shadow 0 and up again, 전체 보기, save and open in a fresh page, `node tools/analyze.mjs` (it has its own list of files);
- things pushed aside take the height of the ground where they land, plus `liftMm`.
- two or three sets touching each other with no street between them: delete, move and turn the middle one. What closes up behind it is in `between` and `close` of `app/setfit.js`; small cases for all of this are in `tools/test_leftovers.js`;
- a street that ends inside another one, cut near that end: nothing of it may stay behind on the other street.
