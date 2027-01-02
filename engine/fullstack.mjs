import {writeFileSync,copyFileSync,mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {build} from './run.mjs'
import {sharedMemory} from './memory.mjs'

export async function checkServer(stage,spec){
 const dir=mkdtempSync(join(tmpdir(),'machayenge-test-'))
 let api
 try{
  for(const file of ['schema.json','index.html','server.mjs','app.mjs'])copyFileSync(join(stage,file),join(dir,file))
  const {start}=await import(pathToFileURL(join(dir,'server.mjs')).href)
  api=await start(dir)
  const request=async(path='',method='GET',data,status=200,headers={})=>{
   const res=await fetch(api.origin+'/api/records'+path,{method,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})
   assert.equal(res.status,status)
   return res.json()
  }
  const html=await (await fetch(api.origin)).text()
  assert(html.includes("connect-src 'self'")&&html.includes('/api/records')&&html.includes(',true)</script>'))
  const make=n=>Object.fromEntries(spec.fields.map(f=>[f.key,({text:"O'Neil "+n,date:'2026-04-0'+n,number:n+'.35',choice:f.choices[n-1]})[f.type]]))
  assert.deepEqual(await request(),[])
  await request('','POST',{values:{}},400)
  await request('','POST',{values:make(1)},403,{Origin:'https://example.org'})
  const [first]=await request('','POST',{values:make(1)},201)
  assert.deepEqual(first.values,make(1))
  await api.stop();api=undefined
  api=await start(dir)
  assert.deepEqual(await request(),[first])
  const path='/'+first.id
  const [changed]=await request(path,'PUT',{revision:first.revision,values:make(2)})
  assert.deepEqual(changed.values,make(2))
  await request(path,'PUT',{revision:first.revision,values:make(1)},409)
  await request(path,'DELETE',{revision:first.revision},409)
  assert.deepEqual(await request(),[changed])
  assert.deepEqual(await request(path,'DELETE',{revision:changed.revision}),[])
  await request(path,'DELETE',{revision:changed.revision},404)
  assert.equal((await fetch(api.origin+'/records.sqlite')).status,404)
  return ['served form','empty database','invalid record','foreign origin','create','restart and read','update','stale edit','stale deletion','delete','missing record','database inaccessible over HTTP']
 }finally{
  if(api)await api.stop()
  rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}

export function fullstack({accept,...options}){
 return build({...options,assemble:async(stage,spec)=>{
  if(accept)accept(spec)
  for(const file of ['app.mjs','server.mjs'])copyFileSync(new URL(file,import.meta.url),join(stage,file))
  writeFileSync(join(stage,'schema.json'),JSON.stringify(spec,null,2))
  writeFileSync(join(stage,'Start.cmd'),'@echo off\r\ncd /d "%~dp0"\r\nnode server.mjs\r\npause\r\n')
  writeFileSync(join(stage,'README.md'),'# Local database app\n\nExtract all files. Use Node.js 24. On Windows double-click Start.cmd. Otherwise run `node server.mjs`. Open the address printed in the terminal. Press Ctrl+C to stop.\n\nKeep records.sqlite with your app. Back it up while the server is stopped. This single-user app has no login and should stay on this computer.\n')
  const checks=await checkServer(stage,spec)
  console.log('Passed '+checks.length+' API and storage checks.')
  return checks
 }})
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const env=process.env
 const benchmark=env.GITHUB_EVENT_NAME==='push'
 const goal=benchmark?JSON.parse(readFileSync(new URL('database.acceptance.json',import.meta.url))).goal:env.PROJECT_GOAL||process.argv.slice(2).join(' ')
 const store=env.GITHUB_ACTIONS==='true'&&!benchmark?sharedMemory({token:env.GH_TOKEN,run:env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT}):undefined
 const accept=benchmark?spec=>{
  const types=spec.fields.map(f=>f.type).sort()
  assert.deepEqual(types,['choice','date','number'])
  assert.deepEqual(spec.fields.find(f=>f.type==='choice').choices.map(s=>s.toLowerCase()).sort(),['food','travel'])
  assert.equal(spec.metric.operation,'sum')
 }:undefined
 fullstack({goal,accept,store,parallel:2}).catch(error=>{console.error(error.message);process.exitCode=1})
}
