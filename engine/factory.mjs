import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {reference} from './reference.mjs'
import {runTaskGraph} from './orchestration.mjs'
import {coordinate,ask,assign,casesFor,retry} from './coordinator.mjs'
import {folderMemory,sharedMemory} from './memory.mjs'
import {source,verify,checkPipeline,verifyRoutes,deliver,rules} from './integrate.mjs'

export async function factory({root='builds',goal,fixture=[],checks=[],generate=ask,memory,execute,log=console.log}){
 mkdirSync(root,{recursive:true})
 const dir=mkdtempSync(join(root,'project-'))
 const store=memory||folderMemory(join(dir,'memory'))
 const required=fixture.map(({id,description})=>({id,description}))
 const plan=await coordinate(goal,generate,required)
 const write=async(key,obj)=>{
  await store.put(key,obj)
  const record=await store.get(key)
  if(!isDeepStrictEqual(record,obj))throw Error('Shared record mismatch '+key)
  return record
 }
 await write('plan',{goal,plan})
 const shared=async key=>{
  const data=await store.get(key)
  if(key==='plan'&&!isDeepStrictEqual(data,{goal,plan}))throw Error('Plan changed')
  return data
 }
 log('Planned '+plan.tasks.length+' files in '+(store.path||dir))
 const graph=plan.tasks.map(({id,parent})=>({id,dependencies:parent?[parent]:[]}))
 const completed=new Map()
 const report=await runTaskGraph({tasks:graph,concurrency:2,execute:async({id})=>{
  const task=(await shared('plan')).plan.tasks.find(t=>t.id===id)
  log('Task '+id+' from '+(task.parent||'input'))
  const contract=fixture.find(f=>f.id===id)
  let upstream=null
  if(task.parent){
   upstream=await shared('result-'+task.parent)
   if(!isDeepStrictEqual(upstream,completed.get(task.parent)))throw Error('Upstream record changed')
  }
  const context={requirement:contract?.description||task.description,task:{id:task.id,label:task.label},
   inputMeaning:upstream?'input is already the result of a previous step. Do not repeat it.':'input is the original string'}
  const known=contract?null:reference(task)
  if(known)context.requirement=known.description
  const cases=contract?casesFor(contract):known?.cases||await retry(async(_,correction)=>casesFor(await generate(task.tester,'cases',
   'Supply 3 input and expected string pairs for the named operation only. Never add operations. Use short values.',{...context,correction})))
  const spec=await write('tests-'+id,{id,cases,by:contract?'acceptance':known?'reference':task.tester})
  let previous=''
  const failures=[]
  return retry(async(attempt,correction)=>{
   log(task.file+' · '+task.author+' · attempt '+attempt)
   const tests=await shared('tests-'+id)
   if(!isDeepStrictEqual(tests,spec))throw Error('Tests changed')
   try{
    const response=await generate(task.author,'code',rules+' Implement the single named operation with the shortest expression. Preserve case and whitespace unless explicitly asked to change them.',{...context,cases:tests.cases,previous,correction})
    previous=String(response?.expression||'').slice(0,300)
    const code=source(task,previous)
    await verify([{task,code,cases}],execute)
    const record=await write('result-'+id,{id,expression:previous,attempt,author:task.author,parent:task.parent,failures})
    completed.set(id,record)
    return {file:task.file,attempt,tests:cases.length,cases,expression:previous}
   }catch(e){
    failures.push({attempt,reason:e.message.slice(0,350)})
    writeFileSync(join(dir,id+'-'+attempt+'.json'),JSON.stringify({correction:e.message,previous}))
    throw e
   }
  })
 }})
 writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2))
 await write('report',report)
 if(report.summary.succeeded!==plan.tasks.length)throw Error('Release blocked '+JSON.stringify(report.tasks.filter(t=>t.status==='failed')))
 const parts=[]
 for(const task of assign((await shared('plan')).plan).tasks){
  const result=await shared('result-'+task.id)
  const tests=await shared('tests-'+task.id)
  const original=report.tasks.find(t=>t.id===task.id).result
  if(!isDeepStrictEqual(tests.cases,original.cases)||result.expression!==original.expression||result.id!==task.id||tests.id!==task.id)throw Error('Output changed')
  parts.push({task,code:source(task,result.expression),cases:casesFor(tests)})
 }
 const unit=await verify(parts,execute)
 const integrated=await checkPipeline(parts,checks,execute)
 const routes=await verifyRoutes(parts,execute)
 const passed=unit+integrated+routes
 deliver(dir,plan,parts)
 await write('delivery',{unit,integrated,routes,passed,files:parts.map(p=>p.task.file),title:plan.title})
 log('Integrated '+parts.length+' files. Passed '+passed+' checks. Output '+dir+'/delivery')
 return dir
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const env=process.env
 const sample=env.GITHUB_EVENT_NAME==='push'?JSON.parse(readFileSync(new URL('chain.acceptance.json',import.meta.url))):null
 const memory=env.GITHUB_ACTIONS==='true'&&!sample?sharedMemory({token:env.GH_TOKEN,run:env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT}):undefined
 factory({memory,goal:sample?.goal||env.PROJECT_GOAL||process.argv.slice(2).join(' '),fixture:sample?.tasks,checks:sample?.checks}).catch(e=>{console.error(e.message);process.exitCode=1})
}
