/* eslint-disable */
// Trial. Proves one bank of a big river: an upright wall down from the street, a wide flat 둔치 with
// a walk and a bicycle road, a quay edge, a floating dock and a tour boat of 20 m.
// The side without a far bank needs `sheet` and `reach` in the cut. Needs opening.js and banks.js.
()=>{
const B=spikeBank,L=AtlasLevels,X=24000,flood=-2700,deep=-3700,quay=16000,edge=31000
const water=B.ripples(B.flat(-X,X,quay,edge,deep,'#cfe2ef',{edge:0}),-X,X,quay,edge,deep,80,5)
const band=(y0,y1,fill,step)=>B.flat(-X,X,y0,y1,flood,fill,{layer:.5,edge:16,lines:step?B.joints(-X,X,y0,y1,flood,step):[],lineColor:'#d5d1c9',lineWidth:12})
const bike=band(6200,9200,'#e4e2de');bike.lines=[];for(let x=-X+900;x<X-1600;x+=3200)bike.lines.push([[x,7700,flood],[x+1600,7700,flood]]);bike.lineColor='#ffffff';bike.lineWidth=70
const down=B.stairs('y',0,-15000,-10800,0,flood)
const faces=[B.wall(-X,X,0,flood,0),B.flat(-X,X,0,quay,flood,'#e6eede',{lines:[]}),band(9200,11400,'#f1efeb',1200),bike,{...B.wall(-X,X,quay,deep,flood,450),out:[0,1]},water,
 ...down.steps,down.cheek(-15000),down.cheek(-10800)]
for(const e of [-X,X])faces.push({ring:[[e,0,0],[e,0,flood],[e,quay,flood],[e,quay,deep],[e,edge,deep],[e,edge,0]],fill:'#f7f6f4',layer:-1,edge:0})
const end=e=>[[e,0,0],[e,0,flood],[e,quay,flood],[e,quay,deep],[e,edge,deep]]
spikeCuts.push({position:[0,0],rotation:0,edge:0,rim:[[-X,0,0],[X,0,0],[X,edge,0],[-X,edge,0]],middle:[0,9000],sheet:[...end(-X),...end(X).reverse()],
 reach:[[-X-3e4,0,0],[X+3e4,0,0],[X+3e4,edge+3e4,0],[-X-3e4,edge+3e4,0]],has:(x,y)=>Math.abs(x)<X&&y>0&&y<edge,faces})
for(const [name,x0,x1] of [['a',-X,-15100],['b',-10700,X]])spikeSolids.push(B.rail('wallrail-'+name,x0,-70,x1,-70))
// Floating dock with a gangway, then a tour boat of 20 m.
const deck=(id,x0,x1,y0,y1,z,t)=>({id:'under-'+id,position:[0,0,z],...B.box(x0,x1,y0,y1,0,t)})
spikeSolids.push(deck('dock',-6000,8000,19000,22000,deep,700),deck('gang',-3000,-1200,quay,19000,deep+700,200))
// The boat is a stack of parts that never overlap, so the order of drawing is always clear.
const at=[3500,24800],part=(id,profile,y,tint)=>{
 const xs=profile.map(p=>p[0]);const zs=profile.map(p=>p[1])
 spikeSolids.push({id:'under-boat-'+id,position:[at[0],at[1],deep],solid:L.prism(profile,-y,y),tint,art:{kind:'solid',top:'sidewalkFill',pieces:[{profile,y0:-y,y1:y}]},length:[Math.min(...xs),Math.max(...xs),Math.min(...zs)]})
}
const slab=(x0,x1,z0,z1)=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],glass={curbFill:'#c8dcf1',sidewalkFill:'#c8dcf1'},roof={curbFill:'#e9f0f9',sidewalkFill:'#e9f0f9'}
part('hull',[[-7000,1300],[-6200,0],[5600,0],[7600,1500],[7600,1501],[-7000,1301]],2000)
part('sill',slab(-5600,4600,1510,1900),1550);part('glass',slab(-5600,4600,1900,2900),1550,glass);part('top',slab(-5900,4900,2900,3150),1700)
for(const x of [-4300,-1500,1300])for(const y of [-1300,1300])spikeSolids.push({id:'under-post'+x+y,position:[at[0]+x,at[1]+y,deep],...B.box(-50,50,-50,50,3150,5150)})
part('roof',slab(-4700,1700,5150,5260),1600,roof)
}
