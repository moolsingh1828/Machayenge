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
const plan={title:'Text utility',tasks:tasks.map(({id,description})=>({id,description,label:'Custom '+id}))}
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

import {evaluate,checkPipeline} from './integrate.mjs'
test('a dependent reads the verified result, routes it and never starts if its parent failed',async t=>{
 const dependent={...plan,tasks:[plan.tasks[0],{...plan.tasks[1],from:1}]}
 const observed=[]
 const ask=async(model,kind,prompt,ctx)=>{
  if(kind==='plan')return dependent
  if(ctx.task.id==='upper')observed.push(ctx.inputMeaning);assert.equal(ctx.goal,undefined);assert.equal(ctx.upstream,undefined)
  return generate(model,kind,prompt,ctx)
 }
 const root=temp(t)
 const chainExecute=(code,samples,parents)=>parents?samples.map(({id,input})=>evaluate({length:x=>x.length,upper:x=>x.toUpperCase()},parents,id,input)):execute(code,samples)
 await factory({root,goal,generate:ask,execute:chainExecute,checks:[{input:'abc',outputs:['3','3']}]})
 assert.deepEqual([...new Set(observed)],['input is already the result of a previous step. Do not repeat it.'])
 observed.length=0
 await assert.rejects(factory({root,goal,generate:ask,execute:async()=>[]}),/Release blocked/)
 assert.equal(observed.length,0)
})
test('invalid dependencies and mismatched integrated results cannot pass',async()=>{
 assert.throws(()=>assign({...plan,tasks:[{...plan.tasks[0],from:1},plan.tasks[1]]}))
 assert.throws(()=>evaluate({},{a:'b',b:'a'},'a','text'))
 const parts=[{task:{id:'a',parent:null},code:''}]
 await assert.rejects(checkPipeline(parts,[{input:'a',outputs:['A']}],async()=>['a']),/Pipeline mismatch/)
})
import {verifyRoutes} from './integrate.mjs'
test('route checks detect a missing parent transformation even without supplied answers',async()=>{
 const parts=[{task:{id:'trim'},cases:[{input:' abc ',expected:'abc'}]},{task:{id:'length',parent:'trim'}}]
 const fake=async(code,samples,parents)=>samples.map(s=>String(s.input.length))
 await assert.rejects(verifyRoutes(parts,fake),/Linked feature/)
})
import {reference} from './reference.mjs'
test('trimming must not silently include a second case conversion',()=>{
 const known=reference({label:'Trim spaces'})
 assert.equal(known.cases[0].expected,'Mix Ed')
 assert.equal(reference({label:'Trim and lowercase'}),null)
})

import {deliver} from './integrate.mjs'
import {runInNewContext} from 'node:vm'
test('packaged page loads its scripts in order and displays linked results',t=>{
 // Only these hand-written test expressions are evaluated in this test.
 const dir=temp(t)
 const spec=assign({title:'Names',tasks:[
  {id:'trim',label:'Trim',description:'Remove surrounding spaces'},
  {id:'upper',label:'Uppercase',description:'Capitalize',from:1},
  {id:'size',label:'Length',description:'Length',from:1}
 ]})
 const fixed=['input.trim()','input.toUpperCase()','input.length']
 deliver(dir,spec,spec.tasks.map((task,i)=>({task,code:source(task,fixed[i])})))
 const file=name=>readFileSync(join(dir,'delivery',name),'utf8')
 const html=file('index.html')
 const elements=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],{value:''}]))
 const doc={getElementById:id=>elements[id]}
 const scripts=[...html.matchAll(/<script src="([a-z0-9.-]+)"><\/script>/g)].map(m=>m[1])
 assert.deepEqual(scripts,['start.js','feature-trim.js','feature-upper.js','feature-size.js','app.js'])
 runInNewContext(scripts.map(file).join('\n;\n'),{document:doc},{timeout:1000})
 elements.input.value='  Jo Lee   '
 elements.input.oninput()
 assert.equal(elements['out-trim'].textContent,'Jo Lee')
 assert.equal(elements['out-upper'].textContent,'JO LEE')
 assert.equal(elements['out-size'].textContent,'6')
 elements.input.value='  '
 elements.input.oninput()
 assert.equal(elements['out-size'].textContent,'0')
})
