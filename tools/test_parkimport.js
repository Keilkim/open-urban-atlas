// node tools/test_parkimport.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['haebangchon','mapdata','maplayout','parkimport'])require('../app/'+file)
const {convert,contains,read,overlay}=AtlasParkImport
const {parse}=AtlasMapData
const empty={areas:[],paths:[],entrances:[]}
const crop={x:0,y:0,w:100,h:100}
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const outer=rect(0,0,100,100),hole=rect(30,30,40,40)
const geo=([x,y])=>[127+x*.00001,37.001-y*.00001]
const line=points=>points.map(geo)
const ring=points=>line(points.concat([points[0]]))
const bbox=[127,37,127.001,37.001],scale=[100000,100000]
const feature=(type,coordinates,properties)=>({type:'Feature',geometry:{type,coordinates},properties})
const collection=(...features)=>parse({type:'FeatureCollection',features},bbox,scale)
const point=(p,tags)=>feature('Point',geo(p),tags)
const polygon=(properties,...rings)=>feature('Polygon',rings.map(ring),properties)
const way=(id,points,tags)=>({id,type:'way',tags,geometry:line(points).map(([lon,lat])=>({lon,lat}))})
const member=(ref,role)=>({type:'way',ref,role})

// Shuffled, reversed and tagged outer segments, an inner ring given directly
// in Overpass out geom, and a fully independent second polygon.
const pieces=[way(1,[outer[0],outer[1],outer[2]]),way(2,[outer[0],outer[3],outer[2]])]
const inner={...member(3,'inner'),...way(3,hole.concat([hole[0]]))}
const rel={type:'relation',id:987654321,tags:{type:'multipolygon',leisure:'park','name:ko':'솔빛공원',contact:'private'},
 members:[inner,member(2,'outer'),member(1,'outer')]}
const osm=parse({elements:[rel,...pieces,way(88,[[0,20],[100,20]],{highway:'path',width:'1.3 m',surface:'wood',incline:'up'})]},bbox,scale)
const plan=convert(osm,crop)
assert.equal(plan.areas.length,1)
const park=plan.areas[0]
assert.equal(park.source,'osm')
assert.equal(park.kind,'park')
assert.equal(park.name,'솔빛공원')
assert.equal(park.type,undefined)
assert.equal(park.holes.length,1)
assert.ok(contains(park,[0,40000]))
assert.ok(!contains(park,[0,0]))
assert.equal(plan.paths[0].widthMm,1300)
assert.equal(plan.paths[0].surface,'wood')
assert.equal(plan.paths[0].incline,'up')
assert.doesNotMatch(JSON.stringify(plan),/987654321|private|tags|37\.00|127\.00/)
assert.deepEqual(read(JSON.parse(JSON.stringify(plan))),plan)
assert.throws(()=>parse({elements:[rel,pieces[0]]},bbox,scale),/위치/)
const closed=outer.concat([outer[0]])
const one=way(1,closed,{landuse:'forest'})
const duplicate={...rel,tags:{type:'multipolygon',landuse:'forest'},members:[member(1,'outer'),inner]}
assert.equal(parse({elements:[one,duplicate]},bbox,scale).areas.length,1)
const nodes=closed.slice(0,4).map((p,i)=>({type:'node',id:i,lon:geo(p)[0],lat:geo(p)[1]}))
const reference={type:'way',id:1,nodes:[0,1,2,3,0]}
assert.equal(parse({elements:[duplicate,reference,...nodes]},bbox,scale).areas[0].holes.length,1)

// A crop through an inner ring opens a notch, remaining islands stay separate.
const cut={areas:[{kind:'wood',points:outer,holes:[hole]}]}
const notch=convert(cut,{x:50,y:0,w:50,h:100}).areas[0]
assert.ok(notch.clipped&&!notch.holes)
assert.ok(!contains(notch,[-20000,0]))
assert.ok(contains(notch,[20000,0]))
assert.deepEqual(convert(cut,{x:45,y:45,w:10,h:10}),empty)
const pair=convert(cut,{x:0,y:45,w:100,h:10}).areas
assert.equal(pair.length,2)
assert.ok(pair.every(a=>a.clipped&&!contains(a,[0,0])))
const split=convert({areas:[{kind:'wood',points:[[0,0],[100,0],[100,100],[80,100],[80,20],[20,20],[20,100],[0,100]]}]},
 {x:0,y:50,w:100,h:50})
assert.equal(split.areas.length,2)
assert.equal(convert(cut,crop).areas[0].clipped,undefined)

// GeoJSON: multiple polygons, named plan categories and tags, no inferred
// legal classification from a name, public gates vs unrelated front doors.
const local=collection(
 feature('MultiPolygon',[[ring(outer),ring(hole)],[ring(rect(2,2,5,5))]],{leisure:'park',name:'소공원'}),
 polygon({landuse:'forest'},rect(1,2,20,20)),polygon({natural:'water'},rect(1,60,5,5)),
 polygon({kind:'facility'},rect(10,69,12,20)),polygon({leisure:'playground'},rect(20,5,10,10)),
 polygon({leisure:'pitch'},rect(50,60,10,10)),polygon({landuse:'grass'},rect(50,10,10,10)),
 polygon({leisure:'nature_reserve'},rect(2,2,9,9)),polygon({구역명:'도시자연공원구역'},rect(19,19,20,20)),
 point([0,50],{entrance:'main'}),point([0,50],{barrier:'gate'}),point([15,25],{entrance:'yes'}),
 point([12,12],{kind:'entrance'}),point([15,0],{entrance:'no'}))
assert.equal(local.buildings.length,0)
const localPlan=convert(local,crop)
assert.deepEqual(localPlan.areas.map(a=>a.kind),['park','park','wood','water','facility','playground','pitch','grass','protected','reserve'])
assert.equal(localPlan.areas[0].type,undefined)
assert.equal(localPlan.areas[0].holes.length,1)
assert.deepEqual(localPlan.entrances,[[-50000,0],[-38000,-38000]])
assert.throws(()=>collection(feature('Polygon',[ring(outer),[[0,1],[2,3]]],{leisure:'park'})),/위치/)
const planning=collection(
 polygon({공원명:'새솔공원',공원구분:'도보권근린공원',시설면적:'2,000'},rect(1,1,30,30)),
 polygon({FIG_ATRB_CD:'UQT205',LBL_NM:'봄길'},rect(40,1,15,15)),
 polygon({도형중분류코드:'UQT210'},rect(60,1,15,15)),
 polygon({DGM_AR_CODE:'UQT220'},rect(80,1,15,15)),
 polygon({공원유형:'근린공원(근린생활권)'},rect(40,21,15,15)))
const designated=convert(planning,crop).areas
assert.ok(designated.every(a=>a.source==='plan'&&a.kind==='park'))
assert.deepEqual(designated.map(a=>a.type),['도보권 근린공원','소공원','어린이공원','근린공원','근린생활권 근린공원'])
assert.equal(designated[0].facilityMm2,2e9)
assert.equal(designated[1].name,'봄길')

// Only supported trails convert, and leaving the crop breaks continuity.
const kinds=['path','track','footway','pedestrian','cycleway','bridleway','steps']
const trails=collection(...kinds.map((highway,i)=>feature('LineString',line([[5,i*10],[80,i*10]]),
 {highway,layer:-1,surface:'fine_gravel',bridge:'yes',tunnel:'no',width:'120 cm',footway:highway==='footway'?'crossing':''})),
 feature('LineString',line([[0,3],[120,3],[120,4],[0,4]]),{highway:'path',tunnel:'yes',width:'0.1'}),
 feature('LineString',line([[0,8],[30,9]]),{highway:'residential'}))
const walks=convert(trails,crop).paths
assert.deepEqual(walks.map(p=>p.kind),[...kinds,'path','path'])
assert.ok(walks.slice(0,7).every(p=>p.widthMm===1200&&p.surface==='fine_gravel'&&p.layer===-1&&p.bridge&&!p.tunnel))
assert.equal(walks.filter(p=>p.crossing).length,1)
assert.ok(walks.at(-1).tunnel&&walks.at(-1).widthMm===200)
assert.deepEqual(walks.at(-2).points,[[-50000,-47000],[50000,-47000]])
assert.deepEqual(walks.at(-1).points,[[50000,-46000],[-50000,-46000]])

// Register rows must match unambiguously in space. A duplicate, courtyard,
// near name or an absent coordinate cannot change the original map.
const csv='\uFEFF공원명,공원구분,경도,위도,공원시설면적\r\n'
const match='솔빛공원,어린이공원,127.0002,37.0007,"1,234"'
const registered=overlay(osm,csv+match+'\n')
assert.equal(registered.data.areas[0].facilityMm2,1234e6)
assert.equal(registered.data.areas[0].type,'어린이공원')
assert.equal(osm.areas[0].type,undefined)
for(const bad of [match+'\n'+match,match.replace('솔빛','유사'),match.replace('127.0002','127.0005').replace('37.0007','37.0005'),match.replace('127.0002','')])
 assert.throws(()=>overlay(osm,csv+bad),/일치/)
const aliased=parse(polygon({공원구분:'소공원',공원명:'솔빛공원'},rect(1,1,98,98)))
const layered=overlay(osm,aliased).data
assert.equal(layered.areas.length,1)
assert.equal(layered.areas[0].type,'소공원')
assert.equal(layered.osm,true)
assert.ok(Math.abs(layered.areas[0].points[0][0]-1)<1e-5)

// The reader only accepts local, unambiguous geometry and whitelisted data.
const area={...park,points:outer,holes:[hole]}
const check=a=>read({...empty,areas:[a]})
assert.equal(check({...area,lat:37,tags:{},svg:'<unsafe>'}).areas[0].tags,undefined)
for(const patch of [{kind:'road'},{id:'way/435'},{name:'a\n'},{name:'a'.repeat(81)},{source:'other'},{proposed:1},
 {facilityMm2:-1},{facilityMm2:4e14+1},{points:[[0,0],[2,2],[0,2],[2,0]]},{points:[[0,0],[0,1],[0,2]]},
 {points:rect(0,0,10000001,10)},{holes:[rect(-1,20,21,20)]},{holes:[hole,rect(35,35,10,10)]},
 {holes:[hole,hole]},{points:rect(.5,1,10,10)},{points:[...outer,outer[0]]}])
 assert.throws(()=>check({...area,...patch}))
for(const patch of [{widthMm:199},{widthMm:30001},{layer:'0'},{points:[[0,1]]},{points:[[0,1],[0,1]]},
 {surface:'<unsafe>'},{bridge:1},{incline:'x'.repeat(21)},{crossing:'yes'}])
 assert.throws(()=>read({...empty,paths:[{...walks[0],...patch}]}))
assert.throws(()=>read({...empty,areas:[area,area]}))
assert.throws(()=>read({...empty,entrances:Array(2001).fill([0,0])}))
assert.throws(()=>read({...empty,paths:Array.from({length:12},(_,i)=>({id:'a'+i,kind:'path',widthMm:1500,
 points:Array.from({length:4000},(_,x)=>[x,i])}))}))
const hbc=AtlasMapData.sample(),whole=convert(hbc,{x:0,y:0,w:hbc.w,h:hbc.h})
assert.equal(whole.paths.filter(p=>p.kind==='steps').length,4)
assert.equal(whole.paths.filter(p=>p.kind==='path'&&p.incline==='up').length,2)
assert.equal(whole.paths.filter(p=>p.surface==='wood').length,2)
assert.equal(whole.paths.filter(p=>p.crossing).length,4)
console.log('PASS · multipolygons, holes, clipped islands, UPIS, CSV, trail attributes, gates, Haebangchon, scene limits')
