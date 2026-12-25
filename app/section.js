// Profiles use the same world heights as mounted people and vehicles.
// Work on a candidate object so closing a comparison cannot modify history.
(function(root){
'use strict'
const G=root.AtlasGround,A=root.AtlasAccess
const title={over:'보도 유지',cut:'차도 연결'}
const lines={over:'차량이 보도 위를 넘어가요.',cut:'보도를 끊고 진입로를 차도에 이어요.'}
const fmt=z=>(z>0?'+':'')+(Math.abs(z)<1000?Math.round(z)/10+' cm':(z/1000).toFixed(1)+' m')
function profile(objects,source,passage){
 const item={...source,options:{...source.options,passage}},o=item.options
 const list=objects.map(b=>b===source?item:b)
 const layout=G.context(list),entry=layout.entries.get(item.instanceId)
 if(!entry?.roadId||passage==='cut'&&!entry.ramp?.through||
    passage==='over'&&o.curbAccess!==false&&!entry.ramp&&entry.height!==entry.roadZ)
  return {passage,error:entry?.status||'앞에 이어진 보도가 없어요.'}
 const L=o.frontDepthMm,road=L+(entry.walkWidthMm??3000),end=road+1200,half=o.gateWidthMm/2
 const z=(x,d)=>G.surface(list,A.world(item,x,o.depthMm/2+d,0),null,layout).z-entry.roadZ
 // The sloped landing is measured from the curb, regardless of how much
 // flat paving lies between it and the private court.
 const stations=[0,L*.09,L-Math.min(1350,L*.48),L*.84,L-1,L,road-1800,road-300,road-1,road,road+1,end].sort((a,b)=>a-b)
 const long=stations.map(d=>[d,z(0,d)])
 const cross=[-half-900,-half-1,-half,0,half,half+1,half+900].map(x=>[x,z(x,L+700)])
 return {passage,L,road,end,long,cross,z,half,entry,level:z(0,L+700)}
}
function plot(p,min,max){
 const {long,cross,L,road,end,half}=p
 const sx=d=>12+300*d/end,sy=z=>34+90*(max-z)/(max-min)
 const cx=x=>162+150*x/(half+900)
 const cy=z=>190-29*(z-p.level)/Math.max(150,Math.abs(cross[0][1]-p.level),Math.abs(cross.at(-1)[1]-p.level))
 const line=(points,x,y)=>'M'+points.map(([u,v])=>x(u).toFixed(2)+' '+y(v).toFixed(2)).join('L')
 const text=(x,y,t)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle">'+t+'</text>'
 const stroke=p.passage==='cut'?'#ae4c21':'#08685e'
 const label=p.passage==='cut'?'진입 차로':'공공 보도'
 // A long forecourt leaves little room for the names at the street end.
 const street=Math.max(297,sx(road+600))
 return '<svg class="sectionChart" viewBox="0 0 324 224" aria-label="위는 차량 진행 방향, 아래는 보행 방향의 지면 단면">'+
  '<rect x="12" y="22" width="'+(sx(L)-12)+'" height="113" fill="#f5efe6"/>'+
  '<rect x="'+sx(L)+'" y="22" width="'+(sx(road)-sx(L))+'" height="113" fill="'+(p.passage==='cut'?'#f8e8df':'#e0f1eb')+'"/>'+
  '<rect x="'+sx(road)+'" y="22" width="'+(312-sx(road))+'" height="113" fill="#e5e9ef"/>'+
  text(Math.max(25,sx(L/2)),14,'사유지')+text(Math.min(street-50,sx((L+road)/2)),14,label)+text(street,14,'차도')+
  '<path d="M12 '+sy(0)+'H312" stroke="#768782" stroke-dasharray="3 3"/>'+
  '<path d="'+line(long,sx,sy)+'L312 135H12Z" fill="#354a57" opacity=".13"/>'+
  '<path d="'+line(long,sx,sy)+'" fill="none" stroke="'+stroke+'" stroke-linejoin="round" stroke-width="2.6"/>'+
  '<g data-marker><path d="M0 22V135" stroke="#1a4253" stroke-dasharray="3 2"/><circle r="5" fill="#183f51" stroke="white" stroke-width="2"/></g>'+
  '<text x="12" y="153">보행 방향</text>'+
  text(39,211,'보도')+text(162,211,p.passage==='cut'?'차도와 같은 높이':p.level<cross[0][1]?'경사 구간':'보도 높이 유지')+text(285,211,'보도')+
  '<path d="'+line(cross,cx,cy)+'V197H12Z" fill="'+stroke+'" opacity=".13"/>'+
  '<path d="'+line(cross,cx,cy)+'" fill="none" stroke="'+stroke+'" stroke-width="2.5"/>'+
  '<path d="M'+cx(-half)+' 157V197M'+cx(half)+' 157V197" stroke="#75837c" stroke-dasharray="3 3"/>'+
  '</svg>'
}
function open(objects,item,apply){
 const dialog=document.createElement('dialog')
 dialog.className='accessCompare';dialog.id='sectionView'
 dialog.setAttribute('aria-labelledby','sectionHeading')
 const options=item.options,L=options.frontDepthMm
 const profiles=['over','cut'].map(mode=>profile(objects,item,mode))
 const valid=profiles.filter(p=>!p.error)
 const zs=valid.flatMap(p=>p.long.map(t=>t[1]))
 const min=Math.min(-90,...zs),max=Math.max(180,...zs)
 let choice=options.passage||'over'
 function card(p){
  const active=p.passage===choice
  const top='<span class="sectionName"><strong>'+title[p.passage]+'</strong>'+(active?'<small>현재 설정</small>':'')+'</span>'
  if(p.error)return '<div class="sectionMissing">'+top+'<p>'+p.error+'</p></div>'
  return '<button type="button" data-profile="'+p.passage+'" aria-pressed="'+active+'">'+top+
   '<span>'+(p.passage==='over'&&options.curbAccess===false?'자동 낮춤이 꺼져 기존 턱이 남아요.':lines[p.passage])+'</span>'+plot(p,min,max)+
   '<span class="sectionReading"><span>보행 중앙 <b>'+fmt(p.level)+'</b></span><span>차량 위치 <b data-reading></b></span></span></button>'
 }
 dialog.innerHTML='<div class="dialogHead"><h2 id="sectionHeading">진입부 단면 비교</h2><button class="sq" data-close aria-label="닫기">'+root.AtlasInterface.icon('close')+'</button></div>'+
  '<p>'+root.AtlasLots.types[options.buildingType].name+' · '+root.AtlasLots.fronts[options.frontage][0]+' · 진입 폭 '+options.gateWidthMm/1000+' m</p>'+
  '<div class="sectionPair">'+profiles.map(card).join('')+'</div>'+
  (valid.length?'<label class="station">차량 이동 위치 <output id="stationLabel"></output><input type="range" id="station" min="0" max="'+valid[0].end+'" step="10" value="'+(L+700)+'"></label>'+
   '<div class="stationEnds"><span>건물 입구</span><span>차도</span></div><p>차도 높이를 0으로 두고 높이 차이를 크게 그렸어요. 보행 단면은 대지 경계에서 보도 쪽으로 70 cm 떨어진 곳이에요.</p>':
   '<p>건물 정면을 보도 바깥쪽에 맞추고 반대쪽에 차도를 붙여 주세요. 건물을 고르면 나오는 ‘건물 앞 거리 예제 열기’에서도 비교할 수 있어요.</p>')+
  '<div class="sectionButtons"><button data-close>닫기</button><button class="mainAction" id="applySection" disabled>선택한 방식 적용</button></div>'
 document.body.append(dialog)
 const confirm=dialog.querySelector('#applySection')
 function update(){
  const station=dialog.querySelector('#station')
  if(!station)return
  const d=Number(station.value)
  dialog.querySelector('#stationLabel').textContent='입구에서 '+(d/1000).toFixed(1)+' m'
  for(const p of valid){
   const node=dialog.querySelector('[data-profile="'+p.passage+'"]')
   const z=p.z(0,d),marker=node.querySelector('[data-marker]')
   marker.setAttribute('transform','translate('+(12+300*d/p.end)+' 0)')
   marker.querySelector('circle').setAttribute('cy',34+90*(max-z)/(max-min))
   node.querySelector('[data-reading]').textContent=fmt(z)
  }
 }
 dialog.querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>{
  choice=b.dataset.profile
  for(const k of dialog.querySelectorAll('[data-profile]'))k.setAttribute('aria-pressed',String(k===b))
  confirm.disabled=choice===options.passage
  confirm.textContent=title[choice]+' 적용'
 })
 confirm.onclick=()=>{dialog.close();apply(choice)}
 for(const b of dialog.querySelectorAll('[data-close]'))b.onclick=()=>dialog.close()
 dialog.onclose=()=>dialog.remove()
 const station=dialog.querySelector('#station')
 if(station)station.oninput=update
 update()
 dialog.showModal()
}
root.AtlasSection={open,profile}
})(globalThis)
