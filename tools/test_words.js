// The words on screen: 해요체, one name per thing, and no hint that names a
// button nobody can find. Reads the sources, so a new text is checked at once.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8')
// Not on screen: the art, the reviewed catalogue, search words, and the
// recording panel that only exists on a developer's machine.
const hidden=new Set(['library','sizeart','catalog','tracepanel','tracing','words'])
const texts={}
for(const file of fs.readdirSync(path.join(root,'app')))if(file.endsWith('.js')&&!hidden.has(file.slice(0,-3)))
 texts['app/'+file]=read('app/'+file).replace(/^\s*\/\/.*$/gm,'').replace(/ \/\/ .*$/gm,'')
for(const file of fs.readdirSync(path.join(root,'api')))if(file.endsWith('.mjs'))texts['api/'+file]=read('api/'+file).replace(/^\s*\/\/.*$/gm,'')
texts['index.html']=read('index.html')
// The instructions for the AI are not read by a person.
const prompt=/const subjects=\{[\s\S]*?\nfunction serialize/
assert.match(texts['app/facility.js'],prompt)
texts['app/facility.js']=texts['app/facility.js'].replace(prompt,'\nfunction serialize')
// Old names stay findable in the search.
for(const [file,words] of [['app/palette.js',/const extras = \{[\s\S]*?\n {2}\};/],['app/editor.js',/const aliases=\{[\s\S]*?\}\nconst /]]){
 assert.match(texts[file],words,file)
 texts[file]=texts[file].replace(words,'const ')
}

function find(pattern,why,allow=[]){
 for(const [file,text] of Object.entries(texts))for(const m of text.matchAll(pattern)){
  const line=text.slice(0,m.index).split('\n').length
  const around=text.slice(Math.max(0,m.index-40),m.index+m[0].length+20).replace(/\n/g,' ')
  if(allow.some(a=>a instanceof RegExp?a.test(around):around.includes(a)))continue
  assert.fail(file+':'+line+' '+why+': '+around)
 }
}
find(/[가-힣]+(니다|니까|십시오)(?![가-힣])/g,'formal ending, write 해요체')
find(/보도 ?블[록럭]|연속 차도|직선 차도|대지 ?바닥|경사로 단품/g,'say 차도, 보도, 대지',[/'대지바닥'\.startsWith\(q/,
 // The blocks themselves, as a setting of a 보도.
 "paver:['paver','보도블록']",'‘속성’의 ‘보도블록’에서'])
find(/코너/g,'say 모퉁이')
find(/끌어 (?:이동|수정|추가)(?!하)|끌어 [가-힣 ]*조절(?!해|하)|눌러 추가(?!하)/g,'write a sentence, not notes',['노면만 · 끌어 폭 조절'])
// 도로 is what a map or a law speaks of. What is drawn is a 차도.
find(/(?<![가-힣])도로(?:에 |는 |가 |를 |와 나란| 쪽| 폭| 연결| 경계| 안쪽| 위| 옆| 끝)/g,'say 차도')
find(/되돌리기|언두/g,'say 실행 취소')
// The names of columns in a file someone opens keep their spelling.
find(/㎡/g,'write m²',[/면적㎡'/])

// Every ‘name’ in a sentence is written on a button, a label or a tab.
const all=Object.values(texts).join('\n')
const built=['전체 턱낮춤','이 모퉁이 턱낮춤','내 건물 고치기'] // put together in curbpanel.js and drawing.js
let names=0
for(const [file,text] of Object.entries(texts))for(const [,name] of text.matchAll(/‘([^’'<>\n]{1,40})’/g)){
 if(built.includes(name)){names++;continue}
 const plain=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
 assert.match(all,new RegExp("(?:['\">`]|^)[^‘'\">`\\n]{0,12}(?<!‘)"+plain+"(?!’)",'m'),file+' names ‘'+name+'’, but no button has that name')
 names++
}
assert.ok(names>40)
// README: no chapter without text, and a path of buttons names them as they are on screen.
const readme=read('README.md')
for(const [,level,title,next] of readme.matchAll(/^(#+) (.+)\n+(?=(#+) )/gm))assert.ok(next.length>level.length,'nothing stands under '+title)
// Making a scene from a map is closed for now (mapsOpen in editor.js), so nothing in front of a visitor offers it.
assert.doesNotMatch(readme,/지도에서|지도 위|OSM 장소/,'README offers the map, which is closed')
assert.doesNotMatch(read('index.html').match(/<button id="load"[^>]*>/)[0],/지도/,'the open button offers the map, which is closed')
const labels=Object.entries(texts).filter(([file])=>file!=='app/traceevents.js').map(([,text])=>text).join('\n')
// ⋯ is an icon, and ‘내 건물 고치기’ is put together in drawing.js.
let paths=0
for(const [,path] of readme.matchAll(/\*\*([^*\n]+ → [^*\n]+)\*\*/g))for(const name of path.split(/ → | · /)){
 const plain=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
 assert.ok(['⋯','내 건물 고치기'].includes(name)||new RegExp("['\">`]"+plain+"(?=['\"<`]| <)").test(labels),'README names **'+name+'**, but nothing on screen has that name')
 paths++
}
assert.ok(paths>20)
console.log('PASS ·',Object.keys(texts).length,'files in 해요체, one name per thing,',names,'button names that exist')
