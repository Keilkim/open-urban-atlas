// node tools/test_places.mjs — synthetic fixtures, no network or index writes.
import assert from 'node:assert/strict'
import {createLookup} from '../api/_places.mjs'

const date='2026-12-15'
const rows=[
 ['북한강공원','공원',37.5201,127.02],
 ['한강대교','명소',37.5101,126.98],
 ['한강','산',37.5201,127.03],
 ['한강역사공원','공원',37.5201,127.04],
 ['서울숲'.normalize('NFD'),'공원',37.5441,127.0375],
 ['서울   숲','공원',37.5441,127.0385], // ~88 m east
 ['서울숲','역',37.5441,127.0375],
 ['서울숲','공원',37.5441,127.0387], // ~106 m east
 ['Blue  Garden','공원',36,126],['BLUE Garden','공원',36.0002,126],
 ['이름없음','명소',NaN,127],['이름없음','광장',37,181],null,[],
 ...['명소','학교','마을','역','도시','동네','공원','녹지'].map((kind,i)=>['행복',kind,37+i*.001,127])
]
const lookup=createLookup({date,rows})
assert.deepEqual(lookup(' 한  강 ').results.map(p=>p.name),
 ['한강 · 산','한강역사공원 · 공원','한강대교 · 명소','북한강공원 · 공원'])
const forest=lookup(' 서 울\t숲 '.normalize('NFD'))
assert.deepEqual(forest,{snapshot:date,results:[
 {name:'서울숲 · 공원 · 37.5441, 127.0375',lat:37.5441,lon:127.0375},
 {name:'서울숲 · 공원 · 37.5441, 127.0387',lat:37.5441,lon:127.0387},
 {name:'서울숲 · 역 · 37.5441, 127.0375',lat:37.5441,lon:127.0375}
]})
assert.deepEqual(lookup('서울 숲 역').results,[{name:'서울숲 · 역',lat:37.5441,lon:127.0375}])
assert.deepEqual(lookup('blueGARDEN').results,[{name:'Blue Garden · 공원',lat:36,lon:126}])
const many=lookup('행복').results
assert.equal(many.length,6)
assert.deepEqual(many.slice(0,4).map(p=>p.name.split(' · ')[1]),['공원','도시','동네','역'])
assert.deepEqual(lookup('서울숲'),forest)
for(const q of [null,42,'   ','이름없음','없는장소','.*','가'.repeat(101)])
 assert.deepEqual(lookup(q),{results:[],snapshot:date})
assert.throws(()=>createLookup({date,rows:null}),/Invalid place snapshot/)
console.log('PASS · Korean place ranking, normalization, distance, disambiguation and result cap')
