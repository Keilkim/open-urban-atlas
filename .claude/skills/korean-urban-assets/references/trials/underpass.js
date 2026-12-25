/* eslint-disable */
// Trial. Proves a two-lane road that dips under a street: 8 % ramps of 70 m, 4.7 m clear, 0.9 m deck,
// 162 m in all. The far wall, the lanes and the leaning traffic come out right from all four views.
// Needs raised.js first, then opening.js.
()=>{
const deep=-5600,flat=11000,run=70000,E=flat+run,w=4000
const z=x=>Math.min(0,Math.max(deep,deep+(Math.abs(x)-flat)*.08))
const road='#e6e5e3',side='#d9d7d3',faces=[]
const lane=(a,b)=>{const out=[];for(let x=a;x<b;x+=8000)out.push([[x,0,z(x)],[Math.min(x+5000,b),0,z(Math.min(x+5000,b))]]);return out}
for(const [a,b] of [[-E,-flat],[-flat,flat],[flat,E]])
 faces.push({ring:[[a,-w,z(a)],[b,-w,z(b)],[b,w,z(b)],[a,w,z(a)]],fill:road,edge:14,lineColor:'#ffffff',lineWidth:130,
  lines:lane(a,b).concat([[[a,-w+400,z(a)],[b,-w+400,z(b)]],[[a,w-400,z(a)],[b,w-400,z(b)]]])})
for(const s of [-1,1]){
 const joints=[];for(let x=-E+5000;x<E;x+=5000)joints.push([[x,s*w,z(x)],[x,s*w,0]])
 faces.push({ring:[[-flat,s*w,deep],[flat,s*w,deep],[E,s*w,0],[-E,s*w,0]],fill:side,lines:joints,layer:-1})
}
spikeCuts.push({position:[0,0],rotation:0,rim:[[-E,-w,0],[E,-w,0],[E,w,0],[-E,w,0]],middle:[0,0],has:(x,y)=>Math.abs(x)<E&&Math.abs(y)<w,faces})
const L=AtlasLevels,half=6600+3000
spikeSolids.push({id:'under-deck',position:[0,0,0],solid:L.box(-half,half,-w,w,-900,0),art:{kind:'solid',pieces:[{profile:[[-half,-900],[half,-900],[half,0],[-half,0]],y0:-w,y1:w}]}})
const rail=(id,x0,x1,y0,y1,z0)=>spikeSolids.push({id,position:[0,0,z0],solid:L.box(Math.min(x0,x1)-30,Math.max(x0,x1)+30,Math.min(y0,y1)-30,Math.max(y0,y1)+30,0,1100),art:{kind:'rail',floor:[[x0,y0,0],[x1,y1,0]]}})
for(const s of [-1,1]){
 rail('deckrail'+s,s*(half-100),s*(half-100),-w,w,150)
 for(const t of [-1,1])rail('edge'+s+t,s*half,s*(E-16000),t*(w+60),t*(w+60),0)
}
spikeRamps.push({slope:.08,has:([x,y,h])=>x>flat&&x<E&&Math.abs(y)<w&&h<0},{slope:-.08,has:([x,y,h])=>x<-flat&&x>-E&&Math.abs(y)<w&&h<0})
}
