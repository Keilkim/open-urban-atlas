// Local, read-only snapshot. Build the search keys once per warm function.
// Keep the original spelling and spacing for display.
import {readFileSync} from 'node:fs'

const clean=value=>typeof value==='string'?
 value.normalize('NFC').replace(/[\s\x00-\x1f\x7f-\x9f]+/g,' ').trim():''
const keyOf=value=>value.replace(/ /g,'').toLowerCase()
const priority=new Map([['공원',0],['동네',1],['도시',1],['역',2]])
function duplicate(a,b){
 if(a.key!==b.key||a.category!==b.category)return false
 // Local equirectangular distance in metres, accounting for latitude.
 const dx=(a.lon-b.lon)*111320*Math.cos((a.lat+b.lat)*Math.PI/360)
 const dy=(a.lat-b.lat)*111132
 return dx*dx+dy*dy<=100*100
}

export function createLookup({date,rows}){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(rows))
  throw new Error('Invalid place snapshot')
 const groups=[new Map(),new Map(),new Map(),new Map()]
 for(const row of rows){
  if(!Array.isArray(row))continue
  const name=clean(row[0]),category=clean(row[1]),lat=row[2],lon=row[3]
  if(!name||!category||!Number.isFinite(lat)||!Number.isFinite(lon)||
   Math.abs(lat)>90||Math.abs(lon)>180)continue
  const key=keyOf(name),group=groups[priority.get(category)??3]
  if(!group.has(key.length))group.set(key.length,[])
  group.get(key.length).push({name,category,lat,lon,key})
 }
 // Sort only distinct name lengths per category, preserving source order
 // within each bucket. Queries stop after six distinct results.
 const places=[]
 for(const group of groups)for(const length of [...group.keys()].sort((a,b)=>a-b))
  for(const place of group.get(length))places.push(place)
 return query=>{
  const q=keyOf(clean(query))
  const found=[]
  if(q&&q.length<=100&&/[\p{L}\p{N}]/u.test(q)){
   const matchers=[p=>p.key===q]
   // OSM station names often omit the Korean suffix (e.g. 서울숲 for 서울숲역).
   if(q.endsWith('역')&&q.length>1){
    const stem=q.slice(0,-1)
    matchers.push(p=>p.category==='역'&&p.key===stem&&!p.key.endsWith('역'))
   }
   matchers.push(p=>p.key.startsWith(q),p=>p.key.includes(q))
   outer:for(const matches of matchers)for(const p of places){
    if(!matches(p)||found.some(other=>duplicate(p,other)))continue
    found.push(p)
    if(found.length===6)break outer
   }
  }
  const results=found.map(p=>{
   let name=p.name+' · '+p.category
   if(found.some(other=>other!==p&&other.key===p.key))
    name+=' · '+p.lat.toFixed(4)+', '+p.lon.toFixed(4)
   return {name,lat:p.lat,lon:p.lon}
  })
  return {results,snapshot:date}
 }
}

let search
export function lookup(query){
 search??=createLookup(JSON.parse(readFileSync(new URL('./_places.json',import.meta.url),'utf8')))
 return search(query)
}
