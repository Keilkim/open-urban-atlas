// One offline workspace per page. Only the explicit downloads persist anything.
(() => {
  'use strict';
  const observations = 'observationId,placeGroupId,objectId,snapshotId,sourceKey,side,evidenceId,imageWidthPx,imageHeightPx,xMin,yMin,xMax,yMax,visibility,categoryCode,candidateCodes,taxonomyVersion,annotator,reviewStatus,notes'.split(',');
  const labels = 'observationId,key,valueJson,status,basis,refId,method,annotator,reviewer,reviewStatus,notes'.split(',');
  const visibility = {full:'전체 보임',partial:'일부 가림',truncated:'화면 밖 잘림',hidden:'전부 가림 · 재촬영'};
  const status = {unknown:'미상',known:'값 입력',occluded:'가림',not_applicable:'해당 없음'};
  const basis = {observed:'사진 판독',measured:'직접 측정',estimated:'비례 추정',record:'기관 대장'};
  const keys = ['xMin','yMin','xMax','yMax'];
  const uid = tag => tag+'-'+[...crypto.getRandomValues(new Uint8Array(5))].map(hex).join('').toUpperCase();
  const hex = n => n.toString(16).padStart(2,'0');
  const fmt = 'urban-atlas.observations/1';
  const css = `
  #ual-dialog{padding:0;margin:auto;border:0;border-radius:18px;width:min(1190px,96vw);max-width:96vw;max-height:94dvh;height:min(858px,94dvh);background:#fcfbf6;color:#183e38;box-shadow:0 22px 100px #0c272a46;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;letter-spacing:-.015em;color-scheme:light;overscroll-behavior:contain}
  #ual-dialog::backdrop{background:rgba(18,40,37,.54)}
  #ual-dialog[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto}
  #ual-dialog *{box-sizing:border-box;min-width:0}
  #ual-dialog [hidden]{display:none!important}
  #ual-dialog :is(button,input,select){display:block;position:static;margin:0;font:inherit;color:inherit;min-height:36px;height:auto;border:1px solid #d3ddd6;background:white;border-radius:8px;padding:7px 10px;box-shadow:none;text-align:left;line-height:1.35}
  #ual-dialog :is(input,select){width:100%;font-size:13px}
  #ual-dialog button{cursor:pointer;font-size:13px;font-weight:650;text-align:center;white-space:normal}
  #ual-dialog button:hover{background:#eff4eb;border-color:#86ab9d}
  #ual-dialog button:disabled{opacity:.44;cursor:default}
  #ual-dialog :focus-visible{outline:3px solid #f6aa38;outline-offset:1px}
  #ual-dialog label{display:grid;align-content:start;gap:4px;color:#31564e;font-size:12px;font-weight:600}
  #ual-dialog label :is(input,select){font-weight:400;color:#153c35}
  #ual-dialog .ual-primary{color:white;background:#124d46;border-color:#124d46}
  #ual-dialog .ual-primary:hover{background:#1e6b61}
  #ual-dialog .ual-orange{background:#f6aa38;color:#2d3528;border-color:#efab41}
  #ual-dialog .ual-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  #ual-dialog .ual-cap{padding:15px 22px;background:#fffefa;border-bottom:1px solid #dce4dc}
  #ual-dialog .ual-tail{border-top:1px solid #dce4dc;border-bottom:0;justify-content:flex-end}
  #ual-dialog .ual-info{flex:1;font-size:13px;line-height:1.5;word-break:keep-all}
  #ual-dialog .ual-title{font-size:20px;font-weight:760;letter-spacing:-.06em}
  #ual-dialog small{display:block;color:#60766e;font-size:12px;line-height:1.55;overflow-wrap:anywhere}
  #ual-dialog .ual-split{display:grid;grid-template-columns:1.48fr 1fr;overflow:hidden}
  #ual-dialog .ual-left,#ual-dialog .ual-right{padding:18px 22px;overflow:auto;overscroll-behavior:contain}
  #ual-dialog .ual-right{border-left:1px solid #dce4dc;background:#f5f5ed}
  #ual-dialog .ual-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0}
  #ual-dialog .ual-four{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
  #ual-dialog .ual-grid.ual-four input{padding:6px}
  #ual-dialog .ual-stage{display:grid;place-items:center;background-color:#ecf0e8;background-image:radial-gradient(#cfdbd0 1px,transparent 1px);background-size:15px 15px;border:1px dashed #afc5b7;border-radius:12px;min-height:285px;overflow:hidden;margin:13px 0 9px}
  #ual-dialog .ual-empty{text-align:center;padding:34px 14px}
  #ual-dialog .ual-empty button{margin:12px auto}
  #ual-dialog .ual-image{position:relative;touch-action:none;cursor:crosshair;user-select:none;line-height:0;max-width:100%}
  #ual-dialog .ual-image img{display:block;max-width:100%;width:100%;height:auto;max-height:none;margin:0;padding:0;pointer-events:none;border-radius:0}
  #ual-dialog .ual-box{position:absolute;pointer-events:none;border:2px solid #a5f6d8;box-shadow:0 0 0 1px #142e29a1;background:#184d4619}
  #ual-dialog .ual-box b{position:absolute;left:-2px;top:-2px;min-width:20px;background:#a5f6d8;color:#142e29;font:700 12px/20px sans-serif;text-align:center;padding:0 3px}
  #ual-dialog .ual-box.ual-on{border-color:#ffb73c;background:#ffb73c26;z-index:2}
  #ual-dialog .ual-box.ual-on b{background:#ffb73c}
  #ual-dialog .ual-item{display:flex;align-items:center;text-align:left;width:100%;gap:8px;margin-top:7px;padding:8px 12px}
  #ual-dialog .ual-item[aria-pressed=true]{background:#e7f2eb;border-color:#124d46}
  #ual-dialog .ual-item b{background:#dee9e0;border-radius:5px;padding:3px 7px}
  #ual-dialog .ual-item[aria-pressed=true] b{background:#f6aa38}
  #ual-dialog .ual-item small{margin-left:auto}
  #ual-dialog summary{font-size:12px;font-weight:600;color:#45635a}
  #ual-dialog .ual-attr{padding:11px 13px;background:white;border:1px solid #dfe3d8;border-radius:10px;margin:9px 0}
  #ual-dialog .ual-attr b{font-size:14px}
  #ual-dialog .ual-section{font-size:15px;font-weight:700;margin:16px 0 7px}
  #ual-dialog .ual-spacer{flex:1}
  #ual-dialog .ual-error{color:#a23c29}
  #ual-dialog .ual-multi{display:flex;gap:6px;flex-wrap:wrap;margin:5px 0}
  #ual-dialog .ual-multi label{display:flex;align-items:center;gap:5px}
  #ual-dialog .ual-multi input{appearance:auto;width:16px;min-height:16px}
  @media(max-width:800px){
    #ual-dialog[open]{display:block;overflow:auto;border-radius:12px}
    #ual-dialog .ual-split{display:block;overflow:visible}
    #ual-dialog .ual-left,#ual-dialog .ual-right{overflow:visible;padding:14px}
    #ual-dialog .ual-cap{padding:12px 14px;gap:6px}
    #ual-dialog .ual-stage{min-height:200px}
    #ual-dialog .ual-info{flex-basis:100%}
    #ual-dialog .ual-title{font-size:18px}
    #ual-dialog .ual-right{border:0;border-top:1px solid #dce4dc}
  }`;

  const markup = `
    <div class="ual-bar ual-cap">
      <div class="ual-info"><div class="ual-title" id="ual-title">현장 사진 라벨링</div>
      <small>사진은 이 창에서만 사용합니다. 파일에는 관찰값과 사진 해시만 남습니다.</small></div>
      <button id="ual-load">JSON 열기</button><button id="ual-save">작업 저장 · JSON</button>
      <button id="ual-close" aria-label="라벨링 닫기">닫기 ×</button>
      <input hidden type="file" id="ual-pick" multiple accept="image/jpeg,image/png,image/webp">
      <input hidden type="file" id="ual-file" accept=".json,application/json">
    </div>
    <div class="ual-split">
      <div class="ual-left">
        <div class="ual-bar"><select id="ual-photo" class="ual-spacer" aria-label="작업 사진"></select>
        <button id="ual-add" class="ual-primary">사진 추가</button></div>
        <div class="ual-stage" id="ual-stage">
          <div class="ual-empty" id="ual-empty">
            <strong id="ual-prompt">가림 처리를 마친 사진을 선택하세요</strong>
            <button class="ual-orange" id="ual-browse">내 사진 선택</button>
            <small>JPG · PNG · WebP &nbsp; 여러 장 선택 가능</small>
          </div>
          <div class="ual-image" id="ual-image" hidden><img alt="라벨링용 현장 사진" draggable="false"><div id="ual-boxes"></div></div>
        </div>
        <div class="ual-bar"><small class="ual-spacer" id="ual-hint"></small><button id="ual-redraw">영역 다시 그리기</button></div>
        <div class="ual-grid" id="ual-meta" hidden></div>
        <div class="ual-bar ual-section"><span id="ual-count" class="ual-spacer"></span>
          <button id="ual-undo" hidden>삭제 취소</button><button id="ual-hidden">가린 물체 재촬영 요청</button></div>
        <div id="ual-list"></div>
      </div>
      <div class="ual-right" id="ual-right"></div>
    </div>
    <div class="ual-bar ual-cap ual-tail">
      <div class="ual-info" id="ual-msg" role="status" aria-live="polite"></div>
      <button id="ual-obs">관찰 CSV</button><button id="ual-labels" class="ual-primary">속성 CSV</button>
    </div>`;

  // All file content goes through DOM properties, never through HTML parsing.
  function node(tag, parent, text, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = 'ual-'+cls;
    if (text != null) el.textContent = text;
    parent.append(el);
    return el;
  }
  function field(parent, caption, obj, key, options, after) {
    const el = node(options ? 'select':'input', node('label',parent,caption));
    if (options) {
      for (const [v, name] of Object.entries(options)) el.add(new Option(name,v));
    }
    el.value = obj[key] ?? '';
    el.addEventListener(options ? 'change' : 'input', () => { obj[key]=el.value; after?.(); });
    el.autocomplete='off';
    return el;
  }
  function download(name, content, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content],{type}));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  }
  function csv(header, rows) {
    const cell = v => {
      let s=String(v ?? '');
      if (/^\s*[=+@-]/.test(s)) s="'"+s;
      return /[",\r\n]/.test(s) ? '"'+s.replaceAll('"','""')+'"' : s;
    };
    return '\uFEFF'+header.join(',')+'\r\n'+rows.map(r=>header.map(k=>cell(r[k])).join(',')).join('\r\n')+'\r\n';
  }

  let open;
  window.openLabels = code => {
    if (!open) open=workspace(window.ATLAS);
    open(code);
  };

  function workspace({taxonomy,attributes}) {
    const choices = taxonomy.filter(c=>c.kind==='asset' && c.photo_protocol!=='concept_only');
    const cats = new Map(choices.map(c=>[c.code,c]));
    const dict = new Map(attributes.map(a=>[a.key,a]));
    const options = {'':'판정 보류', ...Object.fromEntries(choices.map(c=>[c.code,c.name_ko+' · '+c.code]))};
    const required = code => cats.get(code)?.required_attributes.split('|').filter(Boolean) || [];
    const style=node('style',document.head,css);
    style.id='ual-style';
    const dialog = node('dialog',document.body);
    dialog.id='ual-dialog';
    dialog.setAttribute('aria-labelledby','ual-title');
    dialog.innerHTML=markup;
    const $ = id=>dialog.querySelector('#ual-'+id);
    const img=$('image').querySelector('img');
    const urls=new Map();
    let photos=[], photo, current, activeCode, redraw=false, drag, deleted, busy=false;
    const total = () => photos.reduce((s,p)=>s+p.rows.length,0);
    const message = (s='',err=false) => {
      $('msg').textContent = s || ('전체 '+photos.length+'장 · 관찰 '+total()+'건. 검수 대기 상태로 내보냅니다.');
      $('msg').classList.toggle('ual-error',err);
    };
    const validBox = r => keys.every(k=>Number.isInteger(r[k])) &&
      0<=r.xMin && r.xMin<r.xMax && r.xMax<=r.imageWidthPx &&
      0<=r.yMin && r.yMin<r.yMax && r.yMax<=r.imageHeightPx;
    const freshAttr = () => ({status:'unknown',value:'',basis:'observed',refId:'',method:'',notes:''});
    const boxStyle = (el,b) => Object.assign(el.style,{
      left:b.xMin/photo.width*100+'%', top:b.yMin/photo.height*100+'%',
      width:(b.xMax-b.xMin)/photo.width*100+'%', height:(b.yMax-b.yMin)/photo.height*100+'%'
    });
    function showBoxes() {
      $('boxes').replaceChildren();
      photo?.rows.forEach((r,i)=>{
        if (r.visibility==='hidden'||!validBox(r)) return;
        const el=node('div',$('boxes'),null,'box');
        el.classList.toggle('ual-on',current===r);
        node('b',el,i+1);
        boxStyle(el,r);
      });
    }
    function list() {
      $('count').textContent='이 사진의 관찰 '+(photo?.rows.length||0)+'건';
      $('list').replaceChildren();
      $('hidden').disabled=!photo;
      $('undo').hidden=!deleted || deleted.photo!==photo;
      $('redraw').hidden=!current||current.visibility==='hidden'||$('image').hidden;
      $('redraw').textContent=redraw ? '다시 그리기 취소' : '영역 다시 그리기';
      $('hint').textContent=$('image').hidden && photo ? '같은 사진의 SHA-256을 확인한 후 기존 영역을 보여 줍니다.' : redraw ? '드래그하면 선택한 경계가 바뀝니다.' : '사진에서 물체를 드래그하세요. 기존 경계를 클릭하면 선택됩니다.';
      photo?.rows.forEach((r,i)=>{
        const btn=node('button',$('list'),null,'item');
        btn.setAttribute('aria-pressed',String(current===r));
        node('b',btn,i+1);
        node('span',btn,cats.get(r.categoryCode)?.name_ko || '판정 보류');
        node('small',btn,r.objectId+' · '+visibility[r.visibility]);
        btn.onclick=()=>select(r);
      });
      if(!photo?.rows.length) node('small',$('list'),'영역을 지정하면 관찰이 추가됩니다.');
      $('save').disabled=!photos.length;
      $('obs').disabled=$('labels').disabled=!total();
      showBoxes();
    }
    function select(row) {
      current=row; redraw=false;
      list(); panel(); message();
      $('right').scrollTop=0;
    }
    function addRow(box) {
      const row={observationId:uid('OBS'),objectId:uid('OBJ'),categoryCode:box?activeCode:'',
        candidateCodes:'',visibility:box?'full':'hidden',side:'',notes:'',snapshotId:'',sourceKey:'',attrs:{},
        imageWidthPx:photo.width,imageHeightPx:photo.height,...box};
      photo.rows.push(row);
      select(row);
    }
    function showPhoto(p) {
      photo=p;
      $('photo').replaceChildren();
      if (!p) $('photo').add(new Option('선택된 사진 없음',''));
      photos.forEach((f,i)=>$('photo').add(new Option((i+1)+'. '+f.evidenceId+' · '+f.width+' × '+f.height,i)));
      $('photo').disabled=!p;
      if(p) $('photo').value=photos.indexOf(p);
      const url=urls.get(p?.hash);
      $('image').hidden=!url;
      $('empty').hidden=!!url;
      $('prompt').textContent=p ? '저장했던 사진을 다시 선택해 연결하세요' : '가림 처리를 마친 사진을 선택하세요';
      if(url) {
        $('image').style.width='min(100%, '+(46*p.width/p.height)+'dvh)';
        img.src=url;
      } else img.removeAttribute('src');
      $('meta').hidden=!p;
      $('meta').replaceChildren();
      if (p) {
        const id=field($('meta'),'증빙 ID',p,'evidenceId');
        id.onchange=()=>{$('photo').selectedOptions[0].text=(photos.indexOf(p)+1)+'. '+p.evidenceId+' · '+p.width+' × '+p.height;};
        field($('meta'),'장소 그룹',p,'placeGroupId');
        field($('meta'),'작업자 ID',p,'annotator').placeholder='본인 식별 코드';
      }
      select(p?.rows[0]);
    }

    function panel() {
      const area=$('right'), r=current;
      area.replaceChildren();
      if(!r) {
        node('div',area,'새 관찰의 분류','title');
        const pref={categoryCode:activeCode};
        field(area,'물체를 선택하거나 드래그한 뒤 변경하세요.',pref,'categoryCode',options,()=>{
          activeCode=pref.categoryCode;panel();
        });
        const cat=cats.get(activeCode);
        if(cat) {
          const info=node('div',area,null,'attr');
          node('b',info,cat.name_ko);node('small',info,cat.definition);
          node('div',info,'구별 단서','section');node('small',info,cat.exclude_or_distinguish);
          node('div',info,'기록할 속성','section');
          required(activeCode).forEach(k=>node('small',info,k+' · '+dict.get(k).rule_ko));
        } else node('small',area,'관찰할 실제 부품을 고르세요. 조합 규칙과 창작 인물은 사진에 라벨링하지 않습니다.');
        node('div',area,'작업을 이어가려면','section');
        node('small',area,'닫아도 페이지를 새로 열기 전까지 작업이 유지됩니다. 페이지를 떠나기 전에 JSON을 저장하세요. 다시 열 때 같은 사진을 고르면 해시로 연결됩니다.');
        return;
      }
      const head=node('div',area,null,'bar');
      node('div',head,'관찰 '+(photo.rows.indexOf(r)+1),'title').classList.add('ual-spacer');
      const del=node('button',head,'관찰 삭제','error');
      del.onclick=()=>{
        const i=photo.rows.indexOf(r);
        deleted={photo,row:r,i};photo.rows.splice(i,1);
        select(photo.rows[i]||photo.rows[i-1]);
      };
      const meta=node('div',area,null,'grid');
      field(meta,'실물 ID',r,'objectId',null,list);
      field(meta,'접속부',r,'side',{'':'선택 안 함',A:'A 쪽',B:'B 쪽'});
      field(meta,'노출 상태',r,'visibility',r.visibility==='hidden'?{hidden:visibility.hidden}:Object.fromEntries(Object.entries(visibility).slice(0,3)),list);
      field(meta,'관찰 ID',r,'observationId');
      if(r.visibility!=='hidden') {
        const coords=node('div',area,null,'grid');coords.classList.add('ual-four');
        keys.forEach(k=>{
          const input=field(coords,k+' · px',r,k,null,()=>{r[k]=input.value===''?'':Number(input.value);showBoxes();});
          input.type='number';input.step=1;input.min=0;input.max=k[0]==='x'?photo.width:photo.height;
        });
        field(area,'분류',r,'categoryCode',options,()=>{activeCode=r.categoryCode;panel();list();});
      }
      if(!r.categoryCode) field(area,'후보 코드 · 여러 개는 | 로 구분',r,'candidateCodes').placeholder='curb.ramp|curb.straight.low';
      else {
        const cat=cats.get(r.categoryCode);
        node('small',area,cat.definition+' · '+cat.exclude_or_distinguish);
      }
      field(area,'관찰 메모',r,'notes').placeholder=r.categoryCode?'방향, 가림, 판독 단서':'다시 촬영해야 할 부분';
      const source=node('details',area);
      node('summary',source,'기관 자료 연결 · 선택').style.cursor='pointer';
      source.style.marginTop='9px';
      source.open=!!(r.snapshotId||r.sourceKey);
      const inputs=node('div',source,null,'grid');
      field(inputs,'자료 판본 ID',r,'snapshotId');
      field(inputs,'원자료 행 키',r,'sourceKey');
      if(!r.categoryCode) return;
      node('div',area,'필수 속성','section');
      node('small',area,'확인한 값은 ‘값 입력’을 선택하세요. 미상·가림·해당 없음은 사유를 적고 null로 저장합니다.');
      for(const k of required(r.categoryCode)) {
        const a=r.attrs[k] ||= freshAttr();
        const d=dict.get(k), card=node('div',area,null,'attr');
        node('b',card,k);node('small',card,d.rule_ko);
        const draw=body=>{
          body.replaceChildren();
          const pair=node('div',body,null,'grid');
          field(pair,'판독 상태',a,'status',status,()=>draw(body));
          if(a.status==='known') {
            const values=d.values_or_range.split('|');
            if(d.type==='enum[]') {
              const multi=node('div',pair,null,'multi');
              for(const val of values) {
                const l=node('label',multi,val), input=node('input',l);
                input.type='checkbox';input.checked=a.value.split('|').includes(val);
                input.onchange=()=>{a.value=[...multi.querySelectorAll('input')].flatMap((el,i)=>el.checked?[values[i]]:[]).join('|');};
              }
            } else if(d.type==='enum'||d.type==='bool') {
              field(pair,'판독값',a,'value',{'':'선택',...Object.fromEntries(values.map(v=>[v,v]))});
            } else {
              const inp=field(pair,'판독값',a,'value');
              if(d.type!=='text') {inp.type='number';inp.step=d.type==='int'?1:'any';inp.placeholder=d.values_or_range;}
            }
            field(pair,'근거',a,'basis',basis);
            field(pair,'참조 ID',a,'refId').placeholder='기본값은 사진 ID';
            field(body,'방법과 기준점',a,'method').placeholder='예) 줄자 · 좌우 끝 사이 mm';
          }
          field(body,a.status==='known'?'판독 메모':'사유',a,'notes').placeholder=a.status==='known'?'판독한 부분':'예) 비교할 기준물 없음';
        };
        draw(node('div',card));
      }
    }

    function pixel(e) {
      const rect=$('image').getBoundingClientRect();
      const one=(value,origin,size,n)=>Math.max(0,Math.min(n,Math.round((value-origin)*n/size)));
      return [one(e.clientX,rect.left,rect.width,photo.width),one(e.clientY,rect.top,rect.height,photo.height)];
    }
    function dragBox(e) {
      const [a,b]=drag.start, [x,y]=pixel(e);
      return {xMin:Math.min(a,x),xMax:Math.max(a,x),yMin:Math.min(b,y),yMax:Math.max(b,y)};
    }
    function cancelDrag(){
      drag?.el.remove();
      drag=null;
    }
    $('image').onpointerdown=e=>{
      if (busy || drag || e.button!==0 || !e.isPrimary) return;
      e.preventDefault();
      $('image').setPointerCapture(e.pointerId);
      const el=node('div',$('boxes'),null,'box');
      el.classList.add('ual-on');
      drag={el,id:e.pointerId,start:pixel(e)};
      boxStyle(el,dragBox(e));
    };
    $('image').onpointermove=e=>{if(drag?.id===e.pointerId)boxStyle(drag.el,dragBox(e));};
    $('image').onpointercancel=$('image').onlostpointercapture=cancelDrag;
    $('image').onpointerup=e=>{
      if(drag?.id!==e.pointerId) return;
      const box=dragBox(e);
      cancelDrag();
      if(box.xMin===box.xMax || box.yMin===box.yMax) {
        const [x,y]=pixel(e);
        const hit=photo.rows.slice().reverse().find(r=>r.xMin<=x && x<r.xMax && r.yMin<=y && y<r.yMax);
        if(hit&&!redraw) select(hit);
        return;
      }
      if(redraw&&current) {Object.assign(current,box);select(current);}
      else addRow(box);
    };
    $('undo').onclick=()=>{
      const {i,row}=deleted;
      photo.rows.splice(i,0,row);deleted=null;select(row);
    };
    $('hidden').onclick=()=>addRow(null);
    $('redraw').onclick=()=>{redraw=!redraw;list();};
    $('photo').onchange=()=>showPhoto(photos[Number($('photo').value)]);
    $('add').onclick=$('browse').onclick=()=>$('pick').click();
    $('load').onclick=()=>$('file').click();
    $('close').onclick=()=>dialog.close();
    dialog.addEventListener('close',cancelDrag);
    dialog.addEventListener('keydown',event=>event.stopPropagation());

    function check(condition,msg='이 도구에서 저장한 라벨링 JSON을 선택하세요.') {
      if (!condition) throw Error(msg);
    }
    function files(id,process) {
      $(id).onchange=async e=>{
        const chosen=Array.from(e.target.files);e.target.value='';
        if (!chosen.length || busy) return;
        busy=true;
        try {await process(chosen);}
        catch(err){message(err.message,true);}
        finally{busy=false;}
      };
    }
    files('pick',async chosen=>{
      message('사진을 확인하고 있습니다.');
      const loaded=[],failed=[];
      for(const file of chosen) {
        let url;
        try {
          check(/^image\/(jpeg|png|webp)$/.test(file.type),'JPG, PNG 또는 WebP 사진을 선택하세요.');
          check(file.size<=20_000_000,'20 MB 이하의 사진을 선택하세요.');
          check(crypto.subtle,'사진 해시를 계산하려면 로컬 파일이나 HTTPS로 열어주세요.');
          const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(hex).join('');
          url=URL.createObjectURL(file);
          const probe=new Image();
          probe.src=url;
          await probe.decode();
          const width=probe.naturalWidth, height=probe.naturalHeight;
          let p=photos.find(f=>f.hash===hash);
          if (p) check(p.width===width&&p.height===height,'저장된 해상도와 다릅니다. 회전·크롭 상태를 확인하세요.');
          else {
            p={hash,width,height,rows:[],evidenceId:uid('EV'),placeGroupId:uid('PG'),
              annotator:photo?.annotator||''};
            photos.push(p);
          }
          if(urls.has(hash))URL.revokeObjectURL(urls.get(hash));
          urls.set(hash,url);
          loaded.push(p);
        } catch(e) {
          if(url) URL.revokeObjectURL(url);
          failed.push(e.name==='Error'?e.message:'사진을 읽을 수 없습니다.');
        }
      }
      if(loaded.length) showPhoto(loaded[0]);
      if(failed.length) message(failed.length+'장 건너뜀 · '+failed[0],true);
      else message(loaded.length+'장 연결 완료. 같은 장소의 사진은 장소 그룹을 맞추세요.');
    });
    $('save').onclick=()=>{
      download('atlas-labels.json',JSON.stringify({format:fmt,taxonomyVersion:'0.1.0',photos},null,2),'application/json');
      message('사진을 제외한 작업용 JSON을 저장합니다. 원본 사진은 별도로 보관하세요.');
    };
    function validateProject(data) {
      check(data?.format===fmt && data.taxonomyVersion==='0.1.0' && Array.isArray(data.photos)&&data.photos.length);
      const hashes=new Set();
      const strings=(o,fields)=>fields.every(k=>typeof o?.[k]==='string');
      for (const p of data.photos) {
        check(strings(p,['evidenceId','placeGroupId','hash','annotator']));
        check(/^[\da-f]{64}$/.test(p.hash)&&!hashes.has(p.hash));
        hashes.add(p.hash);
        check([p.width,p.height].every(n=>Number.isSafeInteger(n)&&n>0)&&Array.isArray(p.rows));
        for(const r of p.rows) {
          check(strings(r,['observationId','objectId','categoryCode','candidateCodes','side','notes','visibility','snapshotId','sourceKey']));
          check(!r.categoryCode||cats.has(r.categoryCode));
          check(Object.hasOwn(visibility,r.visibility)&&['','A','B'].includes(r.side));
          check(r.imageWidthPx===p.width&&r.imageHeightPx===p.height);
          if(r.visibility==='hidden') check(!r.categoryCode && keys.every(k=>r[k]===undefined));
          else check(keys.every(k=>Number.isFinite(r[k])||r[k]===''));
          check(r.attrs && typeof r.attrs==='object' && !Array.isArray(r.attrs));
          for(const [k,a] of Object.entries(r.attrs)) {
            check(dict.has(k)&&strings(a,['status','value','basis','refId','method','notes']));
            check(Object.hasOwn(status,a.status)&&Object.hasOwn(basis,a.basis));
          }
        }
      }
    }
    files('file',async ([file])=>{
      check(file.size<=15_000_000,'15 MB 이하의 라벨링 JSON을 선택하세요.');
      let data;
      try {data=JSON.parse(await file.text());}
      catch {throw Error('JSON 형식을 읽을 수 없습니다. 저장한 작업 파일을 확인하세요.');}
      validateProject(data);
      if(photos.length && !window.confirm('현재 작업을 선택한 JSON으로 바꿀까요? 저장하지 않은 변경은 사라집니다.'))return;
      photos=data.photos;deleted=null;cancelDrag();
      for(const [key,url] of urls) if(!photos.some(p=>p.hash===key)) {
        URL.revokeObjectURL(url);urls.delete(key);
      }
      showPhoto(photos[0]);
      message('관찰 '+total()+'건을 열었습니다. 빠진 사진은 원래 파일을 다시 선택하면 연결됩니다.');
    });

    function asValue(k,a,where) {
      if(a.status!=='known') return null;
      const d=dict.get(k), v=a.value.trim(), opts=d.values_or_range.split('|');
      const problem=where+' · '+k+'에 맞는 값을 입력하세요.';
      if(d.type==='enum[]') {
        const vs=v?v.split('|'):[];
        check(vs.every(s=>opts.includes(s)),problem);
        return vs;
      }
      check(v,problem);
      if(d.type==='enum'||d.type==='bool') {
        check(opts.includes(v),problem);
        return d.type==='bool'?v==='true':v;
      }
      if(d.type==='text')return v;
      const n=Number(v);
      check(Number.isFinite(n)&&(d.type!=='int'||Number.isSafeInteger(n)),problem);
      check(d.values_or_range==='0..180'?n>=0&&n<=180:d.values_or_range==='>=0'?n>=0:n>0,problem);
      return n;
    }
    function exportCsv(wantLabels) {
      const rows=[], seenPhotos=new Set(), seenRows=new Set();
      let incomplete=false;
      for(const p of photos) {
        if(!p.rows.length)continue;
        const ev=p.evidenceId.trim(), pg=p.placeGroupId.trim(), user=p.annotator.trim(), seenObjects=new Set();
        const place='사진 '+(photos.indexOf(p)+1);
        if(!ev||!pg||seenPhotos.has(ev)) {
          showPhoto(p);throw Error(place+'의 증빙 ID와 장소 그룹을 확인하세요. 사진마다 증빙 ID는 고유해야 합니다.');
        }
        seenPhotos.add(ev);
        if(!user)incomplete=true;
        for(const r of p.rows) {
          const where=place+' · 관찰 '+(p.rows.indexOf(r)+1);
          const objectId=r.objectId.trim(),obs=r.observationId.trim();
          try {
            check(obs&&objectId&&!seenRows.has(obs)&&!seenObjects.has(objectId),where+'의 관찰 ID와 실물 ID가 비었거나 중복됩니다.');
            seenRows.add(obs);seenObjects.add(objectId);
            check(r.visibility==='hidden'||validBox(r),where+'의 좌표 순서와 사진 범위를 확인하세요.');
            const candidates=r.categoryCode?'':r.candidateCodes.trim();
            check(!candidates||candidates.split('|').every(c=>cats.has(c)),where+'의 후보 코드를 확인하세요.');
            const common={observationId:obs,annotator:user,reviewStatus:'pending'};
            if(!wantLabels) {
              rows.push({...r,...common,objectId,evidenceId:ev,placeGroupId:pg,candidateCodes:candidates,
                taxonomyVersion:'0.1.0'});
              continue;
            }
            for(const key of required(r.categoryCode)) {
              const a=r.attrs[key]||freshAttr();
              const val=asValue(key,a,where),known=val!==null;
              if(known) {
                check(a.basis!=='record'||a.refId.trim(),where+' · '+key+'의 판본과 행 키를 참조 ID에 입력하세요.');
                check(!key.endsWith('Mm')||a.basis!=='observed',where+' · '+key+' 치수는 측정·추정·대장 중 한 가지 근거가 필요합니다.');
                check(!['estimated','measured'].includes(a.basis)||a.method.trim(),where+' · '+key+'의 측정·추정 방법을 입력하세요.');
                if(key==='highSide')check(r.categoryCode.endsWith('.'+val),where+'의 전이 방향과 높은 쪽을 대조하세요.');
              }
              if(!known&&!a.notes.trim())incomplete=true;
              rows.push({...common,key,valueJson:JSON.stringify(val),status:a.status,basis:known?a.basis:'unknown',
                refId:(known&&a.refId.trim())||ev,method:known?a.method:'',reviewer:'',notes:a.notes});
            }
          } catch(err) {
            showPhoto(p);select(r);
            throw err;
          }
        }
      }
      check(rows.length,'확정한 부품 분류가 없어 속성 행이 없습니다. 재촬영 요청은 관찰 CSV에 포함됩니다.');
      download(wantLabels?'labels.csv':'observations.csv',csv(wantLabels?labels:observations,rows),'text/csv;charset=utf-8');
      message(rows.length+'행 · 검수 대기용 CSV입니다.'+(incomplete?' 작업자 ID나 미상 사유를 보완하세요.':' 공개 승인은 별도입니다.'));
    }
    for(const id of ['obs','labels']) $(id).onclick=()=>{
      try{exportCsv(id==='labels');}catch(e){message(e.message,true);}
    };
    return code=>{
      activeCode=cats.has(code)?code:(!code?'curb.ramp':'');
      if(!dialog.open)dialog.showModal();
      dialog.scrollTop=0;
      dialog.querySelector('.ual-left').scrollTop=0;
      if(!photo)showPhoto();
      else select(undefined);
      if(code&&!cats.has(code))message('창작·조합은 실물 사진의 분류에서 제외합니다. 보이는 부품을 골라주세요.');
    };
  }
})();
