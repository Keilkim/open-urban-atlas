'use strict'
const assert=require('node:assert/strict')
globalThis.crypto??=require('node:crypto').webcrypto
require('../app/folder')
const {supported,pick,create}=globalThis.AtlasFolder
const fail=name=>new DOMException(name,name)

// An in-memory directory with a separate swap buffer and file identities.
// No user directories or native dialogs are touched in these tests.
function fixture(){
 const entries=new Map(),commits=[]
 let active=0,aborts=0
 const directory={
  name:'내 도시',allowed:true,entries,commits,
  get active(){return active},get aborts(){return aborts},
  async getFileHandle(name,options={}){
   if(!this.allowed)throw fail('NotAllowedError')
   if(!entries.has(name)){
    if(!options.create)throw fail('NotFoundError')
    entries.set(name,{data:''})
    this.onCreate?.(entries.get(name))
   }
   const entry=entries.get(name)
   return {
    entry,isSameEntry:async other=>other.entry===entry,
    getFile:async()=>new Blob([entry.data]),
    async createWritable({mode}){
     assert.equal(mode,'exclusive')
     if(entry.locked)throw fail('NoModificationAllowedError')
     entry.locked=true
     active++
     let pending
     return {
      async write(text){
       pending=text
       await directory.onWrite?.(entry)
      },
      async close(){
       if(!directory.allowed)throw fail('NotAllowedError')
       entry.data=pending
       commits.push(pending)
       active--;entry.locked=false
      },
      async abort(){active--;entry.locked=false;aborts++}
     }
    }
   }
  }
 }
 return directory
}

async function run(){
 const directory=fixture()
 let called=0
 globalThis.showDirectoryPicker=options=>{
  called++
  assert.equal(options.mode,'readwrite')
  return Promise.resolve(directory)
 }
 globalThis.isSecureContext=false
 assert.equal(supported(),false)
 await assert.rejects(pick(),{name:'NotSupportedError'})
 globalThis.isSecureContext=true
 assert.equal(supported(),true)
 const selected=pick()
 assert.equal(called,1) // Picker must see the original user activation.
 assert.equal(await selected,directory)
 globalThis.showDirectoryPicker=()=>Promise.reject(fail('AbortError'))
 await assert.rejects(pick(),{name:'AbortError'})
 delete globalThis.showDirectoryPicker
 assert.equal(supported(),false)

 const a=create(directory),b=create(directory)
 assert.equal(a.folder,directory.name)
 assert.match(a.name,/^urban-atlas-\d{8}-\d{6}-[0-9a-f]{32}\.json$/)
 assert.notEqual(a.name,b.name)
 assert.equal(directory.entries.size,0)
 await Promise.all([a.write('{"길":1}'),b.write('{"길":2}'),a.write('{"길":3}')])
 assert.equal(directory.entries.size,2)
 assert.equal(directory.entries.get(a.name).data,'{"길":3}')
 assert.equal(directory.entries.get(b.name).data,'{"길":2}')
 assert.equal(directory.active,0)

 // Neither a pre-existing zero-byte file nor a competing creator is ours.
 for(const data of ['', 'original']){
  const other=create(directory)
  directory.entries.set(other.name,{data})
  await assert.rejects(other.write('new'),{name:'InvalidModificationError'})
  assert.equal(directory.entries.get(other.name).data,data)
 }
 const concurrent=create(directory)
 directory.onCreate=entry=>{entry.data='external'}
 await assert.rejects(concurrent.write('new'),{name:'InvalidModificationError'})
 assert.equal(directory.entries.get(concurrent.name).data,'external')
 delete directory.onCreate

 // A same-length change and a replacement with identical content are distinct conflicts.
 directory.entries.get(a.name).data='{"길":0}'
 await assert.rejects(a.write('changed'),{name:'InvalidModificationError'})
 assert.equal(directory.entries.get(a.name).data,'{"길":0}')
 directory.entries.set(b.name,{data:'{"길":2}'})
 await assert.rejects(b.write('changed'),{name:'InvalidModificationError'})

 const missing=create(directory)
 await missing.write('original')
 directory.entries.delete(missing.name)
 await assert.rejects(missing.write('new'),{name:'NotFoundError'})
 assert.equal(directory.entries.has(missing.name),false)
 const denied=create(directory)
 directory.allowed=false
 await assert.rejects(denied.write('new'),{name:'NotAllowedError'})
 assert.equal(directory.entries.has(denied.name),false)

 for(const reason of ['InvalidModificationError','NotAllowedError','QuotaExceededError']){
  const dir=fixture(),writer=create(dir)
  await writer.write('first')
  dir.onWrite=entry=>{
   if(reason==='InvalidModificationError')entry.data='other'
   else if(reason==='NotAllowedError')dir.allowed=false
   else throw fail(reason)
  }
  await Promise.all(['second','third'].map(value=>assert.rejects(writer.write(value),{name:reason})))
  assert.deepEqual(dir.commits,['first'])
  assert.equal(dir.active,0)
  assert.equal(dir.aborts,1)
  assert.equal(dir.entries.get(writer.name).data,reason==='InvalidModificationError'?'other':'first')
 }
 console.log('PASS · folder picker, independent writers, ordered commits, collisions, replacement, deletion, revoked access and aborted writes')
}
run().catch(error=>{console.error(error);process.exitCode=1})
