// node tools/build_selflined.js [--check]
// Outlines of the drawings that carry their own outer line (see app/inks.js,
// selfLined). Their largest polygon is the whole shape, so this needs no geometry
// library. Run it after tools/build_pack.py. All other outlines are left alone.
'use strict'
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict')
const app=name=>path.join(__dirname,'../app',name),codes=['landscape.hedge','landscape.grass']
const read=name=>{const window={};vm.runInNewContext(fs.readFileSync(app(name),'utf8'),{window});return window}
const {VIEWS}=read('views.js'),{OUTLINES,INNER_EDGES}=read('outlines.js')
const area=text=>{
 const p=text.trim().split(/\s+/).map(q=>q.split(',').map(Number))
 return Math.abs(p.reduce((sum,[x,y],i)=>sum+x*p[(i+1)%p.length][1]-p[(i+1)%p.length][0]*y,0))
}
for(const code of codes){
 OUTLINES[code]={};INNER_EDGES[code]={}
 for(const angle of ['45','135','225','315']){
  const points=Array.from(VIEWS[code][angle].matchAll(/<polygon points="([^"]+)"/g),m=>m[1]).sort((a,b)=>area(b)-area(a))[0]
  assert(!/<polygon[^>]* stroke=/.test(VIEWS[code][angle]),code)
  OUTLINES[code][angle]='M'+points.replaceAll(',',' ').replace(' ','_').replace(' ','L').replace('_',' ')+'Z'
  INNER_EDGES[code][angle]={}
 }
}
const text=Object.entries({OUTLINES,INNER_EDGES}).map(([k,v])=>'window.'+k+'='+JSON.stringify(v)+';\n').join('')
if(process.argv.includes('--check'))assert(fs.readFileSync(app('outlines.js'),'utf8')===text,'Rebuild with node tools/build_selflined.js')
else fs.writeFileSync(app('outlines.js'),text)
