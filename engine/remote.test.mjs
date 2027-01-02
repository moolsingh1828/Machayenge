import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {team,runTeam,secondAgent} from './remote.mjs'
import {folderMemory} from './memory.mjs'
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'two-hosts-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const store=folderMemory(join(root,'exchange'))
 const goal='Track expenses and sum the amounts'
 const first=async job=>{
  assert.equal(job.model,'qwen2.5-coder:3b')
  return job.id==='plan'?{title:'Costs',dataTask:'Choose fields',metricTask:'Sum',copyTask:'New cost'}:
   {fields:[{type:'number',key:'amount',label:'Amount',choices:[]},{type:'text',key:'item',label:'Item',choices:[]}]}
 }
 return {root,store,first,goal}
}
test('separate hosts contribute distinct work and correct an invalid metric',async t=>{
 const a=setup(t)
 await runTeam({...a,phase:'design'})
 const calls=[]
 const dir=await runTeam({...a,phase:'finish',first:()=>assert.fail(),second:async job=>{
  calls.push(job.id)
  assert.equal(job.model,team[0])
  if(job.id==='copy')return {intro:'Record costs',add:'Add cost',empty:'No costs'}
  return {field:job.input.correction?job.input.data.fields[0].key:'item',label:'Total',operation:'sum'}
 }})
 assert.deepEqual(calls,['copy','metric','metric'])
 assert(existsSync(join(dir,'delivery','Start.cmd')))
 assert.equal((await a.store.get('validation')).tests.length,20)
})
test('mismatched public goal is rejected before contacting the second service',async t=>{
 const a=setup(t)
 await runTeam({...a,phase:'design'})
 let calls=0
 await assert.rejects(runTeam({...a,phase:'finish',goal:'Different goal',second:()=>calls++}))
 assert.equal(calls,0)
})
test('reject a truncated response and never silently switch to the first provider',async()=>{
 const job={id:'copy',model:team[0],schema:{},input:{},system:''}
 await assert.rejects(secondAgent(job,async(url,req)=>{
  assert.equal(req.redirect,'error')
  assert.equal(url,'http://127.0.0.1:8080/v1/chat/completions')
  return {ok:true,json:async()=>({choices:[{finish_reason:'length'}]})}
 }),/Incomplete/)
})
test('schema replacement between hosts blocks delivery even if the schema still looks valid',async t=>{
 const a=setup(t)
 await runTeam({...a,phase:'design'})
 const read=a.store.get
 a.store.get=async key=>{
  const data=await read(key)
  if(key==='data')data.fields[0].label='Different amount'
  return data
 }
 let called=false
 await assert.rejects(runTeam({...a,phase:'finish',second:async()=>{called=true}}),/Changed design record/)
 assert.equal(called,false)
})
