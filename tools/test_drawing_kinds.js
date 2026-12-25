// User drawing roles must work when the browser UI and photo are both gone.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','maplayout','mapshapes','mapclearance',
 'mapjoins','mapedits','mapassets','mappresets','mapzebra','mapfittings','mapcontacts',
 'mapwalkart','mapmarkings','mapblocks','mapsites','maporient','mapart'])require('../app/'+name)
const F=AtlasFacility,G=AtlasGround
const raw={nameKo:'열린 광장',widthMm:8000,depthMm:5000,heightMm:100,profile:[[0,0],[1,0],[1,1],[0,1]],
 color:'#aaccaa',details:[]}
const space=F.parse(F.serialize({...raw,kind:'space'}))
const house=F.parse(F.serialize({...raw,kind:'building',heightMm:4500}))
assert.equal(space.kind,'space')
assert.equal(house.kind,'building')
assert.deepEqual(F.parse(F.serialize(raw)),raw)
assert.throws(()=>F.read({...raw,kind:'road'}))
const model=R.create('my-house','drawing.1',0,0,0,0,F.placement(house))
const pavement=R.create('my-green','drawing.2',0,0,0,0,F.placement(space))
const document={...ATLAS.scene,objects:[model,pavement],drawings:{'drawing.1':house,'drawing.2':space}}
const changed=structuredClone(document)
changed.objects[0].options.drawingKind='space'
delete changed.objects[1].options.drawingKind
const [building,lot]=AtlasScene.decode(changed).objects
assert.ok(AtlasConstraints.isBuilding(building))
assert.equal(lot.options.drawingKind,'space')
assert.ok(AtlasConstraints.check([lot],null,building))
const road=R.create('street','road.straight',0,-7800,0,0,{repeat:4,roadWidthMm:7200})
assert.equal(AtlasFrontage.orient(building,[road]).rotation,180)
assert.equal(AtlasFrontage.orient(lot,[road]),null)
assert.ok(AtlasConstraints.check([road],null,{...building,position:[0,-5200,0]}))
assert.ok(!AtlasConstraints.check([road],null,building))
assert.ok(AtlasMapOrient.orient(building,[{kind:'road',points:[[-25000,-11500],[25000,-11500]],widthMm:7200}]))
const bench=R.create('bench','street_furniture.bench',0,0)
const guest=R.create('visitor','people.walking',1000,0,0,0,{liftMm:15})
const tree=R.create('tree','landscape.tree',3400,0)
assert.equal(AtlasConstraints.check([lot],null,bench),null)
G.settle([bench,guest,tree,lot],null,lot)
assert.deepEqual([bench,guest,tree].map(o=>o.position[2]),[100,115,100])
const high=structuredClone(lot)
high.options.heightMm=400
high.rotation=90
G.settle([bench,high,guest,tree],lot,high)
assert.deepEqual([bench,guest,tree].map(o=>o.position[2]),[400,415,0])
G.settle([bench,guest],high,null)
assert.deepEqual([bench,guest].map(o=>o.position[2]),[0,15])
const spacePlan={nameKo:'정원',color:'#aaccaa',details:[{x:.1,y:.2,w:.8,h:.3,color:'#eeeeee'}]}
const shape={kind:'site',assetId:'garden',points:[[-9000,-5000],[9000,-5000],[0,8000]],axisDeg:0,walkHeightMm:150,spacePlan}
const [site]=AtlasMapShapes.read([shape])
G.settle([bench,lot],null,lot,[site])
assert.equal(bench.position[2],250)
G.settle([bench],lot,null,[site])
assert.equal(bench.position[2],150)
assert.deepEqual(AtlasMapPresets.unpack(AtlasMapPresets.placement(site)).spacePlan,spacePlan)
assert.throws(()=>AtlasMapShapes.read([{...shape,spacePlan:{...spacePlan,color:'url(other)'}}]))
console.log('PASS · legacy files, trusted roles, facade orientation, floor height and mapped surface pattern')
