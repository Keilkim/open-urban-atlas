// Orthographic sheet for a single local asset. The plan marks the overall
// footprint, not the contact area of individual feet under a canopy.
window.AtlasBlueprint=function(o){
 'use strict'
 const E=window.AtlasExtrude,{widthMm:w,heightMm:h,depthMm:d}=o
 const parts=['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850" font-family="Arial,Apple SD Gothic Neo,Malgun Gothic,sans-serif">']
 const round=n=>Math.round(n*100)/100
 const fmt=n=>n<1000?round(n/10)+' cm':round(n/1000)+' m'
 const rect=(x,y,width,height,fill,extra='')=>parts.push('<rect x="'+round(x)+'" y="'+round(y)+'" width="'+round(width)+'" height="'+round(height)+'" fill="'+fill+'" '+extra+'/>')
 function label(x,y,value,size=16,color='#173f39',align='start',extra=''){
  const escaped=String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  parts.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" text-anchor="'+align+'" '+extra+'>'+escaped+'</text>')
 }
 function line(x,y,u,v,stroke='#bbcbc6',extra=''){
  parts.push('<path d="M'+[x,y].map(round).join(' ')+'L'+[u,v].map(round).join(' ')+'" stroke="'+stroke+'" '+extra+'/>')
 }
 function measure(x,y,len,value,vertical=false){
  parts.push('<g transform="translate('+round(x)+' '+round(y)+')'+(vertical?' rotate(-90)':'')+'">')
  line(0,0,len,0,'#327365')
  for(const end of [0,len]){
   line(end,-7,end,7,'#327365')
   line(end-4,4,end+4,-4,'#327365','stroke-width="2"')
  }
  label(round(len/2),vertical?-11:23,value,16,'#246656','middle')
  parts.push('</g>')
 }
 const heading=(x,y,t)=>label(x,y,t,18,'#173f39','start','font-weight="700"')
 rect(0,0,1200,850,'#ffffff')
 rect(30,30,1140,790,'none','stroke="#527f75"')
 rect(30,30,9,84,'#156759')
 label(60,81,o.nameKo,Math.min(28,780/o.nameKo.length),'#164b45','start','font-weight="700"')
 label(1140,79,'Open Urban Atlas   /   설계 시안',17,'#4c6d65','end')
 line(30,114,1170,114,'#527f75');line(744,114,744,820)
 line(30,558,1170,558)
 heading(60,154,'01   정면도')
 const k=Math.min(568/w,306/h,132/d)
 const x=405-w*k/2,y=343-h*k/2
 const xy=p=>[x+p[0]*k,y+p[1]*k].map(round)
 const points=E.contour(o).map(p=>xy(p).join(',')).join(' ')
 parts.push('<defs><clipPath id="face"><polygon points="'+points+'"/></clipPath></defs><g clip-path="url(#face)">')
 rect(x,y,w*k,h*k,o.color)
 for(const {lo:[a,b],hi:[c,e],color} of E.patches(o)){
  const [u,v]=xy([a*w,b*h]),[r,z]=xy([c*w,e*h])
  rect(u,v,r-u,z-v,color)
 }
 parts.push('</g><polygon points="'+points+'" fill="none" stroke="#183c36" stroke-linejoin="round" stroke-width="2"/>')
 for(const [i,anchor] of (o.lights||[]).entries()){
  const [u,v]=xy(E.spot(o,anchor))
  const {color,gain}=E.lightProfile(o,i)
  parts.push('<circle cx="'+u+'" cy="'+v+'" r="4" fill="'+(gain?color||'#ffcb54':'none')+'" stroke="#815109"/>')
 }
 measure(x,y+h*k+19,w*k,fmt(w))
 measure(x-20,y+h*k,h*k,fmt(h),true)
 heading(775,154,'02   입체도')
 const iso=E.draw(o,45)
 // The sheet leaves the editor, so no colour may wait for the light of a scene.
 parts.push('<svg x="790" y="184" width="330" height="327" viewBox="'+iso.box.join(' ')+'">'+(window.AtlasDaylight?.plain(iso.html)??iso.html)+'</svg>')
 heading(60,600,'03   평면 외곽')
 const top=691-d*k/2
 rect(x,top,w*k,d*k,'#e5f0ec','stroke="#48776b" stroke-width="1.6"')
 line(x,top+d*k,x+w*k,top+d*k,'#136356','stroke-width="4"')
 label(405,round(top+d*k+25),'정면',15,'#246656','middle')
 measure(x-20,top+d*k,d*k,fmt(d),true)
 heading(775,600,'04   기준 치수')
 for(const [i,[key,value]] of [['폭',w],['높이',h],['깊이',d]].entries()){
  label(775+124*i,638,key,15,'#507269')
  label(775+124*i,668,fmt(value),19,'#154d44','start','font-weight="600"')
 }
 const bands=E.bands(o)
 for(const [i,s] of bands.entries()){
  const across=s.axis==='x',a=s.startMm,b=s.baseMm-s.endMm,n=(across?w:h)-a-b
  const u=x+(across?a*k:0),v=y+(across?0:a*k)
  rect(u,v,(across?n:w)*k,(across?h:n)*k,'#ffbf49','fill-opacity=".24"')
  for(const offset of [0,n*k]){
   const style='stroke-width="2" stroke-dasharray="6 4"'
   if(across)line(u+offset,y-10,u+offset,y+h*k+10,'#ab6500',style)
   else line(x-10,v+offset,x+w*k+10,v+offset,'#ab6500',style)
  }
  const row=bands.length===1?710:693+i*38
  const count=E.repeatLayout(o).find(b=>b.k===(across?0:1))?.count
  rect(775,row-13,15,15,'#ffbf49')
  label(801,row,(across?'옆으로':'위로')+' 늘어나는 곳   '+fmt(n)+(count?' · 무늬 '+count+(across?'칸':'줄'):''),16,'#774606')
  label(775,row+(bands.length===1?32:17),(across?'왼쪽 ':'위 ')+fmt(a)+' 그대로      '+(across?'오른쪽 ':'아래 ')+fmt(b)+' 그대로',14)
 }
 if(!bands.length)label(775,712,'전체가 함께 늘어나요.')
 line(775,767,1138,767)
 label(775,796,'입력한 치수를 기준으로 그린 모형이에요.',15,'#507269')
 parts.push('</svg>')
 return new Blob(parts,{type:'image/svg+xml;charset=utf-8'})
}
