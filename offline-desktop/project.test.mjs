import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {runProject,plan} from './project.mjs'
import {decision} from './check.mjs'
import {revise} from './revise.mjs'
const read=p=>JSON.parse(readFileSync(p))
const tasks=[{instruction:'define',needs:[]},{instruction:'use',needs:[1]},{instruction:'other',needs:[]}]
function setup(t){
 const folder=mkdtempSync(join(tmpdir(),'r10-'));t.after(()=>rmSync(folder,{recursive:true,force:true}))
 const calls=[]
 const engine={ready:async()=>{},generate:async(model,system,data,format)=>{
  calls.push({model,system,data,format})
  if(system.startsWith('Split'))return JSON.stringify({tasks})
  if(data.draft)return JSON.stringify({verdict:'ready',feedback:'test feedback'})
  return 'draft '+data.instruction
 }}
 return {goal:'small task',engine,folder,calls}
}
test('only distinct tasks and earlier dependencies allowed',()=>{
 for(const needs of [[2],[0],[-1],[1,1],['1']])assert.throws(()=>plan({tasks:[tasks[0],{...tasks[1],needs}]}))
 assert.throws(()=>plan({tasks:[tasks[0],tasks[0]]}))
 assert.throws(()=>plan({tasks:[]}))
})
test('roles rotate, upstream output reaches both agents, completed run is reusable',async t=>{
 const o=setup(t),result=await runProject(o)
 assert.equal(o.calls.length,7)
 assert.notEqual(o.calls[1].model,o.calls[2].model)
 assert.equal(o.calls[2].model,o.calls[3].model)
 for(const i of [3,4])assert.equal(o.calls[i].data.inputs[0].proposal,'draft define')
 assert.equal(o.calls[2].data.draft,'draft define')
 assert.ok(result.rows.every(t=>t.state==='reviewed'))
 o.engine.ready=assert.fail
 await runProject(o)
 assert.equal(o.calls.length,7)
})
test('review interruption isolates dependent work and resumes from draft',async t=>{
 const o=setup(t),generate=o.engine.generate
 o.engine.generate=async(...args)=>args[2].draft==='draft define'?'bad JSON':generate(...args)
 assert.deepEqual((await runProject(o)).rows.map(r=>r.state),['error','blocked','reviewed'])
 o.engine.generate=generate
 assert.ok((await runProject(o)).rows.every(t=>t.state==='reviewed'))
 assert.equal(o.calls.filter(c=>c.data.instruction==='define'&&!c.data.draft).length,1)
})
test('revision and human acceptance unlock dependency using revised text',async t=>{
 const o=setup(t),generate=o.engine.generate
 o.engine.generate=async(...args)=>args[2].draft==='draft define'?JSON.stringify({verdict:'revise',feedback:'change interface'}):generate(...args)
 const {dir,rows}=await runProject(o)
 assert.deepEqual(rows.map(r=>r.state),['revision required','blocked','reviewed'])
 const pair=['author','reviewer'].map(r=>read(join(dir,'task-1.'+r+'.json')))
 const d=decision(pair,'request-revision','correct it')
 const rev=await revise(d,{folder:o.folder,engine:{ready:async()=>{},generate:async(m,s,x)=>x.draft?'updated':'corrected'}})
 const updated=['author','reviewer'].map(r=>read(join(rev.file,'..',r+'.json')))
 o.approval=decision(updated,'accept-draft','checked')
 const out=await runProject(o)
 assert.deepEqual(out.rows.map(r=>r.state),['accepted','reviewed','reviewed'])
 assert.equal(o.calls.at(-1).data.inputs[0].proposal,'corrected')
 await runProject(o)
})
test('changed files stop reuse',async t=>{
 const o=setup(t),{dir}=await runProject(o)
 const f=join(dir,'task-1.author.json')
 writeFileSync(f,JSON.stringify({...read(f),output:'other'}))
 assert.deepEqual((await runProject(o)).rows.map(r=>r.state),['error','blocked','reviewed'])
})
test('concurrent launch cannot share lock',async t=>{
 const o=setup(t)
 const first=runProject(o)
 await assert.rejects(runProject(o),/locked/)
 await first
})
test('invalid plan retries once and never calls workers',async t=>{
 const o=setup(t);let n=0
 o.engine.generate=()=>{n++;return '{}'}
 await assert.rejects(runProject(o),/invalid plans/)
 assert.equal(n,2)
})
test('board escapes untrusted content',async t=>{
 const o=setup(t);o.goal='<script>alert(1)</script>'
 const {dir}=await runProject(o)
 assert.ok(!readFileSync(join(dir,'Board.html'),'utf8').includes('<script>'))
})
