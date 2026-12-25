/* eslint-disable */
// Trial. Proves the stairs of a 지하보도 on both sidewalks without cutting them: 2 m wide, 17 steps of
// 150 x 300 mm down to -2.4 m, dark below, a rail on three sides. People on the steps go under right.
// Needs opening.js and banks.js.
()=>{
const B=spikeBank,L=AtlasLevels,top=150,low=-2400,run=5100,half=1000
for(const [name,x,y,turn] of [['a',-11700,-8000,0],['b',11700,8000,180]]){
 const dark={...B.side(run,-half,half,low,top),fill:'#6d7276',lines:[]}
 const faces=[B.wall(0,run,-half,low,top),B.wall(0,run,half,low,top),dark,...B.stairs('x',0,-half,half,top,low).steps]
 spikeCuts.push({level:4.2,position:[x,y],rotation:turn,middle:[run/2,0],faces,
  rim:[[0,-half,top],[run,-half,top],[run,half,top],[0,half,top]],has:(u,v)=>u>0&&u<run&&Math.abs(v)<half})
 // The rail is one height all round and open where the steps begin.
 const s=turn?-1:1,e=half+70,at=(u,v)=>[x+s*u,y+s*v]
 for(const [k,p,q] of [[1,[0,-e],[run+70,-e]],[2,[0,e],[run+70,e]],[3,[run+70,-e],[run+70,e]]])
  spikeSolids.push(B.rail('rail-'+name+k,...at(...p),...at(...q),top))
}
}
