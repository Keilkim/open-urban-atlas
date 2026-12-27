// node tools/test_sizes.js
// Every row of the size table gets the same checks. A new row needs no new test.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','mountains','bearing','catalog','mapmodels','kits','levels','overpass','streams','avenue','shelterparts','shelter','inks','striping','contacts','roadjoins','sidecorners',
 'lots','buildings','forecourt','access','ground','snapping','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','mounts','handles','scene'])require('../app/'+name)

const S=AtlasSizes,H=AtlasHandles
const load=(code,options)=>{
 const {version,sha256}=ATLAS.items[code]
 return AtlasScene.decode({...ATLAS.scene,objects:[{...Recipes.create('a',code,0,0,0,0,options),version,sha256}]})
}
let sizes=0,drawings=0
for(const [code,axes] of Object.entries(S.rows)){
 const dims=ATLAS.items[code].design.dimensions
 for(const a of axes){
  const allowed=a.values||[a.min,a.length,a.max],seen=new Set()
  if(a.axis!=null)assert.equal(dims[a.axis],a.length,code+' '+a.key+': the default must equal the size in art/*.json')
  if(a.values){
   if(a.names)assert.equal(a.names.length,a.values.length)
   if(a.axis==null)assert.ok(a.values.includes(a.length))
   else{
    assert.equal(a.centered,true,code+' '+a.key+': named steps need centered:true')
    assert.deepEqual([a.values[0],a.values.at(-1)],[a.min,a.max])
   }
  }
  for(const n of allowed){
   const scene=load(code,{[a.key]:n}),[item]=scene.objects
   assert.equal(S.of(code,item.options)[a.key],n,'saving keeps '+a.key+' '+n)
   assert.deepEqual(AtlasScene.decode(scene),scene)
   const grip=H.spans(item).find(s=>s.key===a.key)
   assert.equal(grip?.length,a.axis==null?undefined:n)
   if(a.axis===0||a.axis===1){
    const box=AtlasConstraints.bounds(item)
    assert.equal(box[a.axis+2]-box[a.axis],n,'collisions use the chosen size')
    assert.equal(AtlasSnap.size(item)[a.axis],n,'snapping uses the chosen size')
   }
   for(const view of [45,135,225,315,20,90]){
    const drawn=AtlasMapModels.draw(code,view,1,item.options)
    // A structure is drawn in place, see levels.js.
    if(!drawn){assert.ok(AtlasLevels.has(item),code+' has no drawing');seen.add(n);continue}
    const {body,bounds}=drawn
    assert.ok(bounds.every(Number.isFinite)&&!body.includes('NaN'),code+' '+n+' at '+view)
    if(view===45)seen.add(body)
    drawings++
   }
   sizes++
  }
  assert.ok(seen.size>1,code+' '+a.key+': the drawing does not use p.size.'+a.key)
  assert.throws(()=>load(code,{[a.key]:typeof a.length==='string'?3000:'3000'}),/값/)
  assert.equal(S.fit(a,NaN),a.length)
  if(!a.values){
   const kept={[a.key]:a.max}
   S.choose(code,kept,{dataset:{size:a.key},value:'',valueAsNumber:NaN})
   assert.equal(kept[a.key],a.max,'an emptied field keeps the size')
  }
  if(a.axis==null)continue
  // A grip stops at the ends and lands on an allowed size.
  const item=load(code,{}).objects[0],info=H.spans(item).find(s=>s.key===a.key)
  for(const travel of [-1e6,-1234,777,1e6]){
   const n=H.resized(item,info,1,travel,0).options[a.key]??a.length
   assert.equal(S.fit(a,n),n,'grip leaves an allowed size: '+n)
  }
  // The size that is said after typing is the size that it has.
  for(let i=0;i<=40&&a.max;i++){
   const mm=Math.round(a.min-a.step+(a.max-a.min+2*a.step)*i/40),options={},scale=a.unit?1:1000
   const field={dataset:{size:a.key},value:String(mm/scale),valueAsNumber:mm/scale},said=S.typed(code,options,field)
   S.choose(code,options,field)
   assert.ok(Math.abs(said.to*scale-S.of(code,options)[a.key])<1e-6,code+' '+a.key+' '+mm+': says '+said.to)
   assert.equal(said.same,S.of(code,options)[a.key]===a.length)
   assert.equal(S.typed(code,options,field).same,true)
  }
  // Careless typing and scenes saved under other limits.
  assert.equal(S.fit(a,-5),a.min)
  assert.equal(S.fit(a,1e9),a.max)
  assert.equal(S.of(code,load(code,{[a.key]:a.max*3}).objects[0].options)[a.key],a.max)
 }
 // Named sets of sizes: inside the limits, shown in the panel, and leaving other sizes alone.
 const kinds=Object.entries(S.kinds[code]||{}),keys=new Set(kinds.flatMap(([,kind])=>Object.keys(kind)))
 if(kinds.length)assert.deepEqual(kinds[0][1],{},code+': the first name is the default size')
 for(const key of keys)assert.ok(axes.some(a=>a.key===key),code+': no row for '+key)
 for(const a of axes){
  // The hand that holds another one is used by the sets of people instead.
  const inSet=Object.values(Recipes.company).some(all=>all.some(([,looks])=>Object.hasOwn(looks,a.key)))&&code==='people.walking'
  assert.ok(a.label||keys.has(a.key)||inSet,code+' '+a.key+': without a label some name or set must use it')
  assert.equal(S.controls(code,{}).includes('data-size="'+a.key+'"'),!!a.label)
 }
 const free=axes.find(a=>!keys.has(a.key)&&a.max)
 for(const [name,kind] of kinds){
  const options=free?{[free.key]:free.max}:{}
  for(const a of axes)if(keys.has(a.key))options[a.key]=a.values?.at(-1)??a.max
  S.choose(code,options,{dataset:{size:''},value:name})
  assert.deepEqual(options,{...free&&{[free.key]:free.max},...kind},code+' '+name+': outside the limits, or equal to a default')
  assert.deepEqual(load(code,options).objects[0].options,options)
  assert.ok(S.controls(code,options).includes('selected>'+name+'<'),code+' '+name)
 }
 assert.equal(S.key(code,{}),'')
}
// Floors people stand on. With railings (p.layer) they are painted between its two halves.
const projected=(item,view)=>{
 const [a,b,h]=Recipes.rot(item.position,view-45)
 return {...item,x:(a-b)*.8660254,y:(a+b)/2-h,angle:(item.rotation+view)%360,depth:(a+b)/2,ground:5,key:item.code,box:[-1e5,-1e5,2e5,2e5]}
}
for(const [code,height] of Object.entries(S.stand)){
 const [w,d,h]=ATLAS.items[code].design.dimensions
 assert.ok(height>=0&&height<=h,code+': the floor is higher than the drawing')
 assert.ok(height||AtlasShelterParts[code],code+': a roof with people under it needs two halves, see p.layer')
 for(const rotation of [0,90,180,270]){
  const deck=Recipes.create('deck',code,0,0,rotation)
  const person=(x,y)=>{
   const [a,b]=Recipes.rot([x,y],rotation)
   return Recipes.create('person','people.walking',a,b,0,AtlasGround.surface([deck],[a,b,0]).z)
  }
  const on=[1,-1].flatMap(i=>[1,-1].map(j=>person(i*(w/2-100),j*(d/2-100))))
  const beside=[person(w/2+300,0),person(-w/2-300,0),person(0,d/2+300),person(0,-d/2-300)]
  assert.ok(on.every(p=>p.position[2]===height)&&beside.every(p=>!p.position[2]),code+': the height people stand at')
  if(AtlasShelterParts[code])for(const view of [45,135,225,315]){
   const keys=p=>AtlasShelter.order([deck,p].map(o=>projected(o,view)).sort((a,b)=>a.depth-b.depth)).map(o=>o.key)
   for(const p of on)assert.deepEqual(keys(p),[code+'-rear',p.code,code+'-front'])
   for(const p of beside)assert.equal(keys(p).at(-1)===p.code,projected(p,view).depth>0,code+': beside the floor at '+view)
  }
 }
}
console.log('PASS ·',Object.keys(S.rows).length,'resizable drawings,',sizes,'sizes,',drawings,'drawings and',Object.keys(S.stand).length,'floors agree in art, grips, collisions, snapping, paint order and saved scenes')
