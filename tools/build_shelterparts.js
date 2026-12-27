// node tools/build_shelterparts.js [--check]
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pen}=require('../art/pen')
const shelter='transit.bus_stop.shelter'
require('../app/sizes')
const art=Object.assign({},...require('../art/models').map(name=>require('../art/'+name)))
// Floors with railings: their drawings call p.layer.
const decks=Object.keys(AtlasSizes.stand).filter(code=>{const marks={},p=pen(45,marks);p.size=AtlasSizes.of(code);art[code](p);return Object.keys(marks).length})
const output=path.join(__dirname,'../app/shelterparts.js')
global.window=global
require('../app/views')
require('../app/outlines')

// The outline generator simplifies projected geometry by up to 3 mm. Assign
// each remaining edge to the nearest original polygon at its midpoint.
function distance([x,y],[a,b],[c,d]){
  const dx=c-a,dy=d-b
  const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)))
  return Math.hypot(x-a-t*dx,y-b-t*dy)
}
function splitOutline(d,parts,layers){
  assert.match(d,/^M[-.\d]+ [-.\d]+L[-.\d ]+Z$/)
  const points=d.slice(1,-1).replace('L',' ').match(/[-.\d]+ [-.\d]+/g).map(s=>s.split(' ').map(Number))
  const next=(p,i)=>p[(i+1)%p.length]
  const segments=[],names=Object.keys(layers)
  for(const [i,name] of names.entries()){
    for(const part of parts.slice(layers[name],layers[names[i+1]])){
      const line=part.startsWith('<polyline '),poly=part.match(/points="([^"]+)"/)?.[1].split(' ').map(s=>s.split(',').map(Number))
      if(!poly||!line&&!part.startsWith('<polygon '))continue
      // A thick line, such as the arm of a bench, reaches half its width to each side.
      const half=line?Number(part.match(/stroke-width="([^"]+)"/)?.[1]||0)/2:0
      poly.slice(line?1:0).forEach((b,j)=>segments.push(line?{name,a:poly[j],b,half}:{name,a:b,b:next(poly,j),half}))
    }
  }
  const owner=points.map((a,i)=>{
    const b=next(points,i),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
    let best=Infinity,owner
    for(const segment of segments){
      const dist=Math.abs(distance(mid,segment.a,segment.b)-segment.half)
      if(dist<best){best=dist;owner=segment.name}
    }
    assert.ok(best<3.2,'Shelter outline is out of sync with the source artwork')
    return owner
  })
  // Start on a boundary between layers so runs wrapping across Z stay joined.
  const first=owner.findIndex((name,i)=>name!==next(owner,i))+1
  const paths=Object.fromEntries(names.map(name=>[name,'']))
  let previous
  for(let j=0;j<points.length;j++){
    const i=(first+j)%points.length,name=owner[i]
    paths[name]+=(name===previous?' ':'M'+points[i].join(' ')+'L')+next(points,i).join(' ')
    previous=name
  }
  // Reassemble all path segments, including the original closing edge.
  const edges=points.map((a,i)=>a.join(' ')+' '+next(points,i).join(' '))
  const actual=Object.values(paths).flatMap(s=>s.split('M').filter(Boolean).flatMap(run=>{
    const pts=run.replace('L',' ').match(/[-.\d]+ [-.\d]+/g)
    return pts.slice(1).map((b,i)=>pts[i]+' '+b)
  }))
  assert.deepEqual(actual.sort(),edges.sort())
  return paths
}
const library={}
for(const code of [shelter,'street_furniture.bench','street_furniture.shade','landscape.tree_guard','transit.subway_elevator','transit.subway_stairs',...decks]){
  const views=library[code]={}
  for(const angle of [45,135,225,315]){
    const layers={},p=pen(angle,layers)
    p.size=AtlasSizes.of(code)
    art[code](p)
    const {body,svg}=p.finish()
    assert.equal(body,window.VIEWS[code][angle],code+' differs from app/views.js at '+angle)
    const parts=body.match(/<(?:polygon|polyline) [^>]*\/>|<text [^>]*>[^<]*<\/text>/g)
    assert.equal(parts.join(''),body.slice(body.indexOf('>')+1,-4))
    const names=code===shelter?(p.sy>0?['far','back','bench','near','roof']:['far','bench','back','near','roof']):
      code==='street_furniture.shade'?['post','canopy']:['rear','front']
    assert.deepEqual(Object.keys(layers),names)
    assert.equal(layers[names[0]],0)
    const edges=splitOutline(window.OUTLINES[code][angle],parts,layers)
    const starts=Object.fromEntries(Object.entries(layers).map(([name,i])=>[i,name]))
    views[angle]={starts,edges}
    for(const [i,name] of names.entries()){
      const group=parts.slice(layers[name],layers[names[i+1]]).join('')
      assert.ok(group.length)
      if(code===shelter){
        const marker={far:'glassFill',back:'누리공원',bench:'#db9553',near:'glassFill',roof:'271    502'}
        assert.ok(group.includes(marker[name]),angle+'° '+name)
      }
    }
    if(process.argv.includes('--check')){
      require('../app/catalog')
      const view=window.ATLAS.items[code].views[angle]
      assert.equal(fs.readFileSync(path.join(__dirname,'..',view.url),'utf8'),svg)
      assert.equal(require('node:crypto').createHash('sha256').update(svg).digest('hex'),view.sha256)
    }
  }
}
const script='window.AtlasShelterParts='+JSON.stringify(library)+';\n'
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(output,'utf8'),script)
else fs.writeFileSync(output,script)
console.log('Layer boundaries and outlines verified for all four views of '+Object.keys(library).length+' assets')
