/* eslint-disable */
// Trial. Proves that a boat half under a bridge is drawn right: it only needs a volume and an id that
// begins with "under-", which puts it into one order with the deck over the cut.
// Needs opening.js, banks.js and boat-stream.js.
()=>{
const L=AtlasLevels
const hull=[[-3000,900],[-2300,0],[2300,0],[3000,900]],cabin=[[-1500,900],[-1500,2000],[1200,2000],[1500,900]]
for(const [id,x,y] of [['a',-4600,-800],['b',12500,800]])
 spikeSolids.push({id:'under-boat-'+id,position:[x,y,-3000],solid:L.prism([[-3000,900],[-2300,0],[2300,0],[3000,900],[1200,2000],[-1500,2000]],-1000,1000),
  art:{kind:'solid',top:'sidewalkFill',pieces:[{profile:hull,y0:-1000,y1:1000},{profile:cabin,y0:-700,y1:700}]}})
}
