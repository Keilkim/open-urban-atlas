'use strict'
const assert=require('node:assert/strict')
require('../app/history')
const {create}=globalThis.AtlasHistory
const entry=(name,size=10)=>({name,json:'x'.repeat(size)})

// Undo moves the current state onto the redo stack and back again.
{
 const h=create()
 assert.equal(h.canUndo(),false)
 assert.equal(h.step(true,entry('now')),undefined,'Nothing to undo')
 h.push(entry('a'))
 h.push(entry('b'))
 assert.equal(h.step(true,entry('c')).name,'b')
 assert.equal(h.canRedo(),true)
 assert.equal(h.step(false,entry('b')).name,'c')
 assert.equal(h.canRedo(),false)
 assert.deepEqual(h.size(),{undo:2,redo:0,chars:20})
}

// A new edit clears the redo stack and its weight.
{
 const h=create()
 h.push(entry('a'))
 h.step(true,entry('b',30))
 assert.equal(h.size().chars,30)
 h.push(entry('c'))
 assert.deepEqual(h.size(),{undo:1,redo:0,chars:10})
}

// The step limit drops the oldest entries first.
{
 const h=create({maxSteps:3})
 for(const name of 'abcde')h.push(entry(name))
 assert.equal(h.size().undo,3)
 assert.equal(h.step(true,entry('f')).name,'e')
 assert.equal(h.step(true,entry('e')).name,'d')
 assert.equal(h.step(true,entry('d')).name,'c')
 assert.equal(h.step(true,entry('c')),undefined)
}

// The size budget trims old steps, but never below the minimum count.
{
 const h=create({maxSteps:100,minSteps:2,maxChars:100})
 for(let i=0;i<10;i++)h.push(entry(String(i),40))
 assert.deepEqual(h.size(),{undo:2,redo:0,chars:80})
 h.push(entry('huge',500))
 assert.equal(h.size().undo,2,'Large scenes keep the minimum number of steps')
 assert.equal(h.step(true,entry('now',1)).name,'huge')
}

// Redo can grow the undo stack, so it trims as well.
{
 const h=create({maxSteps:2,minSteps:1})
 h.push(entry('a'))
 h.push(entry('b'))
 h.step(true,entry('c'))
 h.step(true,entry('b'))
 h.push(entry('x'))
 h.step(true,entry('y'))
 h.step(false,entry('x'))
 assert.ok(h.size().undo<=2)
 h.clear()
 assert.deepEqual(h.size(),{undo:0,redo:0,chars:0})
}
console.log('PASS · undo and redo stacks, redo reset, step and size limits with a minimum')
