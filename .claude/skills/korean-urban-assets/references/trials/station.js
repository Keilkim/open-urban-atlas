/* eslint-disable */
// Trial. Proves that a station over the road can be plain boxes in one painting order: hall on the
// second floor, side platforms on the third, a train, and a footbridge beside it for the stairs.
// Needs raised.js. The platform is 28 m long here, a real one for six cars is 125 m.
()=>{
const L=AtlasLevels,rect=(x0,x1,z0,z1)=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]]
const box=(id,x0,x1,y0,y1,z0,z1,top)=>spikeSolids.push({id,position:[0,0,0],solid:L.box(x0,x1,y0,y1,z0,z1),art:{kind:'solid',top,pieces:[{profile:rect(x0,x1,z0,z1),y0,y1}]}})
const pane=(id,a,b,z)=>spikeSolids.push({id,position:[0,0,z],solid:L.box(Math.min(a[0],b[0])-30,Math.max(a[0],b[0])+30,Math.min(a[1],b[1])-30,Math.max(a[1],b[1])+30,0,1100),art:{kind:'rail',floor:[[...a,0],[...b,0]]}})
const X=14000,Y=8000,two=5500,three=9600,edge=three+1500
for(const x of [-10500,0,10500])for(const y of [-1200,1200])box('col'+x+y,x-500,x+500,y-500,y+500,0,4700)
box('two',-X,X,-Y,Y,4700,two,'sidewalkFill')
for(const [i,a,b] of [[0,[-X+100,-Y+100],[X-100,-Y+100]],[1,[-X+100,Y-100],[X-100,Y-100]],[2,[-X+100,-Y+100],[-X+100,Y-100]]])pane('hall'+i,a,b,two)
for(const x of [-12500,-4200,4200,12500])for(const y of [-6900,6900])box('post'+x+y,x-250,x+250,y-250,y+250,two,8800)
// Third floor: track bed and two side platforms, each with its own volume.
for(const [i,a,b] of [[0,-32000,-X],[1,-X,X],[2,X,32000]]){
 const wide=i===1?6700:2700
 box('bed'+i,a,b,-wide,wide,8800,three)
 for(const y of [-1950,1950])for(const s of [-1,1])box('track'+i+y+s,a,b,y+s*720-60,y+s*720+60,three,three+180,'metalFill')
}
for(const s of [-1,1]){
 box('platform'+s,-X,X,s>0?2700:-6700,s>0?6700:-2700,three,edge,'sidewalkFill')
 pane('fence'+s,[-X,s*6600],[X,s*6600],edge)
 for(const x of [-11000,-3700,3700,11000])box('leg'+s+x,x-130,x+130,s*5600-130,s*5600+130,edge,14900)
 for(const [i,a,b] of [[0,-32000,-X],[2,X,32000]])pane('guard'+s+i,[a,s*2600],[b,s*2600],three)
}
for(const s of [-1,1])box('roof'+s,-12500,12500,s>0?2300:-6900,s>0?6900:-2300,14900,15200,'glassFill')
box('train',-9000,10800,560,3340-0,three+400,three+4000,'metalFill')
for(const x of [-24000,24000]){box('pier'+x,x-800,x+800,-800,800,0,7800);box('cap'+x,x-800,x+800,-2500,2500,7800,8800)}
}
