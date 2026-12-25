// node tools/test_civic.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners','bearing',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude','facility',
 'daylight','civic','civicplans','buildings','mounts','suncast','scene'])require('../app/'+name)
const {types,preset,fronts,isPublic,matches,asked,title,choice,sizeOf}=AtlasLots
const {draw,spec,height,host}=AtlasBuildings,code='building.public'
const list=Object.keys(types).filter(isPublic),scene=AtlasInks.preset('diagram'),ink=AtlasInks.effective(scene,code)
const count=(html,part)=>html.split('data-part="'+part+'"').length-1
assert.deepEqual(new Set(list),new Set(Object.keys(AtlasCivic.plans)))
assert.equal(list.length,14)

// Every limit and ready size, turned and tilted: whole paths inside the box of
// the drawing, one step-free way in, and no part that leaves the footprint.
// Parts only touch: where two run into each other, neither is behind the other,
// and a wall on the ramp would close it.
const reach=(a,b,t,size)=>Math.min(a[t]+a[size]/2,b[t]+b[size]/2)-Math.max(a[t]-a[size]/2,b[t]-b[size]/2)
let drawings=0
for(const type of list){
 const {limits,sizes}=types[type],[W,D,F]=[limits.widthMm,limits.depthMm,limits.floors]
 const all=[0,1,2].flatMap(i=>[0,1].map(j=>({widthMm:W[i],depthMm:D[(i+j)%3],floors:F[i]}))).concat(Object.values(sizes).map(sizeOf))
 for(const size of all){
  for(const key of Object.keys(size))assert.ok(size[key]>=limits[key][0]&&size[key]<=limits[key][1],type+' '+key)
  const options={buildingType:type,...size},g=spec(options)
  assert.deepEqual([g.w,g.d,g.floors],[size.widthMm,size.depthMm,size.floors],type)
  const parts=AtlasCivic.boxes(g)
  for(const [i,b] of parts.entries()){
   for(const a of parts.slice(0,i))assert.ok(Math.min(reach(a,b,'x','w'),reach(a,b,'y','d'),Math.min(a.h,b.h)-Math.max(a.z,b.z))<=150,
    type+' has parts that run into each other at '+JSON.stringify([size,a,b]))
   assert.ok(b.w>0&&b.d>0&&b.h>b.z&&b.z>=0,type+' has an empty part')
   assert.ok(Math.abs(b.x)*2+b.w<=g.w+2&&Math.abs(b.y)*2+b.d<=g.d+2,type+' leaves its footprint at '+JSON.stringify(size))
  }
  const [body]=host(options)
  assert.ok(body.w>0&&body.top>0&&Math.abs(body.x)*2+body.w<=g.w&&Math.abs(body.y)*2+body.d<=g.d)
  for(const [view,pitch] of [[45],[135],[225],[315],[20],[70,55],[180],[270,20]]){
   AtlasBearing.setPitch(pitch)
   const {html,box:[x,y,w,h]}=draw({code,options},view,scene.style,ink)
   assert.doesNotMatch(html,/NaN|Infinity|undefined/)
   for(const [,X,Y] of html.matchAll(/M(-?\d+) (-?\d+)/g))assert.ok(+X>=x&&+X<=x+w&&+Y>=y&&+Y<=y+h,type+' is clipped')
   assert.equal(count(html,'block'),1)
   assert.equal(count(html,'outline'),1)
   if(view===45)assert.ok(count(html,'ramp')&&count(html,'door'),type+' needs a door and a ramp')
   drawings++
  }
  AtlasBearing.setPitch()
 }
}
// What stands behind is drawn first, from every side.
{
 const solid=(x0,x1,y0,y1,z0,z1,name)=>({x0,x1,y0,y1,z0,z1,name})
 const parts=[solid(0,10,0,10,0,10,'front'),solid(0,10,-20,0,0,30,'back'),solid(2,8,2,8,10,14,'roof')]
 const names=(bx,by)=>AtlasCivic.order(parts,bx,by).map(p=>p.name)
 assert.deepEqual(names(.5,.5),['back','front','roof'])
 assert.deepEqual(names(.5,-.5),['front','roof','back'])
}

// 체육시설의 설치·이용에 관한 법률 시행규칙 별표 1, by the people in a town.
const hall=types.gymnasium.sizes
for(const [name,area,top] of [['작게',1864,12400],['보통',2196,12800],['크게',2472,13500]]){
 const [w,d,floors]=hall[name],m2=w*d/1e6
 assert.ok(m2>=area&&m2<area+10,name)
 assert.equal(height({buildingType:'gymnasium',widthMm:w,depthMm:d,floors}),top)
}

// The everyday word finds the building, and names of sizes place that size.
for(const [word,type] of [['동사무소','community_center'],['소방서','fire_station'],['파출소','police_box'],
 ['지구대','police_box'],['화장실','public_toilet'],['노인정','senior_center'],['마을회관','senior_center'],
 ['구민체육관','gymnasium'],['공연장','culture_hall'],['미술관','museum'],['구청','city_hall'],['보건소','health_center']])
 assert.equal(choice(code,word),type,word)
assert.equal(asked('fire_station','소방서').floors,4)
assert.deepEqual(asked('police_box','경찰'),{})
assert.equal(title('fire_station','소방서'),'소방서')
assert.equal(title('fire_station','소방'),'119안전센터')
assert.deepEqual(matches(code,'없는말'),[])
assert.deepEqual(matches(code,'작게'),[])
assert.equal(matches(code,'공공건물').length,list.length)

// Public buildings keep their own front free of car ways. A change to one
// starts with its usual size, and older types never offer the yard.
for(const type of Object.keys(types)){
 const front=frontage=>preset(type,{buildingType:type,frontage}).frontage
 assert.equal(preset(type).frontDepthMm,fronts[preset(type).frontage][1])
 assert.equal(front('yard')==='yard',isPublic(type),type)
 assert.equal(front('garage')==='garage',!isPublic(type),type)
}
const small=preset('police_box'),large=preset('city_hall',small)
assert.deepEqual([large.widthMm,large.floors],[60000,10])
assert.equal(preset('police_box',{...small,widthMm:9000}).widthMm,9000)
assert.equal(preset('retail',{buildingType:'office',widthMm:9000}).widthMm,9000)

// A file keeps every public building, and one that is out of range is refused.
const objects=list.map((type,i)=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create('p'+i,code,i*90000,0,0,150,preset(type)),version,sha256}
})
const read=o=>AtlasScene.decode({...ATLAS.scene,objects:o})
assert.deepEqual(read(objects).objects,objects)
assert.throws(()=>read([{...objects[0],options:{...objects[0].options,floors:40}}]))
assert.throws(()=>read([{...objects[0],options:{...objects[0].options,buildingType:'office'}}]))
// Tanks and antennas have no place on a vault, tiles or a thin slab.
for(const o of objects){
 const spot=AtlasMounts.contact('building.rooftop.tank',o,[o.position[0]-9000,-9000,150],45,[o])
 assert.equal(!spot,AtlasCivic.bareRoof(o.options.buildingType),o.options.buildingType)
}
console.log(drawings+' drawings of '+list.length+' public buildings verified')
