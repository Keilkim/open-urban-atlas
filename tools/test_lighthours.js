// node tools/test_lighthours.js
// The hours of the time strip, the way of the sun and the moon, the brightness
// and scenes from before any of them.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['bearing','catalog','inks','daylight'])require('../app/'+name)
const D=AtlasDaylight,{day,dusk,night}=D.presets,views=[45,135,225,315,0,70,100,203]
const reads=e=>{try{D.read(e);return true}catch{return false}}

// 1. The two new keys are optional whole numbers. An old scene stays as it is.
for(const e of [day,dusk,night,{...dusk,color:'#80e3da'}]){
 assert.deepEqual(D.read(e),e)
 assert.deepEqual(D.read({...e,brightness:70,clock:1000}),{...e,brightness:70,clock:1000})
}
assert.deepEqual(D.read({...day,somethingNew:1}),day)
for(const brightness of [-1,101,49.5,'50',null,NaN,Infinity,[50]])assert.ok(!reads({...day,brightness}),'brightness '+brightness)
for(const clock of [359,1441,600.5,'900',null,NaN])assert.ok(!reads({...day,clock}),'clock '+clock)
for(const k of Object.keys(day))assert.ok(!reads({...day,[k]:undefined}),'without '+k)

// 2. Colours of scenes from before, taken from the version without the strip.
const style={windowFill:'#cfe3ea',laneMarking:'#ffffff',roadFill:'#65727d',wall:'#efe0c4'}
const look=(environment,mode='original')=>{
 AtlasInks.current=()=>({mode})
 return D.lighting({style,view:45,environment:{...environment,shadow:0}},[{code:'x',html:'<path fill="#aa3322"/>',options:{},instanceId:'a'}],()=>[0,0]).c
}
for(const [e,sky,road,brick,room] of require('./light-before.json'))for(const more of [{},{brightness:50}]){
 const c=look({...e,...more})
 assert.deepEqual([c.sky,c.fills['#65727d'],c.fills['#aa3322'],c.rooms[3]],[sky,road,brick,room],JSON.stringify(e))
}

// 3. 낮, 노을 and 밤 are the lights they were, from wherever one looks.
const plain=({clock,...e})=>e
for(const view of views)for(const [minute,preset] of [[840,day],[1080,dusk],[1320,night]]){
 assert.deepEqual(D.at(minute,view),{...preset},minute+' seen from '+view)
 assert.equal(D.clock(preset),minute)
}
// The hour of a scene that only knows its sky goes on through the afternoon.
let hour=0
for(let time=0;time<=100;time++){
 const next=D.clock({...day,time})
 assert.ok(next>=hour&&next>=840&&next<=1320&&next%10===0)
 hour=next
}
// Every hour can be stored and is found again.
for(const view of views)for(let minute=D.first;minute<=D.last;minute+=10){
 const e=D.at(minute,view)
 assert.deepEqual(D.read(e),e)
 assert.equal(D.clock(e),minute)
}

// 4. The light moves in one line. It passes behind the drawing, not through the
// front, and shadows are out while the moon takes over.
for(const view of views)for(const [from,to] of [[D.first,D.moonrise-1],[D.moonrise,D.last]]){
 let last
 for(let minute=from;minute<=to;minute+=5){
  const [angle,length]=D.path(minute,view),spot=[length*Math.sin(angle),-length*Math.cos(angle)]
  assert.ok(length>=10&&length<=101)
  if(last)assert.ok(Math.hypot(spot[0]-last[0],spot[1]-last[1])<16,'jump at '+minute+' seen from '+view)
  last=spot
 }
}
for(const minute of [D.moonrise-1,D.moonrise])assert.ok(D.at(minute,45).shadow<=2)
const [,noon]=D.path(720,45)
assert.ok(noon<20&&D.path(480,45)[1]>70&&D.path(1080,45)[1]>90,'low in the morning and in the evening, high at noon')

// 5. What was set by hand stays when the strip moves, everything else follows.
const free={...day,sunX:60,sunY:-40}
assert.deepEqual(D.travel(free,1320,45),{...night})
const tuned=D.travel({...day,lamps:40,brightness:64,color:'#ff8040'},1320,45)
assert.deepEqual(tuned,{...night,lamps:40,brightness:64,color:'#ff8040'})
assert.equal(D.travel({...night,lamps:0},1080,45).lamps,0,'lamps that were put out stay out')
// Scenes of the old slider had no hour. Their lamps still follow.
assert.deepEqual(plain(D.travel({...day,time:25,lamps:29,windows:28},1320,45)),{...night})
assert.deepEqual(D.travel(D.travel(day,1130,45),840,45),{...day},'there and back')

// 6. Brighter and darker, by day and by night. A lamp keeps its light.
const sum=c=>c.slice(1).match(/../g).reduce((n,x)=>n+parseInt(x,16),0)
for(const e of [day,dusk,night]){
 let last=null
 for(const brightness of [0,20,40,50,60,80,100]){
  const c=look({...e,brightness}),now=[c.sky,c.fills['#65727d'],c.fills['#aa3322'],c.stripe].map(sum)
  if(last)assert.ok(now.every((n,i)=>n>=last[i])&&now[1]>last[1],'brightness '+brightness)
  assert.equal(c.light,look(e).light)
  last=now
 }
}
const moonlit=look({...night,brightness:100}),dark=look(night)
assert.ok(sum(moonlit.fills['#65727d'])>1.8*sum(dark.fills['#65727d']),'a moonlit night can be read')
assert.ok(sum(look({...night,brightness:0}).rooms[4])>.7*sum(dark.rooms[4]),'a lit window stays lit')
console.log('PASS · hours, way of sun and moon, hand-set light, brightness, scenes from before')
