// The border cases of hedges and lawns that touch, as one scene.
// node tools/greens_cases.js SAVED.json prints a scene with the settings of SAVED.json; the drawings carry the older checksum.
'use strict'
const hedge='landscape.hedge',lawn='landscape.grass',S=2200,L=2500
const old={[hedge]:'bc4f4a9d0c40284580ecd66fd63b33b39504f747eceed970fbcbca5c72c4f9e9',[lawn]:'a30a063802be12a6fc51119a9c2a1ba5041473459a440d5048135ada7d0a2646'}
const turn=(a,[x,y])=>[x*Math.cos(a*Math.PI/180)-y*Math.sin(a*Math.PI/180),x*Math.sin(a*Math.PI/180)+y*Math.cos(a*Math.PI/180)]
// name, place, pieces [code, x, y, z, rotation, more], and the sides that have to go on (1 +x, 2 +y, 4 -x, 8 -y of each piece)
const row=(code,step,n,rotation=0,more={})=>Array.from({length:n},(_,i)=>{const [x,y]=turn(rotation,[i*step,0]);return [code,Math.round(x),Math.round(y),0,rotation,more]})
const slanted=(a,b)=>[0,1].map(i=>{const [x,y]=turn(a,[i*S,0]);return [hedge,x,y,0,0,{options:{mapAngleDeg:i?b:a}}]})
const cases=[
 ['touching',[0,0],row(hedge,S,3),[1,5,4]],
 ['touching, turned a quarter',[9000,0],row(hedge,S,3,90),[1,5,4]],
 ['one turned round',[0,3000],[[hedge,0,0,0,0],[hedge,S,0,0,180]],[1,1]],
 ['gap of 100 mm',[0,6000],[[hedge,0,0,0,0],[hedge,S+100,0,0,0]],[0,0]],
 ['gap of 2 mm',[0,9000],[[hedge,0,0,0,0],[hedge,S+2,0,0,0]],[0,0]],
 ['gap of 0.5 mm',[0,12000],[[hedge,0,0,0,0],[hedge,S+.5,0,0,0]],[1,4]],
 ['one 150 mm higher',[0,15000],[[hedge,0,0,0,0],[hedge,S,0,150,0]],[0,0]],
 ['beside each other',[0,18000],[[hedge,0,0,0,0],[hedge,0,800,0,0]],[0,0]],
 ['corner',[0,21500],[[hedge,0,0,0,0],[hedge,1500,700,0,90]],[0,0]],
 ['overlap of 400 mm',[0,25000],[[hedge,0,0,0,0],[hedge,S-400,0,0,0]],[0,0]],
 ['two on one spot beside a third',[0,28000],[[hedge,0,0,0,0],[hedge,S,0,0,0],[hedge,S,0,0,0]],[0,0,0]],
 ['another colour',[0,31000],[[hedge,0,0,0,0],[hedge,S,0,0,0,{ink:{fill:'#cfe3c4'}}]],[0,0]],
 ['single',[0,34000],[[hedge,0,0,0,0]],[0]],
 ['free angle',[9000,9000],slanted(30,30),[1,4]],
 ['free angles that differ',[9000,14000],slanted(30,31),[0,0]],
 ['lawn of four, one turned a quarter',[9000,20000],[[lawn,0,0,0,0],[lawn,L,0,0,90],[lawn,0,L,0,0],[lawn,L,L,0,0]],[3,3,9,12]],
 ['lawns with a gap',[9000,26500],[[lawn,0,0,0,0],[lawn,L+300,0,0,0]],[0,0]],
 ['lawns at two heights',[9000,30500],[[lawn,0,0,0,0],[lawn,L,0,150,0]],[0,0]],
 ['single lawn',[9000,34500],[[lawn,0,0,0,0]],[0]],
 ['lawn beside a hedge',[16000,34500],[[lawn,0,0,0,0],[hedge,1250+1100,0,0,0]],[0,0]]
]
let n=1
const built=cases.map(([name,[x,y],pieces,sides])=>({name,sides,objects:pieces.map(([code,u,v,z,rotation,more={}])=>
 ({instanceId:'i-'+n++,code,position:[x+u,y+v,z],rotation,options:{...more.options},...(more.ink?{ink:more.ink}:{}),version:'0.1.0',sha256:old[code]}))}))
module.exports={cases:built,hedge,lawn}
if(require.main===module){
 const saved=JSON.parse(require('node:fs').readFileSync(process.argv[2]))
 process.stdout.write(JSON.stringify({...saved,objects:built.flatMap(c=>c.objects)}))
}
