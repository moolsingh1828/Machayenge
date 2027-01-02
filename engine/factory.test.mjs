import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {factory} from './factory.mjs'
import {source} from './integrate.mjs'
import {assign} from './coordinator.mjs'
import {sharedMemory} from './memory.mjs'
const {goal,tasks}=JSON.parse(readFileSync(new URL('text.acceptance.json',import.meta.url)))
const plan={title:'Text utility',tasks:tasks.map(({id,description})=>({id,description,label:id}))}
const expressions={upper:'input.toUpperCase()',length:'input.length',reverse:"input.split('').reverse().join('')"}
function temp(t){
 const dir=mkdtempSync(join(tmpdir(),'agents-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
async function generate(model,kind,prompt,{task,correction}){
 if(kind==='plan')return plan
 if(kind==='cases')return {cases:tasks.find(t=>t.id===task.id).cases}
 if(!correction&&task.id==='upper')return {expression:'input'}
 return {expression:expressions[task.id]}
}
// The local double only evaluates known fixtures. Real expressions run in Docker in CI.
async function execute(code,samples){
 return samples.map(({id,input})=>{
  if(!code.includes(source({id},expressions[id])))return 'wrong'
  return {length:String(input.length),upper:input.toUpperCase(),reverse:input.split('').reverse().join('')}[id]
 })
}
test('dynamic plan produces independent files, repairs failures and passes integration',async t=>{
 const dir=await factory({root:temp(t),goal,generate,execute})
 const output=readdirSync(join(dir,'delivery'))
 assert.equal(output.length,6)
 assert.ok(output.includes('feature-upper.js'))
 const report=JSON.parse(readFileSync(join(dir,'report.json')))
 assert.equal(report.tasks[1].result.attempt,2)
 assert.equal(report.summary.succeeded,3)
})
test('integration mismatch blocks delivery',async t=>{
 const root=temp(t)
 await assert.rejects(factory({root,goal,generate,execute:(c,s)=>s.length>3?[]:execute(c,s)}),/Missing results/)
 assert(!readdirSync(join(root,readdirSync(root)[0])).includes('delivery'))
})
test('reject duplicate filenames and untrusted expressions',()=>{
 assert.throws(()=>assign({...plan,tasks:[plan.tasks[0],plan.tasks[0]]}))
 for(const expr of ['input; fetch()','input.constructor','input["key"]','input => input','input /* x */'])assert.throws(()=>source({id:'x'},expr))
})
test('shared memory uses only the run directory with create-only requests',async()=>{
 const data=new Map()
 const mem=sharedMemory({token:'fake',run:'123-1',send:async(url,opts)=>{
  assert(url.includes('/.agents/projects/123-1/'))
  const path=url.split('?')[0]
  if(opts.method==='PUT'){
   const x=JSON.parse(opts.body)
   assert.equal(x.branch,'agents/shared');assert(!('sha' in x))
   if(data.has(path))return {status:422}
   data.set(path,x.content);return {status:201}
  }
  return {ok:true,json:async()=>({content:data.get(path)})}
 }})
 await mem.put('plan',plan)
 assert.deepEqual(await mem.get('plan'),plan)
 await assert.rejects(mem.put('plan',{}),/Conflicting/)
 await assert.rejects(mem.get('../escape'))
})
