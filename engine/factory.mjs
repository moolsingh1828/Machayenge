import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'
import {runTaskGraph} from './orchestration.mjs'
import {coordinate,ask,assign,casesFor,retry} from './coordinator.mjs'
import {folderMemory,sharedMemory} from './memory.mjs'
import {source,verify,checkPipeline,deliver,rules} from './integrate.mjs'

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
  const contract=fixture.find(f=>f.id===id)
  let upstream=null
  if(task.parent){
   upstream=await shared('result-'+task.parent)
   if(!isDeepStrictEqual(upstream,completed.get(task.parent)))throw Error('Upstream record changed')
  }
  const context={goal,task,requirement:contract?.description||task.description,upstream,
   inputMeaning:upstream?'input is already the string output of '+task.parent+'. Only implement the current transformation.':'input is the original string'}
  const cases=contract?casesFor(contract):await retry(async(_,correction)=>casesFor(await generate(task.tester,'cases',
   'As a tester, supply 3 different simple examples for this ONE feature. Test one string input at a time. Express expected results as exact strings. Use short, easy to verify values. When there is an upstream task, supply already transformed inputs. Never test another feature here.',{...context,correction})))
  const spec=await write('tests-'+id,{id,cases,by:contract?'acceptance':task.tester})
  let previous=''
  const failures=[]
  return retry(async(attempt,correction)=>{
   log(task.file+' · '+task.author+' · attempt '+attempt)
   const tests=await shared('tests-'+id)
   if(!isDeepStrictEqual(tests,spec))throw Error('Tests changed')
   try{
    const response=await generate(task.author,'code',rules,{...context,cases:tests.cases,previous,correction})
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
 const passed=unit+integrated
 deliver(dir,plan,parts)
 await write('delivery',{unit,integrated,passed,files:parts.map(p=>p.task.file),title:plan.title})
 log('Integrated '+parts.length+' files. Passed '+passed+' checks. Output '+dir+'/delivery')
 return dir
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const env=process.env
 const sample=env.GITHUB_EVENT_NAME==='push'?JSON.parse(readFileSync(new URL('chain.acceptance.json',import.meta.url))):null
 const memory=env.GITHUB_ACTIONS==='true'&&!sample?sharedMemory({token:env.GH_TOKEN,run:env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT}):undefined
 factory({memory,goal:sample?.goal||env.PROJECT_GOAL||process.argv.slice(2).join(' '),fixture:sample?.tasks,checks:sample?.checks}).catch(e=>{console.error(e.message);process.exitCode=1})
}
