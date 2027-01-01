import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {dispatch} from './desktop.mjs'
const goal='Build a utility'
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'r13-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 writeFileSync(join(root,'goal.txt'),goal)
 const engine={ready:async()=>{},generate:async(m,s,x)=>{
  if(s.startsWith('Split'))return JSON.stringify({tasks:[{instruction:'utility',needs:[]},{instruction:'main',needs:[1]}]})
  if(x.proposed||x.draft)return JSON.stringify({verdict:'ready',feedback:'Fixture review'})
  const path=x.path??(x.instruction||'utility')+'.mjs'
  const content=x.path?'import "./utility.mjs"':x.instruction==='main'?'import "./bad.mjs"':'export const n=1'
  return JSON.stringify({files:[{path,content}]})
 }}
 return (action,args={})=>dispatch({goal,action,...args},{root,engine})
}
const approve=(run,r)=>run('accept',{id:r.id,token:r.token,note:'checked'})
test('desktop lifecycle includes approval, validation, repair and rollback',async t=>{
 const run=setup(t)
 assert.deepEqual((await run('list')).projects,[])
 const p=await run('run')
 assert.equal((await run('list')).projects[0].goal,goal)
 await assert.rejects(run('preview'),/acceptance/)
 await approve(run,p.rows[0])
 const v=await approve(run,p.rows[1])
 assert.ok(v.rows.every(r=>r.state==='accepted'))
 const pre=await run('preview')
 assert.equal(pre.files.length,2)
 await assert.rejects(run('build',{token:'changed'}),/Preview/)
 const first=await run('build',{token:pre.token})
 assert.equal(first.issues[0].code,'missing-import')
 const rep=await run('repair')
 assert.ok(rep.proposal.ready)
 await assert.rejects(run('apply',{token:'old'}),/Stale/)
 const fixed=await run('apply',{token:rep.token})
 assert.deepEqual(fixed.issues,[])
 assert.equal(readFileSync(join(fixed.project.active,'main.mjs'),'utf8'),'import "./utility.mjs"')
 const prior=await run('rollback',{active:fixed.project.active})
 assert.equal(prior.active,first.project.active)
 assert.equal((await run('validate')).issues.length,1)
})
test('in-app revision survives reload and rejects stale acceptance',async t=>{
 const run=setup(t),old=(await run('run')).rows[0]
 const updated=await run('revise',{id:old.id,note:'Improve it',token:old.token})
 assert.equal(updated.rows[0].round,1)
 await assert.rejects(approve(run,old),/changed/)
 const v=await run('view')
 assert.equal(v.rows[0].token,updated.rows[0].token)
 assert.equal((await approve(run,v.rows[0])).rows[0].state,'accepted')
})
test('demo cannot mutate a real project',async t=>{
 const run=setup(t)
 for(const action of ['accept','revise','build','repair','apply','rollback','run'])await assert.rejects(run(action,{demo:true}),/read-only/)
})
test('reject unknown actions, bad goal and arbitrary task IDs',async t=>{
 const run=setup(t)
 await assert.rejects(run('run',{goal:' '}),/goal/)
 await run('run')
 await assert.rejects(run('shell'),/Unknown/)
 await assert.rejects(run('accept',{id:'../goal.txt',token:'123'}),/locked/)
})
