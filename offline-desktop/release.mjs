import {lstatSync,mkdirSync,readFileSync,writeFileSync,unlinkSync,renameSync,mkdtempSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {plan,digest,read} from './project.mjs'
import {decision} from './check.mjs'
import {unique,unpack} from './files.mjs'

function directory(path){
 if(!lstatSync(path,{throwIfNoEntry:false})?.isDirectory())throw Error('Missing or linked directory: '+path)
 return path
}
export function location(root,goal){
 if(typeof goal!=='string'||!goal.trim()||goal.length>700)throw Error('Invalid goal')
 return directory(join(directory(join(root,'projects')),'project-'+digest(goal).slice(0,16)))
}
export function stack(dir){
 const s=read(join(dir,'active.json'))
 if(s===undefined)return []
 if(!Array.isArray(s)||s.some(x=>typeof x!=='string'||!/^version-[a-zA-Z0-9]{6}$/.test(x))||new Set(s).size!==s.length)throw Error('Invalid version history')
 return s
}
function source(dir,name){
 return directory(join(directory(join(directory(join(dir,'versions')),name)),'source'))
}
export function current(dir){
 const name=stack(dir).at(-1)
 return name?source(dir,name):null
}
export function preview(root,goal){
 const dir=location(root,goal),key='project-'+digest(goal).slice(0,16)
 const stored=read(join(dir,'plan.json'))
 if(!stored||stored.goal!==goal||digest(stored.raw)!==stored.revision)throw Error('Incorrect or changed plan')
 const tasks=plan(stored.raw),drafts=[],files=[],approvals=[]
 for(const [i,{id,instruction,needs,author,reviewer}] of tasks.entries()){
  const d=read(join(dir,id+'.accepted.json'))
  if(!d||d.choice!=='accept-draft')throw Error('Missing acceptance for '+id)
  const a=d.author,r=d.reviewer
  const inputs=needs.map(n=>({task:n,work:tasks[n-1].instruction,proposal:drafts[n-1]}))
  const origin=key+'-'+digest({goal,instruction,inputs}).slice(0,24)
  if(!same(d,decision([a,r],d.choice,d.note))||a.task.id!==id||a.task.prompt!==goal+'\nTask: '+instruction||
     a.demo!==false||r.demo!==false||a.origin!==origin||r.origin!==origin||a.runId!==r.runId||
     a.round!==r.round||!(a.round===undefined||[1,2,3].includes(a.round)))throw Error('Stale or invalid acceptance for '+id)
  if(!a.round&&(!same(a,read(join(dir,id+'.author.json')))||!same(r,read(join(dir,id+'.reviewer.json')))||
    a.model!==author||r.model!==reviewer||a.runId!==origin||a.checksum!==digest(a.output)||r.checksum!==digest([r.output,r.verdict])))
    throw Error('Original files differ for '+id)
  drafts[i]=a.output
  approvals.push(digest(d))
  let entries
  try{entries=unpack(a.output)}catch(e){
    throw Error(id+' needs a structured file revision before assembly. '+(e instanceof SyntaxError?'Free text cannot be assembled.':e.message))
  }
  files.push(...entries.map(({path,content})=>({task:id,path,content})))
 }
 unique(files)
 const history=stack(dir)
 if(history.length)current(dir)
 return {files,dir,history,token:digest({goal,stored,approvals,history,files})}
}
export function locked(dir,fn){
 const lock=join(dir,'.running')
 writeFileSync(lock,String(process.pid),{flag:'wx'})
 try{return fn()}finally{unlinkSync(lock)}
}
function activate(dir,history){
 const temp=join(dir,'.active-'+randomUUID())
 writeFileSync(temp,JSON.stringify(history,null,2),{flag:'wx'})
 renameSync(temp,join(dir,'active.json'))
}
export function assemble(root,goal,token){
 const dir=location(root,goal)
 return locked(dir,()=>{
  const p=preview(root,goal)
  if(!token||token!==p.token)throw Error('Preview changed. Review the files again.')
  return publish(dir,goal,p,()=>preview(root,goal).token===token)
 })
}
export function publish(dir,goal,p,unchanged){
  unique(p.files)
  const token=p.token
  const base=join(dir,'versions')
  if(!lstatSync(base,{throwIfNoEntry:false}))mkdirSync(base)
  directory(base)
  const version=mkdtempSync(join(base,'version-')),name=version.slice(base.length+1)
  const dest=join(version,'source')
  mkdirSync(dest)
  for(const {path,content} of p.files){
   const file=join(dest,path)
   mkdirSync(dirname(file),{recursive:true})
   writeFileSync(file,content,{flag:'wx'})
   if(readFileSync(file,'utf8')!==content)throw Error('Write verification failed')
  }
  const entries=p.files.map(({path,task,content})=>({path,task,bytes:Buffer.byteLength(content),fingerprint:digest(content)}))
  writeFileSync(join(version,'manifest.json'),JSON.stringify({goal,version:name,entries,token},null,2),{flag:'wx'})
  if(!unchanged())throw Error('Source changed. Version remains inactive.')
  activate(dir,[...p.history,name])
  return dest
}
export function rollback(dir,expected){
 return locked(directory(dir),()=>{
  const history=stack(dir)
  if(!expected||current(dir)!==expected)throw Error('Current version changed or missing')
  history.pop()
  const prior=history.length?source(dir,history.at(-1)):null
  activate(dir,history)
  return prior
 })
}
