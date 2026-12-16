// One immutable OpenFreeMap planet build per crop. Never fetch a caller's URL
// or an arbitrary TileJSON template. Only the validated build ID can vary.
const template=/^https:\/\/tiles\.openfreemap\.org\/planet\/(\d{8}_\d{6}_pt)\/\{z\}\/\{x\}\/\{y\}\.pbf$/
const z=14,side=2**z
function coveringTiles([w,s,e,n],smaller){
 const col=lon=>(lon+180)*side/360
 const row=lat=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*side/2
 const x0=Math.floor(col(w)),x1=Math.ceil(col(e))
 const y0=Math.floor(row(n)),y1=Math.ceil(row(s))
 if((x1-x0)*(y1-y0)>9)smaller()
 const tiles=[]
 for(let x=x0;x<x1;x++)for(let y=y0;y<y1;y++)tiles.push({x,y,z})
 return tiles
}
export async function loadTiles(url,bbox,options,{fetchData,bytes,smaller,invalid}){
 const tiles=coveringTiles(bbox,smaller)
 const budget={declared:12_000_000,remaining:12_000_000}
 const meta=await fetchData(url,options)
 const data=JSON.parse((await bytes(meta,128_000,smaller,options.signal,budget)).toString('utf8'))
 if(!Array.isArray(data?.tiles)||data.tiles.length!==1||typeof data.tiles[0]!=='string')invalid()
 const build=template.exec(data.tiles[0])?.[1]
 if(!build)invalid()
 const base='https://tiles.openfreemap.org/planet/'+build+'/'+z+'/'
 const controller=new AbortController()
 const signal=AbortSignal.any([options.signal,controller.signal])
 const config={...options,signal,headers:{...options.headers,Accept:'application/vnd.mapbox-vector-tile'}}
 let next=0
 async function worker(){
  while(next<tiles.length){
   signal.throwIfAborted()
   const tile=tiles[next++]
   const res=await fetchData(new URL(base+tile.x+'/'+tile.y+'.pbf'),config)
   // Node fetch transparently decompresses the provider's Content-Encoding:
   // gzip. Count decoded bytes across all workers as well as declared sizes.
   tile.bytes=res.status===204?new Uint8Array():await bytes(res,12_000_000,smaller,signal,budget)
  }
 }
 try{
  await Promise.all(Array.from({length:Math.min(3,tiles.length)},worker))
 }catch(e){controller.abort();throw e}
 signal.throwIfAborted()
 let features=[]
 if(tiles.some(tile=>tile.bytes.length)){
  const {decodeTiles}=await import('./_tiledata.mjs')
  signal.throwIfAborted()
  let collection
  try{collection=decodeTiles(tiles,bbox)}
  catch(e){if(e instanceof RangeError)smaller();invalid()}
  if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))invalid()
  features=collection.features
  if(features.length>10000)smaller()
 }
 return {type:'FeatureCollection',features,bbox,source:'OpenStreetMap',provider:'OpenFreeMap'}
}
