// node tools/test_roadside.js
'use strict'
const assert=require('node:assert/strict')
global.window=globalThis
const R=global.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','snapping','roadjoins','alignment','assembly','constraints','plots'])require('../app/'+file)
const {check,planWidth}=AtlasConstraints
const station='transit.subway_entrance',signal='traffic_control.signal.assembly'
const at=(code,x=0,y=0,r=0)=>R.create('item',code,x,y,r,150)
const street=R.create('street','road.straight',0,0,0,0,{lengthMm:28000})
const walk=R.create('walk','sidewalk.paving',0,5100,0,0,{repeat:8})
const rotate=(item,r)=>({...item,rotation:(item.rotation+r)%360,position:R.rot(item.position,r)})
const bus=R.create('stop','transit.bus_stop.assembly',0,0)
const mast=R.create('pole','traffic_control.signal.pole',0,0,0,150)
for(const code of ['landscape.tree','landscape.sapling',signal,'street_furniture.streetlight']){
  assert.ok(check([bus],null,at(code)))
  assert.ok(check([at(code)],null,bus))
  assert.ok(check([mast],null,at(code)))
  assert.equal(check([bus],null,at(code,5000)),null)
}
assert.equal(check([bus],null,at('street_furniture.bench')),null)
assert.equal(check([bus],null,at('people.walking')),null)
for(const code of [station,'transit.subway_stairs','transit.subway_elevator','transit.subway_vent',
  'transit.bus_stop.assembly','transit.bus_stop.platform','transit.bus_stop.shelter',
  'traffic_control.signal.pole',signal,'street_furniture.bench','street_furniture.streetlight','street_furniture.bollard','landscape.grass',
  'landscape.zelkova','landscape.sapling','kit.bus','kit.metro']){
  const item=at(code)
  assert.equal(check([street],null,item)?.blockerId,street.instanceId,code)
  assert.equal(check([item],null,street)?.blockerId,item.instanceId,code)
  assert.equal(check([street],null,at(code,0,15000)),null,code)
  assert.equal(check([],null,item),null)
}
for(const code of ['vehicle.bus','people.walking','traffic_control.marking.arrow','crossing.zebra',
  'drainage.inlet','drainage.trench',R.crossing])
  assert.equal(check([street],null,at(code)),null,code)
for(const angle of [0,90,180,270]){
  const turn=o=>rotate(o,angle)
  const shelter=turn(R.create('shelter','transit.bus_stop.shelter',0,0))
  // Embedded fixtures reserve their actual rotated feet. Both placement
  // orders must report the root ID rather than a generated child path.
  for(const stop of [shelter,turn(bus)]){
    for(const [code,x,y] of [['kit.tree',1100,0],['kit.shade',-3000,0],['kit.shade',3050,0],
                            ['kit.taxi',3350,400],['street_furniture.shade',2350,0]]){
      const kit=turn(at(code,x,y))
      assert.equal(check([stop],null,kit)?.blockerId,stop.instanceId,code)
      assert.equal(check([kit],null,stop)?.blockerId,kit.instanceId,code)
      assert.equal(check([kit],kit,turn(at(code,x+100,y))),null)
    }
    assert.equal(check([stop],null,turn(at('kit.bus'))),null)
    assert.equal(check([stop],null,turn(at('people.walking'))),null)
  }
  const waiting=turn(at('kit.bus')),poleAt=(x,y)=>turn(R.create('post','utility.pole',x,y))
  assert.equal(check([waiting],null,poleAt(-550,-400))?.blockerId,'item')
  assert.equal(check([waiting],null,poleAt(2000,-400)),null)
  const partial=turn(at('kit.tree',3000)),inside=turn(at('kit.tree',1100))
  assert.equal(check([shelter,inside],inside,partial),null)
  assert.equal(check([shelter,partial],partial,inside)?.blockerId,'shelter')
  assert.equal(check([shelter],null,turn(at('street_furniture.shade',4800))),null)
  const roads=[turn(street),turn(walk)]
  assert.equal(check(roads,null,turn(at('street_furniture.shade',0,5100))),null)
  assert.ok(check(roads,null,turn(at('street_furniture.shade',0,5100,90))))
  const pole=turn(at(signal,0,3786,270))
  assert.equal(check(roads,null,pole),null) // Overhanging arm, base exactly on the edge.
  assert.ok(check(roads,pole,turn(at(signal,0,3785,270))))
  assert.equal(check(roads,null,turn(at('landscape.zelkova',0,4500))),null)
  assert.equal(check(roads,null,turn(at('transit.bus_stop.assembly',0,4900))),null)
  assert.ok(check(roads,null,turn(at('transit.bus_stop.assembly',0,4899))))
  const entry=turn(at(station,0,5100,90))
  assert.ok(check(roads,null,entry))
  const snap=AtlasAlignment.resolve(entry,roads,100,450)
  assert.deepEqual(snap.position,R.rot([0,5400,150],angle).map(n=>n||0))
  assert.equal(check(roads,null,{...entry,...snap}),null)
  assert.equal(AtlasAlignment.resolve(entry,roads,0,450),null)
}
// Four-way template, freehand bend and cut-away outer corner.
const hub=R.create('hub',R.junction,0,0)
assert.ok(check([hub],null,at(signal,3900,3900)))
assert.equal(check([hub],null,at(signal,5300,5300)),null)
const arm=(key,r)=>R.create(key,street.code,...R.rot([-7200,0],r).slice(0,2),r,0,{lengthMm:21600})
for(const r of [0,90,180,270]){
  const bend=[arm('a',r),arm('b',r+90)]
  assert.ok(check(bend,null,rotate(at(signal,-4100,-4100),r)))
  assert.equal(check(bend,null,rotate(at(signal,3100,3100),r)),null)
}
// A change can move the fixture with its support. Test the resulting
// geometry without treating the original street or fixture as fixed.
const item=at(station,0,5400,90),scene=[street,walk,item]
const move=(o,y)=>({...o,position:[0,y,0]})
assert.ok(AtlasAssembly.plan(scene,walk,move(walk,4700)).message)
assert.equal(AtlasAssembly.plan(scene,street,move(street,2400)).changes.length,3)
const wide=planWidth(scene,street,{...street,options:{...street.options,roadWidthMm:9600}})
assert.deepEqual(wide.changes.find(o=>o.instanceId==='item').position,[0,6600,150])
console.log('PASS · roadside facilities, signal bases, bends, station snapping and grouped edits')
