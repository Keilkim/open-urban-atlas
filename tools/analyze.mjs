// node tools/analyze.mjs scenes/*.json > atlas.sql
// node tools/analyze.mjs --json scenes/station.json > station.analysis.json
import { createRequire } from 'node:module'
import { readFileSync, statSync } from 'node:fs'
import { parse } from 'node:path'

globalThis.window=globalThis
const require=createRequire(import.meta.url)
globalThis.Recipes=require('../app/recipes.js')
for(const name of ['terrain','parkimport'])require('../app/'+name+'.js')
for(const name of ['bearing','mapshapes','maplayout','mapedits','mappresets','mapclearance','mapjoins','maporient','mapzebra','mapfittings'])require('../app/'+name+'.js')
for(const name of ['catalog','sizes','kits','levels','overpass','roundabout','streams','streamplan','words','avenue','inks','striping','contacts','roadjoins','sidecorners','lots','forecourt','access','ground',
 'constraints','plots','plotedges','terraces','bendwalks','islands','cornercuts','intersections','scramble','frontage','modulerow','extrude','facility','daylight','civic','civicplans','buildings','mounts','setfit','scene','analysis'])require('../app/'+name+'.js')

function main(files){
 const json=files[0]==='--json'
 if(json)files.shift()
 if(!files.length)throw Error('node tools/analyze.mjs [--json] scenes/장면.json …')
 const keys=new Set()
 const datasets=files.map(file=>{
  try{
   const key=parse(file).name.normalize('NFC')
   if(!key||keys.has(key))throw Error('같은 이름의 장면이 있습니다. 파일 이름을 구분하세요.')
   keys.add(key)
   const stat=statSync(file)
   if(!stat.isFile()||stat.size>15_000_000)throw Error('15 MB 이하의 장면 파일이 필요합니다.')
   const input=JSON.parse(readFileSync(file,'utf8'))
   const scene=AtlasScene.decode(input)
   if(scene.mapShapes?.length)console.error(file+' · 원래 각도를 유지한 지도 도형은 연결 분석에서 제외됩니다.')
   return {key,graph:AtlasAnalysis.build(scene)}
  }catch(error){throw Error(file+' · '+error.message)}
 })
 if(json)process.stdout.write(JSON.stringify(datasets,null,2)+'\n')
 else{
  require('../app/sql.js')
  process.stdout.write(AtlasSQL.export(datasets))
 }
}

try{main(process.argv.slice(2))}
catch(error){console.error(error.message);process.exitCode=1}
