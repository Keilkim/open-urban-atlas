/* eslint-disable */
// Trial. Proves a raised road without ramps: piers down the middle every 18 m and a paved strip with
// people, benches and bicycles underneath. Road at 6.2 m = 4.7 m clear + 1.5 m girder.
// Needs raised.js.
()=>{
const L=AtlasLevels,piece=(profile,y0,y1)=>({solid:L.prism(profile,y0,y1),art:{kind:'solid',top:'sidewalkFill',pieces:[{profile,y0,y1}]}})
const rect=(x0,x1,z0,z1)=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],z=6200
for(const x of [-18000,0,18000]){
 spikeSolids.push({id:'pier'+x,position:[x,0,0],...piece(rect(-800,800,0,z-2700),-800,800)})
 spikeSolids.push({id:'cap'+x,position:[x,0,0],...piece(rect(-900,900,z-2700,z-1500),-3600,3600)})
}
}
