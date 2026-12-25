/* eslint-disable */
// Trial. Proves a city stream 19 m wide between upright stone walls (like 청계천): water at -3 m,
// a walk on both sides at -2.55 m, stairs down from the street, rails on the walls, a road across.
// Needs opening.js and banks.js.
()=>{
const B=spikeBank,X=22000,deep=-3000,walk=-2550,lawn=-1200,cx=2000,half=5600
const A=-10000,Z=9000                                     // the two high walls
const water=B.ripples(B.flat(-X,X,-6500,3500,deep,'#cfe2ef'),-X,X,-6500,3500,deep,52,3)
const paved=(y0,y1)=>B.flat(-X,X,y0,y1,walk,'#f1efeb',{lines:B.joints(-X,X,y0,y1,walk,1200),lineColor:'#d5d1c9',lineWidth:12})
const down=B.stairs('x',-15000,Z-2000,Z,0,walk)
const faces=[
 B.wall(-X,X,A,walk,0),paved(A,-6500),B.wall(-X,X,-6500,deep,walk,450),water,B.wall(-X,X,3500,deep,walk,450),paved(3500,Z),
 B.wall(-X,X,Z,walk,0),
 ...down.steps,down.cheek(Z-2000),
]
for(const e of [-X,X])faces.push({ring:[[e,A,0],[e,A,walk],[e,-6500,walk],[e,-6500,deep],[e,3500,deep],[e,3500,walk],[e,Z,walk],[e,Z,0]],fill:'#f7f6f4',layer:-1})
spikeCuts.push({position:[0,0],rotation:0,rim:[[-X,A,0],[X,A,0],[X,Z,0],[-X,Z,0]],middle:[0,-1500],has:(x,y)=>Math.abs(x)<X&&y>A&&y<Z,faces})
// The road deck: its body below the street, rails above it.
spikeSolids.push({id:'under-deck',position:[cx,0,0],...B.box(-half,half,A,Z,-900,0)})
for(const t of [-1,1])spikeSolids.push({...B.rail('rail'+t,cx+t*(half-100),A,cx+t*(half-100),Z,150)})
// Rails on top of both walls, open where the stairs begin.
for(const [name,x0,x1,y] of [['a',-X,cx-half,A-70],['b',cx+half,X,A-70],['c',-X,-15100,Z+70],['d',-10400,cx-half,Z+70],['e',cx+half,X,Z+70]])spikeSolids.push(B.rail('wallrail-'+name,x0,y,x1,y))
}
