/* Local work sets are references to versioned concept assets. This dialog never publishes them. */
(function () {
  'use strict';
  const STORE = 'open-urban-atlas.worksets.v1';
  const FORMAT = 'open-urban-atlas.worksets';
  const HEAD = 'setId,setVersion,setType,memberType,memberId,memberVersion,memberSha256,role,required,order,reviewStatus';
  const groups = {
    road:'도로', sidewalk:'보도', curb:'연석', crossing:'횡단보도', drainage:'배수',
    traffic_control:'교통 제어', street_furniture:'가로시설', transit:'대중교통',
    utility:'설비', landscape:'조경', building:'건물', vehicle:'차량', people:'사람',
    signage:'간판과 안내', micro_detail:'표면 세부'
  };
  const shots = {
    single:'형태를 식별할 수 있는 현장 사진 1장 이상',
    front_side:'전면과 측면 각 1장 이상',
    context_detail:'주변 관계가 보이는 전경과 접합부 근접 사진 각 1장 이상',
    two_angles:'서로 다른 방향에서 찍은 사진 2장 이상',
    facade:'건물 외관 1장 이상. 측면·옥상 특징은 추가 사진으로 확인',
    composite:'조합에 쓰인 부품별 증빙과 실제 배치 전경·접합부 확인',
    concept_only:'창작 전용. 실존 검증 대상에서 제외'
  };
  const angles = [45,135,225,315];
  // These are starting points for future surveys, never evidence for an unbuilt item.
  const related = {
    road:['D05','R05'], sidewalk:['R02','R01'], curb:['R02','R01'],
    crossing:['D01','R01','R03'], drainage:['R05','R02'], traffic_control:['R03'],
    street_furniture:['R04'], transit:['R04','D02'], utility:['R04'], landscape:['D04','R04'],
    building:['D06'], vehicle:['K03'], signage:['R04'], micro_detail:['R02'],
    'traffic_control.signal.countdown':['D03','R03'], 'transit.bus_stop.display':['D08','D02']
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, x => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[x]));
  const split = value => String(value || '').split('|').filter(Boolean);
  const searchTerm = value => value.toLowerCase().replace(/[\s._-]/g,'');
  const uid = () => 'SET-LOCAL-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  const newSet = name => ({setId:uid(), name, setType:'work', setVersion:'0.1.0', members:[]});
  const newLibrary = () => {
    const set = newSet('첫 작업 세트');
    return {format:FORMAT, schemaVersion:1, activeSetId:set.setId, sets:[set]};
  };
  const option = (key,value) => '<option value="'+escape(key)+'">'+escape(value)+'</option>';
  const icons = {
    close:'M6 6l12 12M6 18L18 6',
    add:'M5 12h14M12 5v14',
    check:'M4 12l5 5L20 6',
    search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    edit:'M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3',
    arrow:'M12 20V4M5 11l7-7 7 7',
    download:'M4 16v4h16v-4M12 3v12M7 10l5 5 5-5',
    upload:'M4 16v4h16v-4M12 15V3M7 8l5-5 5 5',
    cube:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
    layers:'M12 3l10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    label:'M4 4h8l9 9-8 8-9-9zM8 8h.2',
    pick:'M5 3l15 9-7 1-3 7zM14 15l5 5'
  };
  const icon = k => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>';
  const smallButton = (act,label,ic,extra='') => '<button type="button" class="ouam-icon" data-m="'+act+'" title="'+escape(label)+'" aria-label="'+escape(label)+'" '+extra+'>'+icon(ic)+'</button>';
  function download(name,content,type) {
    const url=URL.createObjectURL(new Blob([content],{type}));
    const a=document.createElement('a');
    a.href=url; a.download=name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),15000);
  }

  // Keep the original version and fingerprint in the backup, even when a newer build is installed.
  function validateLibrary(input,taxonomy) {
    if(input?.format!==FORMAT || input.schemaVersion!==1 || !Array.isArray(input.sets) || !input.sets.length) {
      throw new Error('이 관리 화면에서 저장한 작업 세트 JSON을 선택하세요.');
    }
    const ids=new Set();
    const sets=input.sets.map(s=>{
      if(typeof s.setId!=='string' || !/^SET-[A-Z0-9-]{1,80}$/.test(s.setId) || ids.has(s.setId) || s.setType!=='work' ||
         typeof s.setVersion!=='string'|| !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(s.setVersion) || typeof s.name!=='string' || !s.name.trim() ||
         s.name.length>48 || !Array.isArray(s.members)) throw new Error('세트 이름, ID 또는 버전을 확인하세요.');
      ids.add(s.setId);
      const seen=new Set();
      const members=s.members.map((m,i)=>{
        const code=m.categoryCode;
        if(!taxonomy.has(code) || seen.has(code) || m.memberType!==taxonomy.get(code).kind ||
           typeof m.required!=='boolean' || typeof m.memberId!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(m.memberId) ||
           typeof m.memberVersion!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(m.memberVersion) ||
           typeof m.memberSha256!=='string' || !/^[0-9a-f]{64}$/i.test(m.memberSha256)) {
          throw new Error('구성원의 중복 여부와 분류 코드, 버전, 해시를 확인하세요.');
        }
        seen.add(code);
        return {categoryCode:code,memberType:m.memberType,memberId:m.memberId,memberVersion:m.memberVersion,
          memberSha256:m.memberSha256,role:code,required:m.required,order:i+1,reviewStatus:'pending'};
      });
      return {setId:s.setId,name:s.name.trim(),setType:'work',setVersion:s.setVersion,members};
    });
    return {format:FORMAT,schemaVersion:1,activeSetId:ids.has(input.activeSetId)?input.activeSetId:sets[0].setId,sets};
  }

  const css = `
  dialog.ouam {--de:#124d46;--ink:#183b37;--mut:#586f6b;--border:#dce5df;--gold:#f6aa38;--pale:#e6f1ed;
    display:none;position:fixed;inset:0;box-sizing:border-box;max-width:none;max-height:none;margin:auto;
    width:min(1390px,96vw);height:min(900px,94dvh);padding:0;border:0;border-radius:19px;background:#fff;
    box-shadow:0 22px 85px #102e2f52;color:var(--ink);font:14px/1.45 Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;
    text-align:left;word-break:keep-all;overflow:hidden;}
  dialog.ouam[open] {display:flex;flex-direction:column}
  dialog.ouam::backdrop {background:#102c30a1;backdrop-filter:blur(3px)}
  .ouam *{box-sizing:border-box;letter-spacing:normal}
  .ouam :is(button,input,select){appearance:auto;margin:0;min-width:0;height:37px;border:1px solid #cedbd5;border-radius:9px;
    padding:0 11px;background:white;color:var(--ink);font:inherit;line-height:1.2;box-shadow:none}
  .ouam button {display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;cursor:pointer;white-space:nowrap;font-weight:650;transition:none}
  .ouam button:hover:not(:disabled){background:#edf5f1;border-color:#80a69e}
  .ouam :is(button,input,select,a):focus-visible{outline:3px solid var(--gold);outline-offset:1px}
  .ouam button:disabled{opacity:.47;cursor:default}
  .ouam button svg,.ouam .ouam-ico svg{display:block;flex:none;width:17px;height:17px}
  .ouam button.ouam-primary{background:var(--de);color:#fff;border-color:var(--de)}
  .ouam button.ouam-primary:hover:not(:disabled){background:#21675f}
  .ouam button.ouam-added{background:var(--pale);border-color:#bad8c9;color:#195a4b}
  .ouam .ouam-icon{padding:0;width:33px;height:33px;background:transparent;border-color:transparent}
  .ouam .ouam-head{flex:none;display:flex;align-items:center;gap:12px;padding:15px 22px;border-bottom:1px solid var(--border);background:#fff}
  .ouam .ouam-head b{font-size:20px;letter-spacing:-.6px}
  .ouam .ouam-head span{font-size:13px;color:var(--mut)}
  .ouam .ouam-head button{margin-left:auto;border-color:var(--border)}
  .ouam .ouam-mark{display:grid;place-items:center;width:35px;height:35px;border-radius:10px;color:var(--gold);background:var(--de)}
  .ouam .ouam-mark svg{width:23px;height:23px}
  .ouam .ouam-layout{display:grid;grid-template-columns:minmax(263px,26%) minmax(325px,1fr) minmax(270px,26%);min-height:0;flex:1}
  .ouam .ouam-pane{min-width:0;display:flex;flex-direction:column;min-height:0;overflow:hidden;padding:18px 16px}
  .ouam .ouam-catalog{border-right:1px solid var(--border);background:#fbfcfa;padding-bottom:0}
  .ouam .ouam-group{display:flex;align-items:center;gap:7px;min-width:0}
  .ouam .ouam-grow{flex:1;min-width:0}
  .ouam .ouam-filter{display:grid;grid-template-columns:minmax(0,1.27fr) minmax(0,1fr);gap:6px;margin:8px 0}
  .ouam .ouam-search{position:relative}
  .ouam .ouam-search input{width:100%;padding-left:34px}
  .ouam .ouam-search .ouam-ico{position:absolute;left:10px;top:10px;color:var(--mut)}
  .ouam .ouam-catalog select{width:100%;padding:0 4px;font-size:13px}
  .ouam .ouam-count{font-size:12px;color:var(--mut);display:flex;align-items:center;justify-content:space-between;margin-bottom:7px}
  .ouam .ouam-link{height:27px;background:none;border:none;padding:0 4px;color:var(--de);font-size:13px}
  .ouam .ouam-scroll{overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bfd1c9 transparent}
  .ouam .ouam-list{flex:1;padding:2px 4px 14px 1px}
  .ouam .ouam-entry{width:100%;display:flex;justify-content:flex-start;gap:9px;border:1px solid transparent;background:transparent;
    padding:8px;height:auto;text-align:left;margin-bottom:2px}
  .ouam .ouam-entry[aria-pressed=true]{border-color:#a4cbbd;background:#e4f1ec;box-shadow:inset 3px 0 var(--de)}
  .ouam .ouam-entry .ouam-thumb{width:44px;height:44px;display:grid;place-items:center;flex-shrink:0;background:#f0f4f1;
    border-radius:8px;color:#81938c}
  .ouam .ouam-thumb>img,.ouam .ouam-thumb>svg{display:block;width:39px;height:39px;object-fit:contain;pointer-events:none}
  .ouam .ouam-entry b,.ouam .ouam-entry small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ouam .ouam-entry small{font:11px/1.4 ui-monospace,monospace;color:var(--mut);margin-top:3px}
  .ouam .ouam-stage{font-size:11px;color:#667b73;flex:none}
  .ouam .ouam-stage[data-made=true]{color:#11665b}
  .ouam .ouam-detail{padding:20px 24px 30px;overflow:auto}
  .ouam .ouam-title{margin:0;font-size:23px;line-height:1.3;letter-spacing:-.6px}
  .ouam .ouam-tag{padding:4px 8px;background:#fdf0d7;color:#754416;border-radius:5px;font-size:12px;font-weight:650}
  .ouam .ouam-code{font:12px/1.5 ui-monospace,monospace;color:var(--mut);overflow-wrap:anywhere;margin:4px 0 13px}
  .ouam .ouam-art{background-color:#f4f7f4;background-image:radial-gradient(#cbd9d4 .8px,transparent .8px);background-size:17px 17px;
    border:1px solid var(--border);border-radius:13px;display:flex;align-items:center;justify-content:center;flex-direction:column;
    flex:none;height:clamp(180px,29dvh,305px);padding:18px;position:relative;overflow:hidden}
  .ouam .ouam-art>img,.ouam .ouam-art>svg{display:block;object-fit:contain;width:100%;height:100%}
  .ouam .ouam-art>img{filter:drop-shadow(0 6px 3px #24483c1c)}
  .ouam .ouam-previewbar{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px 16px;margin-top:9px}
  .ouam .ouam-views{display:flex;align-items:center;gap:3px}
  .ouam .ouam-views button{padding:0 10px;font-size:13px;border-color:transparent;height:30px;color:var(--mut)}
  .ouam .ouam-switch{background:#f0f4f1;border-radius:11px;padding:3px}
  .ouam .ouam-switch button{background:transparent}
  .ouam .ouam-views button[aria-pressed=true],.ouam .ouam-views button[aria-pressed=true]:hover{background:var(--de);color:white}
  .ouam .ouam-actions{margin:15px 0;display:flex;flex-wrap:wrap;gap:8px}
  .ouam .ouam-actions button{flex:1;min-height:39px}
  .ouam .ouam-description{line-height:1.65;font-size:14px;margin:0 0 6px}
  .ouam .ouam-info{padding-top:14px;margin-top:14px;border-top:1px solid var(--border)}
  .ouam .ouam-info h3,.ouam .ouam-settitle{font-size:15px;font-weight:750;line-height:1.4;margin:0 0 9px}
  .ouam .ouam-muted{font-size:13px;color:var(--mut);line-height:1.6;overflow-wrap:anywhere}
  .ouam .ouam-attr{padding:7px 0;border-bottom:1px dashed #e3eae6}
  .ouam .ouam-attr:last-child{border-bottom:0}
  .ouam .ouam-attr strong{font:600 13px ui-monospace,monospace;color:var(--de)}
  .ouam .ouam-attr em{font-size:12px;font-style:normal;background:#f0f4f1;padding:2px 6px;border-radius:5px;margin-left:5px}
  .ouam .ouam-source{padding:6px 0}
  .ouam .ouam-source a{color:var(--de);font-weight:650;text-underline-offset:2px}
  .ouam .ouam-source small{display:block;color:var(--mut);margin-top:3px}
  .ouam .ouam-work{background:#f4f7f4;border-left:1px solid var(--border)}
  .ouam .ouam-work select{width:100%;font-weight:650}
  .ouam .ouam-work .ouam-settitle{margin:0;font-size:16px}
  .ouam .ouam-workhead{margin-bottom:13px}
  .ouam .ouam-setmeta{font-size:12px;margin:8px 0;color:var(--mut)}
  .ouam .ouam-empty{text-align:center;padding:25px 12px;line-height:1.65;font-size:14px;color:var(--mut)}
  .ouam .ouam-empty b{color:var(--de);display:block;font-size:15px;margin-bottom:5px}
  .ouam .ouam-empty .ouam-ico svg{width:31px;height:31px;margin:0 auto 9px}
  .ouam .ouam-members{flex:1;min-height:75px;padding:2px 3px 6px 0}
  .ouam .ouam-member{padding:9px;margin:0 0 6px;background:white;border:1px solid var(--border);border-radius:10px}
  .ouam .ouam-member .ouam-name{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
    text-align:left;height:28px;padding:0 2px;border:none;color:var(--de)}
  .ouam .ouam-member label{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--mut);margin-left:auto;cursor:pointer}
  .ouam .ouam-member label input{width:14px;height:14px;accent-color:var(--de);padding:0}
  .ouam .ouam-member .ouam-icon{height:26px;width:26px}
  .ouam .ouam-file{border-top:1px solid var(--border);padding-top:13px}
  .ouam .ouam-file button{font-size:13px;min-width:0}
  .ouam .ouam-file>.ouam-primary{width:100%;margin-bottom:7px}
  .ouam .ouam-file .ouam-group button{flex:1;padding:0 3px}
  .ouam .ouam-status{margin-top:9px;color:var(--mut);font-size:12px;min-height:18px;overflow-wrap:anywhere}
  .ouam .ouam-warn{color:#99412d;font-size:12px}
  .ouam .ouam-tabs{display:none}
  .ouam [hidden]{display:none!important}
  @media(max-width:960px){
    dialog.ouam{width:98vw;height:97dvh}
    .ouam .ouam-pane{padding:13px 10px}
    .ouam .ouam-layout{grid-template-columns:245px minmax(300px,1fr) 244px}
    .ouam .ouam-actions{gap:5px}
    .ouam .ouam-actions button{font-size:13px;padding:0 5px}
  }
  @media(max-width:830px){
    dialog.ouam{width:100vw;height:100dvh;max-width:100vw;border-radius:0}
    .ouam .ouam-head{padding:11px 15px}
    .ouam .ouam-head b{font-size:17px}
    .ouam .ouam-head span{display:none}
    .ouam .ouam-layout{display:flex}
    .ouam .ouam-pane{display:none;flex:1;border:none;padding:14px 16px}
    .ouam[data-tab=catalog] .ouam-catalog,.ouam[data-tab=detail] .ouam-detail,.ouam[data-tab=work] .ouam-work{display:flex}
    .ouam .ouam-tabs{display:flex;background:#f1f5f1;padding:6px 12px;gap:5px}
    .ouam .ouam-tabs button{flex:1;background:transparent;border:none}
    .ouam .ouam-tabs button[aria-pressed=true],.ouam .ouam-tabs button[aria-pressed=true]:hover{background:var(--de);color:#fff}
    .ouam .ouam-detail{padding-bottom:32px}
    .ouam .ouam-actions button{font-size:14px}
  }
  `;
  let memory;
  window.openManager=function openManager(initialCode=''){
    if(document.querySelector('dialog.ouam[open]')) return;
    const {taxonomy,attributes,pilot,sources,items}=window.ATLAS;
    const types=new Map(taxonomy.map(r=>[r.code,r]));
    const keys=new Map(attributes.map(r=>[r.key,r]));
    const plans=new Map(pilot.map(r=>[r.code,r]));
    const refs=new Map(sources.map(r=>[r.source_id,r]));
    const currentItem=code=>types.has(code)&&Object.hasOwn(items,code)?items[code]:null;
    const made=taxonomy.filter(r=>currentItem(r.code));
    const rows=[...taxonomy].sort((a,b)=>a.priority.localeCompare(b.priority));
    let selected=types.has(initialCode)?initialCode:(made[0]||rows[0]).code;
    let angle=45;
    const canPreview=typeof window.scenePreview==='function';
    let previewMode=canPreview?'scene':'original';
    // Share the editor's SVG references only while this modal is open. A new
    // dialog must pick up any palette edits made since the previous visit.
    const previews=new Map();
    const art=window.AtlasArtwork;
    function connectImages(el){
      for(const image of el.querySelectorAll('img[data-original]')){
        const code=image.dataset.original,view=Number(image.dataset.view)
        art.bind(image,code,()=>image.src=art.original(code,view))
      }
    }
    function preview(code,view){
      const item=currentItem(code);
      if(!item)return '';
      const key=previewMode+':'+code+':'+view;
      if(!previews.has(key)){
        const url=item.views?.[view]?.url;
        const html=previewMode==='scene'?window.scenePreview(code,view):
          item.views&&art?.lazy?`<img data-original="${escape(code)}" data-view="${view}" alt="">`:
          url?`<img src="${escape(url)}" alt="" loading="lazy">`:
          item.recipeId?window.recipePreview?.(code,view):'';
        previews.set(key,html||'');
      }
      return previews.get(key);
    }
    let library=memory || newLibrary(), warning='';
    try{
      const stored=localStorage.getItem(STORE);
      if(stored && !memory)library=validateLibrary(JSON.parse(stored),types);
    }catch(e){warning='이전 저장 내용을 불러올 수 없습니다. JSON 백업을 이용하세요.';}
    const active=()=>library.sets.find(s=>s.setId===library.activeSetId);
    const memberFor=code=>active().members.find(m=>m.categoryCode===code);
    const pinned=m=>{
      const item=currentItem(m.categoryCode);
      return item && item.version===m.memberVersion && item.sha256===m.memberSha256 &&
        (item.assetId||item.recipeId)===m.memberId;
    };
    const dialog=document.createElement('dialog');
    dialog.className='ouam'; dialog.setAttribute('aria-labelledby','ouam-heading');
    const $=selector=>dialog.querySelector(selector);
    const $$=selector=>[...dialog.querySelectorAll(selector)];
    dialog.innerHTML=`
      <style>${css}</style>
      <div class="ouam-head"><div class="ouam-mark">${icon('layers')}</div><b id="ouam-heading">에셋과 세트</b>
        <span>분류 ${rows.length}종　·　도형 ${made.filter(r=>r.kind==='asset').length}종　·　조합 ${made.filter(r=>r.kind==='recipe').length}종</span>
        ${smallButton('close','닫기','close')}</div>
      <div class="ouam-tabs">${[['catalog','목록'],['detail','상세'],['work','작업 세트']].map(([k,title])=>`<button data-m="tab" data-tab="${k}">${title}</button>`).join('')}</div>
      <div class="ouam-layout">
        <div class="ouam-pane ouam-catalog">
          <div class="ouam-search"><span class="ouam-ico">${icon('search')}</span><input id="ouam-q" type="search" autocomplete="off" placeholder="이름 또는 분류 코드" aria-label="에셋 검색"></div>
          <div class="ouam-filter">
            <select id="ouam-group" aria-label="대분류">${option('','전체 대분류')+Object.entries(groups).map(([k,v])=>option(k,v)).join('')}</select>
            <select id="ouam-phase" aria-label="제작 단계">
              <option value="">전체 유형·단계</option><option value="dynamic">조절형</option><option value="fixed">고정형</option><option value="asset">단일 도형</option>
              <option value="recipe">조합 규칙</option><option value="P0">P0 · 기본</option><option value="P1">P1 · 확장</option><option value="P2">P2 · 세부</option>
            </select>
          </div>
          <div class="ouam-count"><span id="ouam-total" aria-live="polite"></span><button data-m="reset" class="ouam-link">필터 초기화</button></div>
          <div class="ouam-list ouam-scroll" aria-label="분류 목록"></div>
        </div>
        <div class="ouam-pane ouam-detail ouam-scroll"></div>
        <div class="ouam-pane ouam-work">
          <div class="ouam-group ouam-workhead"><div class="ouam-settitle ouam-grow">내 작업 세트</div><button class="ouam-link" data-m="new">${icon('add')} 새 세트</button></div>
          <div class="ouam-group" id="ouam-picker"><select id="ouam-set" aria-label="작업 세트 선택"></select>${smallButton('rename','세트 이름 변경','edit')}</div>
          <form id="ouam-editor" hidden class="ouam-group"><input id="ouam-name" aria-label="세트 이름" class="ouam-grow" maxlength="48" placeholder="세트 이름" required>
            <button class="ouam-primary" id="ouam-submit">저장</button>${smallButton('cancel','이름 입력 취소','close')}</form>
          <div class="ouam-setmeta"></div><div class="ouam-members ouam-scroll"></div>
          <div class="ouam-file">
            <button class="ouam-primary" data-m="csv">${icon('download')} 구성표 CSV</button>
            <div class="ouam-group"><button data-m="json">${icon('download')} JSON 저장</button><button data-m="import">${icon('upload')} 복원</button></div>
            <input type="file" accept=".json,application/json" id="ouam-file" hidden>
            <div class="ouam-status" role="status"></div><div class="ouam-warn" id="ouam-warning"></div>
          </div>
        </div>
      </div>`;
    const q=$('#ouam-q'), group=$('#ouam-group'), stage=$('#ouam-phase'), setPicker=$('#ouam-set');
    const list=$('.ouam-list'), detail=$('.ouam-detail'), members=$('.ouam-members');
    const nameForm=$('#ouam-editor'), nameInput=$('#ouam-name'), upload=$('#ouam-file');
    const say=text=>{$('.ouam-status').textContent=text;};
    function save(text='이 브라우저에 작업 세트를 저장했습니다.'){
      memory=library;
      try{
        localStorage.setItem(STORE,JSON.stringify(library));
        $('#ouam-warning').textContent='';
      }catch(e){
        $('#ouam-warning').textContent='브라우저 저장 공간을 사용할 수 없습니다. 작업을 마치기 전에 JSON을 저장하세요.';
        text='이 창에서만 변경 내용이 유지됩니다.';
      }
      say(text);
    }
    function tab(name){
      dialog.dataset.tab=name;
      $$('.ouam-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===name)));
    }
    const thumbnails=art?.lazy&&window.IntersectionObserver?new IntersectionObserver(rows=>{
      for(const row of rows){
        if(!row.isIntersecting||!row.target.isConnected)continue
        thumbnails.unobserve(row.target)
        const code=row.target.parentElement.dataset.code
        row.target.innerHTML=preview(code,45)||icon('cube')
        connectImages(row.target)
      }
    },{root:list,rootMargin:'100px'}):null;
    function showList(keep=false){
      const query=q.value.trim(),compact=searchTerm(query);
      const results=rows.filter(r=>{
        const g=items[r.code]?.category||r.code.split('.')[0];
        if(group.value && g!==group.value)return false;
        const item=currentItem(r.code);
        if(stage.value && !(stage.value===r.priority || (stage.value==='asset' && r.kind==='asset') || (stage.value==='recipe' && r.kind==='recipe') ||
            (stage.value==='dynamic'&&window.AtlasPalette.dynamic(r.code)) || (stage.value==='fixed'&&!window.AtlasPalette.dynamic(r.code)) ||
            (stage.value==='made' && item) || (stage.value==='plan' && !item)))return false;
        const terms=[r.code,groups[g],item?.assetId,item?.recipeId,window.AtlasLots.aliases(r.code),window.AtlasAvenue.aliases[r.code]];
        return window.AtlasPalette.rank(r.code,query,r.name_ko,terms)>=0 ||
          [r.name_ko,...terms].some(t=>t && searchTerm(t).includes(compact));
      });
      $('#ouam-total').textContent=`분류 ${results.length} / ${rows.length}`;
      if(!keep)list.scrollTop=0;
      if(!keep && results.length && (!results.some(r=>r.code===selected)||!$('.ouam-art'))){
        selected=results[0].code; showDetails();
      }
      if(!results.length){
        detail.innerHTML='<div class="ouam-empty"><b>표시할 항목이 없습니다.</b>검색어나 필터를 변경하세요.</div>';
      }
      list.innerHTML=results.length?results.map(r=>{
        const item=currentItem(r.code);
        return `<button data-m="select" data-code="${escape(r.code)}" class="ouam-entry" aria-pressed="${selected===r.code}">
          <span class="ouam-thumb" aria-hidden="true">${thumbnails?'':preview(r.code,45)||icon(r.kind==='recipe'?'layers':'cube')}</span>
          <span class="ouam-grow"><b>${escape(r.name_ko)}</b><small>${escape(r.code)}</small></span>
          <span class="ouam-stage" data-made="${!!item}">${memberFor(r.code)?'✓':item?(r.kind==='recipe'?'조합':'4뷰'):r.priority}</span></button>`;
      }).join(''):`<div class="ouam-empty"><b>일치하는 분류가 없습니다.</b><button data-m="reset">전체 보기</button></div>`;
      if(thumbnails){
        thumbnails.disconnect()
        for(const node of list.querySelectorAll('.ouam-thumb'))thumbnails.observe(node)
      }else if(art?.lazy)connectImages(list)
    }
    function artwork(){
      const item=currentItem(selected);
      const box=$('.ouam-art');
      if(selected.startsWith('traffic_control.marking.')||['crossing.assembly','crossing.zebra'].includes(selected))box.style.background='#637582';
      const html=preview(selected,angle);
      if(html){
        box.setAttribute('role','img');
        box.setAttribute('aria-label',types.get(selected).name_ko+' '+angle+'도 '+(previewMode==='scene'?'장면 스타일':'원본'));
        box.innerHTML=html;
        if(art?.lazy)connectImages(box)
      }else{
        const message=item?.recipeId?'여러 도형을 연결하는 조합 규칙입니다.':'아직 제작하지 않은 분류입니다.';
        box.innerHTML=`<div class="ouam-empty"><div class="ouam-ico">${icon(item?'layers':'cube')}</div><b>${message}</b>
          ${item?'캔버스에서 조합 결과를 확인하세요.':'사진을 라벨링할 수 있습니다.<br>세트 추가와 배치는 제작 후 가능합니다.'}</div>`;
      }
      $$('[data-m=view]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.angle)===angle)));
      $$('[data-m=preview]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preview===previewMode)));
    }
    function updateToggle(){
      const button=$('[data-m=toggle]'), added=!!memberFor(selected);
      if(!button)return;
      button.disabled=!currentItem(selected)&&!added;
      button.classList.toggle('ouam-added',added);
      button.innerHTML=added?icon('check')+' 세트에서 빼기':icon('add')+' 세트에 추가';
      button.title=active().name;
    }
    function showDetails(){
      const t=types.get(selected), item=currentItem(selected), plan=plans.get(selected);
      const label=item ? (item.verification==='concept'?'창작 초안':'미검증 초안'):'미제작';
      const suggestions=[...(related[selected]||related[item?.category||selected.split('.')[0]]||[]),
        ...(t.photo_protocol==='concept_only'?[]:['F01']),'A02'];
      const ids=plan?[...new Set([...split(plan.survey_ids),...split(plan.reference_ids),plan.evidence_id_type,
        plan.production_id,item?.productionId])].filter(id=>refs.has(id)):suggestions.filter(id=>refs.has(id));
      const dependencies=Object.keys(item?.dependencies||{}).filter(c=>types.has(c));
      const attrs=split(t.required_attributes).map(k=>{
        const a=keys.get(k), value=item?.design?.attributes?.[k]?.value;
        const values=String(a?.values_or_range||'').split('|').join(' · ');
        return `<div class="ouam-attr"><strong>${escape(k)}</strong><em>${escape(a?.type)}</em>
          ${value!=null?`<em>설계값 ${escape(Array.isArray(value)?JSON.stringify(value):value)}</em>`:''}
          <div>${escape(a?.rule_ko)}</div><div class="ouam-muted">${escape(values)}</div></div>`;
      }).join('');
      const sources=ids.map(id=>{
        const r=refs.get(id);
        const title=escape(id+' · '+r.title);
        const link=/^https?:\/\//.test(r.url)?`<a href="${escape(r.url)}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`:`<b>${title}</b>`;
        return `<div class="ouam-source">${link}<small>${escape([r.provider,r.project_use,r.terms_seen].filter(Boolean).join(' · '))}</small></div>`;
      }).join('');
      detail.innerHTML=`
        <div class="ouam-group"><h2 class="ouam-title ouam-grow">${escape(t.name_ko)}</h2><span class="ouam-tag">${label}</span></div>
        <div class="ouam-code">${window.AtlasPalette.badge(selected)}　${escape(t.priority)}　/　${escape(t.code)}${item?'　/　v'+escape(item.version):''}</div>
        <div class="ouam-art"></div>
        ${item?.views||item?.recipeId&&window.recipePreview?`<div class="ouam-previewbar">
          ${canPreview?`<div class="ouam-views ouam-switch" role="group" aria-label="목록과 상세 미리보기">
            <button data-m="preview" data-preview="scene">장면 스타일</button>
            <button data-m="preview" data-preview="original">원본</button>
          </div>`:''}
          <div class="ouam-views" role="group" aria-label="시점">${angles.map(a=>`<button data-m="view" data-angle="${a}">${a}°</button>`).join('')}</div>
        </div>`:''}
        <div class="ouam-actions">
          ${t.kind==='asset'&&t.photo_protocol!=='concept_only'?`<button data-m="labels">${icon('label')} 라벨링</button>`:''}
          <button data-m="toggle"></button>
          ${window.AtlasShelves.automatic(selected)?'<span>분류와 기존 도면에 쓰이는 부품입니다. 경계와 높이는 길에서 편집하세요.</span>':
            `<button data-m="place" class="ouam-primary" ${item?'':'disabled'}>${icon('pick')} ${selected===window.AtlasAvenue.support?'어린 가로수로 배치':'캔버스에 배치'}</button>`}
        </div>
        ${item?.views?`<div class="ouam-group"><button data-m="download-view" class="ouam-link">현재 시점 원본 SVG 저장</button>
          <button data-m="download-meta" class="ouam-link">원본 정보 JSON</button></div>
          <div class="ouam-muted">원본 파일에는 장면 스타일이 적용되지 않습니다.</div>`:''}
        <p class="ouam-description">${escape(t.definition)}</p><div class="ouam-muted">${escape(t.exclude_or_distinguish)}</div>
        ${item?.design?.dimensions?`<div class="ouam-muted">설계 크기　${escape(item.design.dimensions.join(' × '))} mm</div>`:''}
        ${dependencies.length?`<div class="ouam-info"><h3>연결한 부품과 조합 ${dependencies.length}종</h3>
          ${dependencies.map(code=>`<button class="ouam-link" data-m="part" data-code="${escape(code)}">${escape(types.get(code).name_ko)}</button>`).join('')}</div>`:''}
        ${attrs?`<div class="ouam-info"><h3>필수 속성</h3>${attrs}</div>`:''}
        <div class="ouam-info"><h3>촬영 구도</h3>${escape(shots[t.photo_protocol])}</div>
        ${plan?`<div class="ouam-info"><h3>제작과 확인</h3><div>${escape(plan.make)}</div><div class="ouam-muted">${escape(plan.check)}</div>
          ${item?.productionId?`<div class="ouam-muted">초안 제작 ${escape(item.productionId)} · 계획 ${escape(plan.production_id)}</div>`:''}</div>`:''}
        <div class="ouam-info"><h3>${plan?'조사·제작 자료원':'참고 자료 후보'}</h3>${sources||'<div class="ouam-muted">이 분류에 연결된 개별 자료원이 아직 없습니다.</div>'}
          <div class="ouam-muted">조사용 자료와 제작 계획은 현장 증빙과 별도로 관리합니다.</div></div>`;
      detail.scrollTop=0;
      artwork();updateToggle();
    }
    function showWork(){
      setPicker.innerHTML=library.sets.map(s=>option(s.setId,s.name)).join('');
      setPicker.value=active().setId;
      const set=active(), count=set.members.length, stale=set.members.some(m=>!pinned(m));
      $('.ouam-setmeta').textContent=`구성원 ${count}개　·　v${set.setVersion}　·　검수 전`;
      members.innerHTML=count?set.members.map((m,i)=>{
        const t=types.get(m.categoryCode);
        return `<div class="ouam-member" data-code="${escape(t.code)}">
          <div class="ouam-group"><button data-m="part" class="ouam-name ouam-grow">${i+1}. ${escape(t.name_ko)}</button>
            ${smallButton('up','위로 이동','arrow',i?'':'disabled')}${smallButton('remove',t.name_ko+' 해제','close')}</div>
          <div class="ouam-group"><small>${t.kind==='asset'?'도형':'조합'} · v${escape(m.memberVersion)}</small>
          <label><input type="checkbox" data-m="required" ${m.required?'checked':''}>필수</label></div>
          ${pinned(m)?'':'<div class="ouam-warn">현재 원본과 다릅니다. 버전을 확인하고 다시 추가하세요.</div>'}
        </div>`;
      }).join(''):`<div class="ouam-empty"><div class="ouam-ico">${icon('layers')}</div>
        <b>아직 구성원이 없습니다.</b>상세 화면에서 필요한 도형이나<br>조합을 세트에 추가하세요.</div>`;
      const button=$('[data-m=csv]');
      button.disabled=!count||stale;
      button.title=stale?'원본이 달라진 항목을 먼저 확인하세요.':'현재 세트의 구성표만 저장합니다.';
      updateToggle();
    }
    function editName(mode){
      nameForm.hidden=!mode; $('#ouam-picker').hidden=!!mode;
      nameForm.dataset.mode=mode||'';
      nameInput.setCustomValidity('');
      if(!mode)return;
      nameInput.value=mode==='rename'?active().name:'';
      $('#ouam-submit').textContent=mode==='rename'?'저장':'만들기';
      nameInput.focus();nameInput.select();
    }
    function commit(message) {
      const set=active(), parts=set.setVersion.split('.');
      parts[2]=String(Number(parts[2])+1);
      set.setVersion=parts.join('.');
      set.members.forEach((m,i)=>{m.order=i+1;});
      save(message);showList(true);showWork();
    }
    function toggle(code){
      const set=active();
      if(memberFor(code)){
        set.members=set.members.filter(m=>m.categoryCode!==code);
        commit('세트에서 해제했습니다. 원본은 유지됩니다.');
      }else{
        const item=currentItem(code);
        if(!item)return;
        set.members.push({categoryCode:code,memberType:types.get(code).kind,memberId:item.assetId||item.recipeId,
          memberVersion:item.version,memberSha256:item.sha256,role:code,required:true,order:set.members.length+1,reviewStatus:'pending'});
        commit(types.get(code).name_ko+' 항목을 추가했습니다.');
        members.scrollTop=members.scrollHeight;
      }
    }
    function saveCsv(){
      const s=active();
      if(!s.members.length || !s.members.every(pinned))return;
      const lines=s.members.map(m=>[s.setId,s.setVersion,'work',m.memberType,m.memberId,m.memberVersion,m.memberSha256,
        m.categoryCode,m.required,m.order,'pending'].join(','));
      download(s.setId+'.csv','\uFEFF'+[HEAD,...lines].join('\r\n')+'\r\n','text/csv;charset=utf-8');
      say('선택한 작업 세트의 구성표를 저장했습니다.');
    }
    nameInput.addEventListener('input',()=>nameInput.setCustomValidity(''));
    nameForm.addEventListener('submit',e=>{
      e.preventDefault();
      const name=nameInput.value.trim(), add=nameForm.dataset.mode==='new';
      const duplicate=library.sets.some(s=>s.name===name&&(add||s!==active()));
      if(!name||duplicate){
        nameInput.setCustomValidity(name?'이미 사용 중인 이름입니다.':'세트 이름을 입력하세요.');
        nameInput.reportValidity(); return;
      }
      if(add){
        const created=newSet(name);
        library.sets.push(created);library.activeSetId=created.setId;
      }else active().name=name;
      editName();save(add?'새 세트를 만들었습니다.':'세트 이름을 변경했습니다.');showWork();showList(true);
    });
    setPicker.addEventListener('change',()=>{
      library.activeSetId=setPicker.value;save();showWork();showList(true);members.scrollTop=0;
    });
    upload.addEventListener('change',async()=>{
      const file=upload.files[0]; upload.value='';
      if(!file)return;
      try{
        if(file.size>15_000_000)throw new Error('15 MB 이하의 작업 세트 JSON을 선택하세요.');
        const next=validateLibrary(JSON.parse((await file.text()).replace(/^\uFEFF/,'')),types);
        if(next.sets.some(s=>s.members.some(m=>!currentItem(m.categoryCode))))throw new Error('미제작 분류가 포함된 세트는 복원할 수 없습니다.');
        if(!dialog.open)return;
        if((library.sets.length>1||active().members.length||active().name!=='첫 작업 세트') &&
           !window.confirm('현재 작업 세트 전체를 백업의 '+next.sets.length+'개 세트로 교체할까요? 현재 내용이 필요하면 먼저 JSON으로 저장하세요.'))return;
        library=next;editName();save('작업 세트 '+next.sets.length+'개를 복원했습니다.');showWork();showList(true);
      }catch(err){say(err instanceof SyntaxError?'JSON 파일을 읽을 수 없습니다.':err.message);}
    });
    dialog.addEventListener('change',e=>{
      if(e.target.matches('[data-m=required]')){
        memberFor(e.target.closest('[data-code]').dataset.code).required=e.target.checked;
        commit('필수 여부를 변경했습니다.');
      }
    });
    function reset(){q.value='';stage.value='';group.value='';showList();}
    function reveal(code){
      if(!types.has(code))return;
      selected=code;
      if(!list.querySelector('[data-code="'+selected+'"]'))reset();
      for(const row of list.querySelectorAll('.ouam-entry'))row.setAttribute('aria-pressed',String(row.dataset.code===selected));
      showDetails();tab('detail');
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    }
    q.addEventListener('input',()=>showList());
    group.addEventListener('change',()=>showList());
    stage.addEventListener('change',()=>showList());
    dialog.addEventListener('click',e=>{
      const button=e.target.closest('button[data-m]');
      if(!button || button.disabled)return;
      const code=button.closest('[data-code]')?.dataset.code;
      switch(button.dataset.m){
        case 'close': dialog.close(); break;
        case 'reset': reset();break;
        case 'tab': tab(button.dataset.tab);break;
        case 'select': case 'part': reveal(code);break;
        case 'download-view':{
          const item=currentItem(selected)
          if(!window.VIEWS[selected]){
            art.retry()
            say('그림을 불러오는 중입니다. 잠시 후 다시 시도하세요.')
            break
          }
          const mime='image/svg+xml;charset=utf-8'
          const [x,y,w,h]=item.views[angle].bounds
          const raw='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x,y,w,h].join(' ')+'" width="800" height="'+Number((800*h/w).toFixed(1))+'">'+window.VIEWS[selected][angle]+'</svg>\n'
          download(selected+'-'+angle+'.svg',raw,mime)
          break
        }
        case 'download-meta': {
          const meta=JSON.parse(JSON.stringify(currentItem(selected)))
          delete meta.sha256
          Object.values(meta.views).forEach(view=>delete view.url)
          download(selected+'.json',JSON.stringify(meta,null,2)+'\n','application/json')
          break
        }
        case 'view': angle=Number(button.dataset.angle);artwork();break;
        case 'preview':
          if(previewMode!==button.dataset.preview){
            previewMode=button.dataset.preview;
            showList(true);artwork();
          }
          break;
        case 'new':case 'rename':editName(button.dataset.m);break;
        case 'cancel':editName();break;
        case 'toggle':toggle(selected);break;
        case 'remove':toggle(code);break;
        case 'up':{
          const entries=active().members, i=entries.indexOf(memberFor(code));
          if(i>0){[entries[i-1],entries[i]]=[entries[i],entries[i-1]];commit('구성 순서를 변경했습니다.');}
          break;
        }
        case 'csv': saveCsv();break;
        case 'json':download('atlas-worksets.json',JSON.stringify(library,null,2),'application/json');say('전체 세트를 JSON으로 저장했습니다.');break;
        case 'import':upload.click();break;
        case 'place':if(currentItem(selected)){dialog.close();window.pickAsset(selected);}break;
        case 'labels':dialog.close();window.openLabels(selected);break;
      }
    });
    dialog.addEventListener('close',()=>{thumbnails?.disconnect();dialog.remove()},{once:true});
    dialog.addEventListener('cancel',e=>{if(!nameForm.hidden){e.preventDefault();editName();}});
    document.body.appendChild(dialog);
    tab(types.has(initialCode)?'detail':'catalog');
    showList(true);showDetails();showWork();
    say('CSV는 현재 세트, JSON은 전체 세트를 저장합니다.');
    $('#ouam-warning').textContent=warning;
    dialog.showModal();
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  };
})();
