// Drawings people can resize. One row per code is the only place a limit is
// written: the art, panel, grips, saved scenes and tests all read this table.
(function(root){
'use strict'
const rows={
 // No rule limits the width. 40 m are the widest here, larger rivers have banks.
 'water.stream':[
  {axis:0,key:'widthMm',label:'길이',length:30000,min:6000,max:86000,step:100},
  {axis:1,key:'depthMm',label:'폭',length:16000,min:4000,max:40000,step:1000},
  {axis:null,key:'walk',label:'산책로',length:'both',values:['both','stones','one','other','none'],names:['양쪽','양쪽과 징검다리','한쪽','반대쪽','없음']},
  {axis:null,key:'stone',label:'돌담',length:'cut',values:['cut','natural','diamond'],names:['네모난 돌','둥근 자연석','마름모 견치돌']}
 ],
 // Laid like a carpet: `area` lets the hand draw both sides at once. No law gives sizes.
 'landscape.grass':[
  {axis:0,key:'widthMm',label:'가로',length:2500,min:1000,max:40000,step:500,area:true},
  {axis:1,key:'depthMm',label:'세로',length:2500,min:1000,max:40000,step:500}
 ],
 // Ground like a lot. A hill is as high as it is wide, and tiles side by side are one, see mountains.js.
 'landscape.mountain':[
  {axis:0,key:'widthMm',label:'가로',length:12000,min:6000,max:60000,step:1000,area:true},
  {axis:1,key:'depthMm',label:'세로',length:12000,min:6000,max:60000,step:1000},
  {axis:null,key:'wood',label:'나무',length:'mixed',values:['mixed','pine','autumn'],names:['섞인 숲','소나무 숲','가을 숲']}
 ],
 // A lane in an old quarter. A fire engine needs 4 m, a walker with a pram 1.5 m.
 'road.alley':[
  {axis:0,key:'widthMm',label:'길이',length:6000,min:2000,max:60000,step:500},
  {axis:1,key:'depthMm',label:'폭',length:3600,min:1600,max:6000,step:200}
 ],
 // One bus takes 6 m here, and paving stones are 60 cm.
 'transit.bus_stop.platform':[
  {axis:0,key:'widthMm',label:'길이',length:6000,min:3000,max:42000,step:600},
  {axis:1,key:'depthMm',label:'폭',length:2600,min:2000,max:5000,step:200}
 ],
 'transit.subway_vent':[{axis:0,key:'widthMm',label:'길이',length:7600,min:3600,max:30600,step:1000}],
 // Outer sizes with the eaves. A storey of the house is 2.75 m, one of the school 3.3 m.
 'building.house':[
  {axis:0,key:'widthMm',label:'폭',length:8360,min:6560,max:18560,step:600},
  {axis:1,key:'depthMm',label:'깊이',length:6820,min:5620,max:12820,step:600},
  {axis:2,key:'heightMm',label:'높이',length:7340,min:4590,max:10090,step:2750}
 ],
 'building.school':[
  {axis:0,key:'widthMm',label:'폭',length:22900,min:16900,max:70900,step:1000},
  {axis:1,key:'depthMm',label:'깊이',length:9200,min:8200,max:20200,step:1000},
  {axis:2,key:'heightMm',label:'높이',length:14400,min:7800,max:17700,step:3300}
 ],
 'building.industrial':[
  {axis:0,key:'widthMm',label:'폭',length:15400,min:8400,max:60400,step:1000},
  {axis:1,key:'depthMm',label:'깊이',length:10600,min:7600,max:40600,step:1000},
  {axis:2,key:'heightMm',label:'높이',length:7900,min:7900,max:14900,step:1000}
 ],
 // How people look, not a size. Grown-ups are 1.7 m tall, the child is 1.2 m.
 // The hand that holds another one has no label: only the sets in recipes.js use it.
 'people.walking':[
  {axis:null,key:'look',label:'모습',length:'pack',values:['pack','long','suit','skirt','senior','kid','girl'],names:['배낭','긴 머리와 코트','서류 가방','치마','지팡이 든 어르신','모자 쓴 어린이','머리 묶은 어린이']},
  {axis:null,key:'hand',length:'free',values:['free','left','right','both']}
 ],
 'people.standing':[{axis:null,key:'look',label:'모습',length:'phone',values:['phone','pack','suit','skirt','senior','kid','girl'],names:['휴대폰과 장바구니','배낭','정장','치마','지팡이 든 어르신','모자 쓴 어린이','머리 묶은 어린이']}],
 'people.sitting':[
  {axis:null,key:'look',label:'모습',length:'read',values:['read','pack','long','suit','skirt','senior','kid','running','girl','stroller','dog'],names:['모자 달린 옷','배낭','긴 머리와 코트','정장','치마','어르신','모자 쓴 어린이','운동복','머리 묶은 어린이','올림머리와 코트','묶은 머리']},
  {axis:null,key:'seat',label:'앉은 곳',length:'block',values:['block','bench'],names:['네모 의자','벤치 (의자 없이)']}
 ],
 'people.dog_walker':[{axis:null,key:'dog',label:'개',length:'jindo',values:['jindo','small','big'],names:['진돗개','작은 개','큰 개']}],
 'people.dog':[{axis:null,key:'dog',label:'개',length:'jindo',values:['jindo','small','big'],names:['진돗개','작은 개','큰 개']}],
 // Drawn sizes, no law gives any. Bays of the scaffold are 2.4 m, storeys 3.1 m.
 'building.construction':[
  {axis:0,key:'widthMm',label:'폭',length:14400,min:7200,max:48000,step:2400},
  {axis:1,key:'depthMm',label:'깊이',length:9600,min:7200,max:33600,step:2400},
  {axis:2,key:'heightMm',label:'높이',length:10900,min:4700,max:48100,step:3100}
 ]
}
// Names that set several sizes at once. The first one is the default size.
// A size that no name mentions, such as a length someone dragged, stays.
const kinds={
 'water.stream':{'산책로 하천':{},'동네 개천':{depthMm:10000,walk:'one'},'좁은 물길':{depthMm:5000,walk:'none'},'넓은 하천':{depthMm:40000}},
 'building.construction':{'3층 공사':{},'작은 집 공사':{widthMm:9600,depthMm:7200,heightMm:7800},'7층 공사':{widthMm:19200,depthMm:14400,heightMm:23300},
  '큰 건물 공사':{widthMm:36000,depthMm:19200,heightMm:38800}}
}
// Floors people stand on, in mm above the ground, and 0 for a roof on posts.
// With railings or a roof, the drawing starts its far half with
// p.layer?.('rear') and its near half with p.layer?.('front'). Whoever stands
// on the floor or under the roof is painted between the two.
const stand={
}
const axes=code=>Object.hasOwn(rows,code)?rows[code]:null
// The nearest allowed value. Careless input and old limits never fail.
function fit({length,min,max,step,values},n){
 if(typeof length==='string')return values.includes(n)?n:length
 if(!Number.isFinite(n))return length
 if(values)return values.reduce((a,b)=>Math.abs(b-n)<Math.abs(a-n)?b:a)
 return Math.min(max,Math.max(min,length+Math.round((n-length)/step)*step))
}
// Every size with the defaults filled in. This is what a drawing receives.
function of(code,options){
 const list=axes(code)
 return list&&Object.fromEntries(list.map(a=>[a.key,options?.[a.key]??a.length]))
}
// Empty at the default size, where the saved picture can be used as it is.
function key(code,options){
 const list=axes(code)
 if(!list||list.every(a=>(options?.[a.key]??a.length)===a.length))return ''
 return list.map(a=>options[a.key]??a.length).join('x')
}
// Read a saved placement. A limit that changed since then moves the value.
function read(code,params){
 const out={}
 for(const a of axes(code)||[]){
  if(!Object.hasOwn(params,a.key))continue
  const value=params[a.key]
  if(typeof a.length==='string'?typeof value!=='string':!Number.isInteger(value))throw Error((a.label||a.key)+' 값을 확인하세요.')
  const n=fit(a,value)
  if(n!==a.length)out[a.key]=n
 }
 return out
}
// Millimetres are shown in metres. A row with its own unit is shown as it is.
const scale=a=>a.unit?1:1000
const metre=n=>Number((n/1000).toFixed(3))+' m'
const named=code=>axes(code).filter(a=>Object.values(kinds[code]||{}).some(kind=>Object.hasOwn(kind,a.key)))
// The fields in the panel. data-size is the key of a row, or empty for the names.
// A row without a label is not shown: only the names change it.
function controls(code,options){
 const now=of(code,options),list=Object.entries(kinds[code]||{})
 const select=(key,items)=>'<select data-size="'+key+'">'+items.map(([value,text,on])=>
  '<option value="'+value+'"'+(on?' selected':'')+'>'+text+'</option>').join('')+'</select>'
 const items=list.map(([name,kind])=>[name,name,named(code).every(a=>now[a.key]===(kind[a.key]??a.length))])
 if(items.length&&!items.some(i=>i[2]))items.unshift(['','직접 고른 크기',true])
 return (items.length?'<label class="row">종류'+select('',items)+'</label>':'')+axes(code).filter(a=>a.label&&!(a.key==='seat'&&options?.mount)).map(a=>'<label class="row">'+a.label+(a.values?
  select(a.key,a.values.map((n,i)=>[n,[a.axis==null?'':metre(n),a.names?a.names[i]:a.axis==null?n:''].filter(Boolean).join(' · '),n===now[a.key]])):
  ' ('+(a.unit||'m')+')<input type="number" inputmode="decimal" class="lotNumber" data-size="'+a.key+'" min="'+a.min/scale(a)+'" max="'+a.max/scale(a)+'" step="'+a.step/scale(a)+'" value="'+now[a.key]/scale(a)+'">')+'</label>').join('')
}
// The size that a typed number gives, as it is shown in the field, and the step
// between two sizes. Whoever talks about a size asks here, never the step alone:
// the storeys of a building are counted from its lowest height, not from 0.
const asked=(a,field)=>fit(a,field.valueAsNumber*scale(a))
function typed(code,options,field){
 const a=axes(code).find(a=>a.key===field.dataset.size),to=asked(a,field)
 return {to:to/scale(a),step:a.step/scale(a),same:to===(options[a.key]??a.length)}
}
// What someone chose in one of those fields. Default sizes are not stored.
// An emptied number changes nothing.
function choose(code,options,field){
 const put=(a,n)=>{const value=fit(a,n);if(value===a.length)delete options[a.key];else options[a.key]=value}
 const key=field.dataset.size
 if(!key){
  const kind=kinds[code][field.value]
  if(kind)for(const a of named(code))put(a,kind[a.key]??a.length)
  return
 }
 const a=axes(code).find(a=>a.key===key)
 if(a.values)put(a,a.values[field.selectedIndex])
 else if(field.value)put(a,asked(a,field))
}
root.AtlasSizes={rows,kinds,stand,axes,fit,of,key,read,controls,typed,choose}
})(globalThis)
