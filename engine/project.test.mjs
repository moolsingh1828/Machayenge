import {test} from 'node:test'
import assert from 'node:assert/strict'
import {project} from './project.mjs'
test('one goal reaches only the selected builder without changes',async()=>{
 for(const kind of ['tracker','utility','database']){
  const events=[]
  const goal='Example & special characters % !'
  const dir=await project(goal,{choose:async()=>({kind}),log:()=>{},checkDocker:()=>events.push('docker'),
   database:async input=>{events.push('database');return input.goal},
   tracker:async input=>{events.push('tracker');return input.goal},
   utility:async input=>{events.push('utility');return input.goal}})
  assert.equal(dir,goal)
  assert.deepEqual(events,kind==='utility'?['docker','utility']:[kind])
 }
})
test('unsupported and invalid plans stop before any build',async()=>{
 let attempts=0
 await assert.rejects(project('Build a bank',{choose:async()=>({kind:'unsupported'})}),/No project/)
 await assert.rejects(project('Build an app',{choose:async()=>{attempts++;return {kind:'unknown'}}}),/Choose/)
 assert.equal(attempts,3)
})
