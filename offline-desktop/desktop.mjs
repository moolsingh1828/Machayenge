import {readFileSync,readdirSync,writeFileSync,renameSync,mkdirSync,lstatSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {runProject,digest,read} from './project.mjs'
import {location,current,preview,assemble,rollback,stack} from './release.mjs'
import {decision,inspect} from './check.mjs'
import {revise} from './revise.mjs'
import {scan} from './validate.mjs'
import {apply,propose} from './repair.mjs'

const home=dirname(fileURLToPath(import.meta.url))
const save=(file,obj)=>{
 const tmp=file+'.'+randomUUID()
 writeFileSync(tmp,JSON.stringify(obj),{flag:'wx'})
 renameSync(tmp,file)
}
function list(folder){
 return readdirSync(folder,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^(demo|project)-[a-f0-9]{16}$/.test(e.name)).flatMap(e=>{
  try{
   const p=read(join(folder,e.name,'plan.json'))
   if(p&&typeof p.goal==='string'&&e.name.endsWith(digest(p.goal).slice(0,16)))return [{goal:p.goal,demo:e.name.startsWith('demo-')}]
  }catch{}
  return []
 })
}
function pairFor(dir,id){
 const accepted=read(join(dir,id+'.accepted.json'))
 const base=['author','reviewer'].map(role=>read(join(dir,id+'.'+role+'.json')))
 if(accepted)return [accepted.author,accepted.reviewer]
 if(!base.every(Boolean))return null
 const revision=read(join(dir,id+'.revision.json'))
 return revision&&revision.origin===base[0].origin?revision.pair:base
}
function view(dir,goal,demo){
 const status=read(join(dir,'status.json'))
 if(!status)return {goal,demo,rows:[],active:null}
 if(status.goal!==goal||status.demo!==demo)throw Error('Project mismatch')
 const rows=status.rows.map(row=>{
  if(!/^task-[1-5]$/.test(row.id))throw Error('Invalid task identifier')
  const pair=pairFor(dir,row.id)
  if(!pair||row.state==='blocked')return row
  const report=inspect(pair)
  const round=pair[0].round||0
  return {...row,round,state:round&&row.state!=='accepted'?'revision '+round:row.state,
   draft:pair[0].output,feedback:pair[1].output,author:pair[0].model,reviewer:pair[1].model,
   warnings:report.findings,token:digest(pair)}
 })
 return {goal,demo,rows,active:current(dir),versions:stack(dir).length}
}
export async function dispatch(req,{root=home,engine,log=()=>{}}={}){
 const folder=join(root,'projects')
 mkdirSync(folder,{recursive:true})
 if(!lstatSync(folder).isDirectory())throw Error('Invalid projects folder')
 const {action,demo=false}=req
 if(action==='list')return {projects:list(folder),initial:readFileSync(join(root,'goal.txt'),'utf8').replace(/^\uFEFF/,'').trim()}
 if(action==='models'){
  const r=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)})
  if(!r.ok)throw Error('Local model list unavailable')
  const names=(await r.json()).models.map(x=>x.name)
  return ['qwen2.5-coder:1.5b','qwen2.5-coder:3b'].map(name=>({name,installed:names.includes(name)}))
 }
 const goal=req.goal?.trim()
 if(!goal||goal.length>700)throw Error('Enter a goal of 1 to 700 characters.')
 if(demo&&action!=='view')throw Error('Demo is read-only.')
 const opts={folder,goal,engine,log}
 if(action==='run')await runProject(opts)
 const dir=demo?join(folder,'demo-'+digest(goal).slice(0,16)):location(root,goal)
 if(!lstatSync(dir).isDirectory())throw Error('Invalid project directory')
 if(action==='view'||action==='run')return view(dir,goal,demo)
 if(action==='accept'||action==='revise'){
  const row=view(dir,goal,false).rows.find(x=>x.id===req.id)
  if(!row?.token||row.state==='accepted'||row.token!==req.token)throw Error('Task changed or locked. Reload the project.')
  const d=decision(pairFor(dir,row.id),action==='accept'?'accept-draft':'request-revision',req.note)
  if(action==='accept')await runProject({...opts,approval:d})
  else{
   const result=await revise(d,{folder:join(root,'results'),engine,log})
   if(digest(pairFor(dir,row.id))!==req.token)throw Error('Task changed during revision. Reload.')
   const pair=['author','reviewer'].map(role=>read(join(dirname(result.file),role+'.json')))
   inspect(pair)
   save(join(dir,row.id+'.revision.json'),{origin:d.author.origin,pair})
  }
  return view(dir,goal,false)
 }
 if(action==='preview'){
  const p=preview(root,goal)
  return {token:p.token,files:p.files.map(({path,task,content})=>({path,task,bytes:Buffer.byteLength(content)}))}
 }
 if(action==='rollback'){
  rollback(dir,req.active)
  return view(dir,goal,false)
 }
 if(action==='build')assemble(root,goal,req.token)
 if(!['validate','build','repair','apply'].includes(action))throw Error('Unknown operation')
 const file=join(dir,'desktop-repair.json')
 if(action==='apply'){
  const p=read(file)
  if(!p||p.base!==scan(dir,goal).token)throw Error('Repair is stale. Generate a fresh proposal.')
  apply(dir,goal,p,req.token)
 }
 const snapshot=scan(dir,goal)
 let proposal
 if(action==='repair'){
  proposal=await propose(snapshot,goal,engine,log)
  if(scan(dir,goal).token!==snapshot.token)throw Error('Source changed during repair')
  save(file,proposal)
 }
 const {version,issues,files}=snapshot
 save(join(dir,'desktop-check.json'),{version,issues})
 return {project:view(dir,goal,false),version,issues,
  ...(proposal?{proposal,token:digest(proposal),originals:files.filter(f=>proposal.changes.some(c=>c.path===f.path))}:{})}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const send=obj=>process.stdout.write(JSON.stringify(obj)+'\n')
 try{
  const req=JSON.parse(readFileSync(0,'utf8'))
  send({result:await dispatch(req,{log:message=>send({message})})})
 }catch(e){send({error:e.message==='fetch failed'?'Open Ollama and check your local models.':e.message});process.exitCode=1}
}
