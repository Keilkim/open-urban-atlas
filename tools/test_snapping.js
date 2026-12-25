// Run from any directory with node tools/test_snapping.js. No browser or npm packages required.
'use strict'
const assert=require('node:assert/strict')
const R=require('../app/recipes')
const snap=require('../app/snapping')
assert.equal(globalThis.AtlasSnap,snap)
const {resolve,size}=snap
const road='road.straight', cross='crossing.assembly', junction='road.intersection.four_way'
const tile='sidewalk.paving', high='curb.straight.high', low='curb.straight.low'
let seq=0,contacts=0
const obj=(code,x=0,y=0,r=0,options={},z=0)=>R.create('t'+(++seq),code,x,y,r,z,options)
const world=(root,u,v)=>R.rot([u,v],root.rotation).slice(0,2).map((a,i)=>a+root.position[i])
function contact(test,targets,expected,angle,width,step=300,reach=250){
  const before=JSON.stringify([test,targets])
  const out=resolve(test,targets,step,reach)
  assert.deepEqual(out.position,[...expected,test.position[2]],test.code)
  assert.equal(out.rotation,angle)
  assert.equal(out.guide.length,2)
  for(const p of out.guide){
    assert.equal(p.length,3)
    assert.ok(p.every(Number.isFinite))
    assert.equal(p[2],test.position[2])
  }
  assert.notDeepEqual(...out.guide)
  assert.ok(/[가-힣]/u.test(out.label))
  assert.deepEqual(out.options,width?{...test.options,roadWidthMm:width}:test.options)
  assert.equal(JSON.stringify([test,targets]),before,'resolve must not edit inputs')
  contacts++
  return out
}
function fallback(test,targets,expected,step=300,reach=250){
  const out=resolve(test,targets,step,reach)
  assert.deepEqual(out.position,[...expected,test.position[2]])
  assert.equal(out.rotation,test.rotation)
  assert.deepEqual(out.options,test.options)
  assert.equal(out.label,'')
  assert.equal(out.guide,undefined)
  assert.ok(!out.blocked)
}

// The core geometry also works without the browser catalogue.
assert.deepEqual(size(obj(road,0,0,90,{repeat:3,roadWidthMm:6000})),[6000,21600])
assert.deepEqual(size(obj(high,0,0,270,{repeat:4})),[300,4800])
globalThis.window=globalThis
globalThis.Recipes=R
require('../app/catalog')
for(const code of Object.keys(ATLAS.items)){
  const dims=size(obj(code))
  assert.ok(dims.length===2&&dims.every(n=>Number.isFinite(n)&&n>0),code)
  assert.deepEqual(size(obj(code,0,0,90)),[dims[1],dims[0]],code)
}
assert.deepEqual(size(obj('vehicle.bus',0,0,270)),[2450,9600])
assert.deepEqual(size(obj(tile,0,0,90,{repeat:4})),[3000,12000])
assert.deepEqual(size(obj(road,0,0,0,{roadWidthMm:8900})),[7200,7200])

for(const W of [6000,7200,8400,9600]){
  for(const r of [0,90,180,270]){
    const target=obj(road,123,-257,r,{roadWidthMm:W,repeat:3})
    const hub=obj(junction,307,47,r,{roadWidthMm:W})
    const exit=W/2+15000
    assert.deepEqual(size(hub),[2*exit,2*exit])
    for(const sign of [-1,1]){
      const end=sign*10800
      const add=obj(road,...world(target,end+sign*7200+25,44),90,{repeat:2,roadWidthMm:6000},22)
      const chain=contact(add,[target],world(target,end+sign*7200,0),r,W)
      assert.deepEqual(chain.guide,[...[-1,1].map(t=>[...world(target,end,sign*t*W/2),22])])
      const join=obj(junction,...world(target,end+sign*exit+44,-72),180,{widthMm:4200,signals:false})
      contact(join,[target],world(target,end+sign*exit,0),180,W)
      for(const [code,half] of [[high,150],[low,150],[tile,1500]]){
        const hint=obj(code,...world(target,607,sign*(W/2+half+34)),0,{repeat:2},151)
        contact(hint,[target],world(target,600,sign*(W/2+half)),r)
      }
    }
    for(const turn of [0,90,180,270]){
      const angle=(r+turn)%360
      const arm={...hub,rotation:angle}
      const add=obj(road,...world(arm,exit+3605,15),180,{roadWidthMm:6000})
      contact(add,[hub],world(arm,exit+3600,0),angle,W)
      const sidewalk=obj(tile,...world(arm,exit+1520,W/2+1496))
      contact(sidewalk,[hub],world(arm,exit+1500,W/2+1500),angle)
    }
    const painted=obj(cross,...world(target,944,W/2-100),90,{widthMm:4200,signals:false},5)
    const out=contact(painted,[target],world(target,944,0),r,W)
    assert.deepEqual(out.guide,[-1,1].map(s=>[...world(target,944,s*W/2),5]))
    assert.deepEqual(size({...painted,...out}),r%180?[W,4200]:[4200,W])
    for(const code of [tile,high,low]){
      const w=code===tile?3000:1200
      const row=obj(code,124,-535,r,{repeat:3})
      for(const s of [-1,1]){
        const more=obj(code,...world(row,s*w*2.5+8,33),0,{repeat:2},150)
        contact(more,[row],world(row,s*w*2.5,0),r)
      }
    }
  }
}

const main=obj(road,0,0,0,{roadWidthMm:8400})
fallback(obj(road,7212.5,-8.4,90,{repeat:1},73),[main],[7212.5,-8.4],0)
fallback(obj(road,7464,0),[main],[7464,0])
fallback(obj(road,7211,15),[main],[7200,0],300,0)
fallback(obj(cross,143,4280),[main],[143,4280])
fallback(obj(cross,3890,70),[main],[3900,70])
fallback(obj(cross,0,900),[obj(junction)],[0,900])
fallback(obj('landscape.tree',7222,70,90,{},150),[main],[7200,70])
fallback({...main,position:[7222,70,37]},[main],[7200,70])
fallback(obj(low,1196,16),[obj(high)],[1200,0])
contact(obj('curb.transition.left',1196,16),[obj(high)],[1200,0],0)
contact(obj('curb.transition.right',1196,16),[obj(low)],[1200,0],0)
contact(obj(tile,17,3007),[obj(tile)],[0,3000],0)
contact(obj(high,1150,4362),[main,obj(high,0,4350)],[1200,4350],0)
const nearer=obj(road,-30,60,0,{roadWidthMm:6000})
contact(obj(road,7175,59),[main,nearer],[7170,60],0,6000)
for(const step of [100,300,600,1200]){
  fallback(obj('people.walking',step*1.25,-step*1.85),[main],[step*1.25,-step*1.85],step)
  fallback(obj('people.walking',step+8,-2*step-7),[main],[step,-2*step],step)
  fallback(obj('people.walking',step+8,-2*step-7),[main],[step+8,-2*step-7],0)
}
console.log('PASS • 자동 접합 '+contacts+'건, 전 코드 회전 크기, 자유 배치·격자·제외 조건')

for(const walkHeightMm of [0,100,150,200]){
 for(const roadWidthMm of [6000,7200,8400,9600]){
  const hub=obj(junction,0,0,0,{roadWidthMm,walkHeightMm})
  for(const r of [0,90,180,270])for(const side of [-1,1]){
   const goal=R.rot([roadWidthMm/2+16500,side*(roadWidthMm/2+1500)],r)
   const tile= obj('sidewalk.paving',goal[0],goal[1],r)
   assert.equal(resolve(tile,[hub],300,400).options.walkHeightMm,walkHeightMm)
   tile.options.walkHeightMm=100
   assert.equal(resolve(tile,[hub],300,400).options.walkHeightMm,100)
  }
 }
}
console.log('PASS • 128개 접합부 높이 상속 및 개별 선택 유지')

// A standalone zebra follows the same deck and orientation as an assembly.
const zebra='crossing.zebra',ramp='curb.ramp',beforeSeparate=contacts
for(const r of [0,90,180,270]){
  for(const w of [3000,4500,6000,7200,8400,9600]){
    const street=obj(road,325,-180,r,{roadWidthMm:w,repeat:2})
    const paint=obj(zebra,...world(street,887,w/2-100),180,{widthMm:3600},5)
    const out=contact(paint,[street],world(street,900,0),r,w)
    assert.deepEqual(size({...paint,...out}),r%180?[w,3600]:[3600,w])
    fallback(obj(zebra,...world(street,0,w/2+175)),[street],world(street,0,w/2+175),0)
  }
}
fallback(obj(zebra,211,4673),[main],[211,4673])

// Both a click on the boundary and a drop at the centre of a real ramp
// should register. Its +Y must face the outside of the supporting tile.
const layout=require('../app/contacts')
for(const file of ['constraints','striping','ground','cornercuts','curbbrush'])require('../app/'+file)
for(const targets of [[],[obj(road)],[obj(tile,0,5100,0,{walkHeightMm:0}),obj(road)]]){
 fallback(obj(ramp,137,3654,90,{widthMm:2400},50),targets,[137,3654],100)
}
fallback(obj(ramp,8,1496,90),[obj(tile)],[8,1496],0)
fallback(obj(ramp,137,1496,90),[obj(tile)],[137,1500],100,0)
for(const r of [0,90,180,270])for(const repeat of [1,3]){
  const block=obj(tile,131,-272,r,{repeat,walkHeightMm:150})
  for(const turn of [0,90,180,270]){
    const dir=(r+turn)%360,face={...block,rotation:dir}
    const edge=turn%180?1500*repeat:1500
    for(const inset of [0,1050]){
      const hint=obj(ramp,...world(face,321,edge-inset),(dir+90)%360)
      const out=contact(hint,[block],world(face,300,edge-1050),dir)
      const landing=layout.resolve([block,{...hint,...out}]).ramps.get(hint.instanceId)
      assert.equal(landing?.height,150)
      assert.equal(landing?.id,block.instanceId)
    }
    const adjacent=obj(tile,...world(face,0,edge+1500),(dir+90)%360)
    const seam=obj(ramp,...world(face,0,edge-50))
    fallback(seam,[adjacent,block],seam.position.slice(0,2),100,250)
    // At low zoom the outside edge around the corner is also within
    // reach. This may snap sideways but never onto the shared edge.
    const wide=resolve(seam,[block,adjacent],100,1200)
    if(wide.guide)assert.notEqual(wide.rotation%180,dir%180)
    const street=obj(road,...world(face,0,edge+3600),dir,{repeat:3})
    // Near a corner the end edge is closer, but an adjacent road wins.
    const half=turn%180?1500:1500*repeat
    const nearCorner=obj(ramp,...world(face,half-300,edge-1200))
    for(const targets of [[street,block],[block,street]]){
      // Even a drop near the tip must keep the whole 1.8 m lip on the sidewalk.
      const out=contact(nearCorner,targets,world(face,half-900,edge-1050),dir)
      assert.equal(out.label,'경계석 턱낮춤')
    }
  }
}
console.log('PASS • 단품 횡단보도·독립 턱낮춤 '+(contacts-beforeSeparate)+'건, 4방향·안쪽 이음매 제외·차도 우선')

// Each junction exit meets two different corners. Inherit the adjoining
// height, including zero, without carrying it over to the other side.
for(const rotation of [0,90,180,270]){
 const heights=[0,100,150,200]
 const arms=Object.fromEntries(heights.map((walkHeightMm,i)=>[i,{walkHeightMm}]))
 const hub=obj(junction,0,0,rotation,{arms,walkHeightMm:100})
 for(let i=0;i<4;i++)for(const side of [-1,1]){
  const [x,y]=R.rot([20100,side*5100],rotation+90*i)
  const out=resolve(obj(tile,x,y),[hub],100,500)
  assert.equal(out.options.walkHeightMm,heights[(i+(side<0?3:0))%4])
 }
}
console.log('PASS · 32 junction exit height matches')

// Assembly placement needs a continuous straight deck for the full paint,
// even when the centreline is hidden by a bend or a junction.
require('../app/roadjoins')
const fit=snap.crossingFit
assert(!snap.hasRoad([obj(junction),obj('road.curve'),obj('road.alley')]))
assert(snap.hasRoad([obj(road)]))
for(const r of [0,90,180,270]){
  const a=obj(road,100,-300,r,{roadWidthMm:9600})
  const b=obj(road,...world(a,7200,0),(r+180)%360,{roadWidthMm:9600})
  const at=(x,y)=>obj(cross,...world(a,x,y),0,{widthMm:3600})
  const result=fit(at(3600,4500),[a,b])
  assert.equal(result.options.roadWidthMm,9600)
  assert.equal(result.rotation,r)
  assert.deepEqual(result.position,[...world(a,3600,0),0])
  const kit={...at(3600,0),rotation:r,options:result.options}
  const legacy=at(-20000,0)
  const blocks=[a,b,kit,legacy]
  assert.deepEqual(snap.lostCrossings(blocks,[b,kit,legacy]),[kit])
  assert.deepEqual(snap.lostCrossings(blocks,[a,kit,legacy]),[kit])
  const single=obj(road,...world(a,3600,0),r,{roadWidthMm:9600,lengthMm:14400})
  assert.deepEqual(snap.lostCrossings(blocks,[single,kit,legacy]),[])
  assert.deepEqual(snap.lostCrossings(blocks,[a,{...b,position:[...world(a,7200,0),150]},kit,legacy]),[kit])
  assert(!fit(at(3600,0),[a]))
  assert(!fit(at(3600,0),[a,{...b,position:[...world(a,7300,0),0]}]))
  assert(!fit(at(3600,0),[a,{...b,options:{roadWidthMm:7200}}]))
  assert(!fit(at(3600,0),[a,{...b,position:[...world(a,7200,0),150]}]))
  assert(!fit(at(0,5200),[a],100,300))
  assert.deepEqual(fit(at(0,5000),[a],100,250).position,a.position)
  const straight=obj(road,0,0,r,{lengthMm:42000})
  const branch=obj(road,0,0,(r+90)%360,{lengthMm:42000})
  const crossingAt=x=>obj(cross,...world(straight,x,0))
  assert(!fit(crossingAt(0),[straight,branch]))
  for(const side of [-1,1]){
    assert(!fit(crossingAt(side*10700),[straight,branch]))
    assert(fit(crossingAt(side*11200),[straight,branch]))
  }
  const bend=[obj(road,...world(straight,8400,0),r,{lengthMm:24000}),
    obj(road,...world(straight,0,8400),(r+90)%360,{lengthMm:24000})]
  assert(!fit(crossingAt(8000),bend))
  assert(fit(crossingAt(12500),bend))
}
console.log('PASS · crossing assemblies need a continuous straight deck in all four directions')

// A street or a sidewalk that is moved keeps its direction, and a lot is no
// sidewalk: a street that is carried over one does not turn to run along it.
for(const r of [0,90,180,270]){
  const across=(r+90)%360,back=(r+180)%360
  const walk=obj(tile,0,0,r,{repeat:8,walkHeightMm:150}),lot=obj(tile,0,0,r,{site:true,walkHeightMm:150})
  const beside=a=>obj(road,...world(walk,0,5200),a,{roadWidthMm:7200})
  assert.equal(resolve(beside(across),[walk],100,600).rotation,r)
  assert.equal(resolve(beside(across),[walk],100,600,false).rotation,across)
  const along=resolve(beside(back),[walk],100,600,false)
  assert.equal(along.rotation,back)
  assert.deepEqual(along.position,[...world(walk,0,5100),0])
  for(const turns of [true,false]){
    const out=resolve(beside(across),[lot],100,600,turns)
    assert.deepEqual([out.rotation,out.label],[across,''])
  }
  const strip=a=>obj(tile,...world(walk,0,3100),a,{repeat:8,walkHeightMm:150})
  assert.equal(resolve(strip(across),[walk],100,600,false).rotation,across)
  assert.deepEqual(resolve(strip(back),[walk],100,600,false).position,[...world(walk,0,3000),0])
  assert.equal(resolve(strip(r),[lot],100,600,false).label,'대지 옆에 맞춤')
}
// An arm that is pulled a little and springs back is the same as before.
for(const set of [obj(junction,0,0),obj(junction,0,0,90,{roadWidthMm:7200})])for(const options of [{lengthMm:20000},{lengthMm:20000,roadWidthMm:7200}]){
  const arm=obj(road,28600,0,0,options),back=resolve({...arm,position:[28600,700,0]},[set],100,900,false)
  assert.deepEqual([back.position,back.rotation,back.options],[arm.position,arm.rotation,options])
  assert.equal(resolve({...arm,position:[28600,700,0],options:{lengthMm:20000,roadWidthMm:6000}},[set],100,900,false).options.roadWidthMm,7200)
}
console.log('PASS · what is moved keeps its direction, a lot does not turn a street')

// A crossing that is let go off its street, past an end or on another crossing goes
// to the nearest spot that has room for it, the signals and the dropped kerbs.
{
  const spot=snap.crossingSpot
  let found=0
  for(const r of [0,90,180,270]){
    const a=obj(road,400,-900,r,{lengthMm:40000}),b=obj(road,...world(a,0,30000),r,{lengthMm:40000,roadWidthMm:9600})
    const at=(x,y,options={})=>({...obj(cross,...world(a,x,y),0,{widthMm:3000,...options}),instanceId:'moved'})
    const there=(x,options={},id='there')=>({...obj(cross,...world(a,x,0),r,{widthMm:3000,roadWidthMm:7200,...options}),instanceId:id})
    const go=(item,objects,reach=60000)=>spot(item,objects,{reach,step:100})
    const is=(result,x,y=0)=>{
      assert.deepEqual(result?.position.map(n=>Math.round(n)+0),[...world(a,x,y),0].map(n=>Math.round(n)+0))
      assert.equal(result.rotation,r);found++
    }
    is(go(at(5000,9000),[a,b]),5000)
    is(go(at(5000,-52000),[a,b]),5000)
    assert.equal(go(at(5000,-52000),[a,b],40000),undefined)
    // The hand is nearer to the other street, whose width it takes.
    is(go(at(-2000,21000),[a,b]),-2000,30000)
    assert.equal(go(at(-2000,21000),[a,b]).options.roadWidthMm,9600)
    // Past the end the whole band has to stay on the street.
    for(const side of [-1,1])is(go(at(side*26000,2000),[a]),side*18500)
    // Beside another one, on the side of the hand and with room for the masts.
    for(const side of [-1,1]){
      is(go(at(3000+side*400,side*3000),[a,there(3000)]),3000+side*6000)
      is(go(at(3000+side*400,0,{signals:false}),[a,there(3000,{signals:false})]),3000+side*3000)
      is(go(at(3000+side*400,0,{widthMm:6000}),[a,there(3000)]),3000+side*7500)
    }
    // Sidewalks take the room for the landings, too.
    const walks=[-5100,5100].map(y=>obj(tile,...world(a,0,y),r,{lengthMm:40000,walkHeightMm:150}))
    for(const side of [-1,1])is(go(at(side*200,0),[a,...walks,there(0)]),side*6000)
    // Two that stand close together leave no room between them.
    const pair=[a,there(-3000),there(3000,{},'next')]
    is(go(at(300,0),pair),9000)
    is(go(at(-300,0),pair),-9000)
    for(const item of [at(300,0),at(-300,6000),at(18000,9000)])assert.equal(snap.crossingTaken({...item,...go(item,pair)},pair),null)
    // Near an end there is only one side left. A full street has no spot at all.
    is(go(at(18000,0),[a,there(17000)]),11000)
    const short={...a,options:{lengthMm:8000}}
    assert.equal(go(at(300,0),[short,there(0)]),undefined)
    // The mouth of a side street is no place for one.
    const side=obj(road,...world(a,0,15000),(r+90)%360,{lengthMm:30000}),out=go(at(500,9000),[a,side])
    assert.equal(out.rotation%180,(r+90)%180)
  }
  console.log('PASS · '+found+' crossings that were let go off their street or on another crossing')
}
