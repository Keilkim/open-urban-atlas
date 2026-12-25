// A read-only sample taken after a gesture. Only fixed messages leave this module.
(function(root){
'use strict'
const geometry=/^(?:d|points|transform|viewBox|x[12]?|y[12]?|cx|cy|r|rx|ry|width|height|stroke-width)$/
const invalid=/NaN|Infinity|undefined/
function malformed(node,depth){
 if(!node)return false
 for(const attr of node.attributes){
  if(!geometry.test(attr.name))continue
  const value=attr.value
  if(invalid.test(value.slice(0,1024))||value.length>1024&&invalid.test(value.slice(-1024)))return true
 }
 // Visit the first and last branches only, independent of the scene size.
 if(!depth||!node.firstElementChild)return false
 const first=node.firstElementChild,last=node.lastElementChild
 return malformed(first,depth-1)||first!==last&&malformed(last,depth-1)
}

function toolbars(doc,workspace,report){
 const box=workspace.getBoundingClientRect()
 if(!box.width||!box.height||Math.abs((root.visualViewport?.scale??1)-1)>.01)return
 const left=Math.max(0,box.left),top=Math.max(0,box.top)
 const right=Math.min(root.innerWidth,box.right),bottom=Math.min(root.innerHeight,box.bottom)
 const outside=r=>r.left<left-3||r.right>right+3||r.top<top-3||r.bottom>bottom+3
 let clipped=false,covered=false
 for(const bar of workspace.children){
  if(!bar.classList.contains('floating')||bar.hidden||bar.id==='traceBadge')continue
  const rect=bar.getBoundingClientRect()
  if(!rect.width||!rect.height||root.getComputedStyle(bar).visibility!=='visible')continue
  if(outside(rect)){clipped=true;continue}
  for(const button of bar.querySelectorAll('button:enabled')){
   if(button.id==='traceBadge')continue
   const r=button.getBoundingClientRect()
   if(!r.width||!r.height||root.getComputedStyle(button).visibility!=='visible')continue
   // On a small screen the light card scrolls.
   if(r.bottom>rect.bottom+1&&button.closest('.lightBody'))continue
   if(outside(r)){clipped=true;continue}
   if(covered)continue
   const hit=doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
   if(hit&&!button.contains(hit)&&!hit.closest('dialog,.popup,#choiceList,#inspector,#traceBadge'))covered=true
  }
 }
 if(clipped)report('toolbar-clipped','편집 도구 일부가 작업 영역 밖으로 잘렸어요.')
 if(covered)report('button-covered','다른 화면 요소가 편집 버튼을 가리고 있어요.')
}

function inspect(expectedUnits){
 const doc=root.document,byId=id=>doc?.getElementById(id)
 const workspace=byId('workspace'),canvas=byId('canvas')
 if(!workspace||!canvas||doc.hidden||workspace.matches('.manipulating,.aiming')||
    byId('traceDialog')?.open||doc.activeElement?.closest('dialog[open]'))return []
 const issues=[],report=(code,message)=>issues.push({code,message})
 // The editor also draws shadow/lighting groups. Count only top-level units.
 const draw=byId('draw')
 if(draw&&Number.isInteger(expectedUnits)&&draw.childElementCount<4000){
  let rendered=0
  for(const node of draw.children)if(node.classList.contains('unit')||node.classList.contains('mapUnit'))rendered++
  if(rendered!==expectedUnits)report('scene-mismatch','편집기에 있는 부품 수와 화면에 그려진 부품 수가 달라요.')
 }
 if(canvas.dataset.tool==='pointer'&&byId('readout')?.hidden!==false){
  if(byId('ghost')?.firstElementChild)report('ghost-left','선택 도구로 돌아온 뒤에도 배치 미리보기가 남아 있어요.')
  if(byId('snapGuide')?.firstElementChild||byId('alignmentGuide')?.firstElementChild||
     byId('blockedEdge')?.firstElementChild&&byId('obstacle')?.hidden!==false)
   report('guide-left','조작을 마친 뒤에도 위치 안내선이 남아 있어요.')
 }
 if(malformed(canvas,0)||malformed(byId('world'),0)||malformed(byId('draw'),4)||
    ['highlight','snapGuide','alignmentGuide','blockedEdge','ghost'].some(id=>malformed(byId(id),2)))
  report('svg-invalid','도면을 그리는 좌표나 크기에 잘못된 값이 있어요.')
 // Open panels and soft keyboards can intentionally cover the work area.
 const open=id=>byId(id)?.hidden===false
 if(!['secondary','paletteDirections','choiceList','inspector'].some(open)&&
    !doc.activeElement?.matches('input,textarea,[contenteditable]'))toolbars(doc,workspace,report)
 return issues
}
root.AtlasTraceChecks={inspect}
})(globalThis)
