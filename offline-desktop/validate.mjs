import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join,dirname,basename,posix} from 'node:path'
import {lstatSync,readFileSync,readdirSync} from 'node:fs'
import {digest,read} from './project.mjs'
import {current} from './release.mjs'
import {unique} from './files.mjs'

export function lint(files){
 unique(files)
 const names=new Set(files.map(f=>f.path))
 const issues=[]
 function add(f,code,message,severity='error'){issues.push({path:f.path,task:f.task,code,message,severity})}
 const js=[]
 for(const f of files){
  if(!f.content.trim())add(f,'empty','File has no content')
  if(/\.json$/i.test(f.path)){
   try{JSON.parse(f.content)}catch(e){add(f,'json',e.message.slice(0,180))}
  }else if(/\.m?js$/i.test(f.path))js.push(f)
  else add(f,'unchecked','Only file integrity checked for this format','notice')
 }
 if(js.length){
  const p=spawnSync(process.execPath,['--experimental-vm-modules',fileURLToPath(new URL('inspect-js.mjs',import.meta.url))],
    {input:JSON.stringify(js),encoding:'utf8',shell:false,timeout:15000,env:{...process.env,NODE_OPTIONS:'',NODE_COMPILE_CACHE:''}})
  if(p.status!==0)throw Error('Parser unavailable. Use Node 22 or 24 and keep inspect-js.mjs beside validate.mjs.')
  JSON.parse(p.stdout).forEach(({imports,error},i)=>{
   const f=js[i]
   if(error){add(f,'syntax',error);return}
   for(const ref of imports){
    if(!/^\.\.?\//.test(ref)){
     if(!ref.startsWith('node:'))add(f,'external','External reference not verified: '+ref,'notice')
     continue
    }
    const to=posix.join(posix.dirname(f.path),ref)
    if(to==='..'||to.startsWith('../'))add(f,'outside','Import leaves the project: '+ref)
    else if(!names.has(to))add(f,'missing-import','No exact file for '+ref)
   }
  })
 }
 return issues
}
export function scan(dir,goal){
 const src=current(dir)
 if(!src)throw Error('No active build. Run Assemble.cmd first.')
 const version=basename(dirname(src))
 const manifest=read(join(dirname(src),'manifest.json'))
 if(!manifest||manifest.goal!==goal||manifest.version!==version||!Array.isArray(manifest.entries)||manifest.entries.length<1||manifest.entries.length>20)
   throw Error('Invalid build manifest.')
 unique(manifest.entries)
 const tracked=new Map(manifest.entries.map(e=>[e.path,e]))
 const folders=new Set()
 for(const {path} of manifest.entries){
  for(let name=posix.dirname(path);name!=='.';name=posix.dirname(name))folders.add(name)
 }
 const issues=[],files=[]
 function flag(path,message){issues.push({path,task:tracked.get(path)?.task??'local',code:'integrity',severity:'error',message})}
 function visit(rel){
  const entries=readdirSync(join(src,rel))
  if(entries.length>150)throw Error('Unexpected folder size. Check the active source tree.')
  for(const name of entries){
   const path=rel?rel+'/'+name:name
   const file=join(src,path),stat=lstatSync(file)
   if(stat.isDirectory()&&folders.has(path)){visit(path);continue}
   const e=tracked.get(path)
   if(!e){flag(path,'Untracked entry. Contents were not read.');continue}
   if(!stat.isFile()||stat.nlink!==1||stat.size>20000||stat.size!==e.bytes){flag(path,'Modified, unsafe or linked file');continue}
   const content=readFileSync(file,'utf8')
   if(digest(content)!==e.fingerprint||!/^task-[1-5]$/.test(e.task)){flag(path,'Content or task differs from the manifest');continue}
   files.push({path,content,task:e.task})
  }
 }
 visit('')
 for(const path of tracked.keys())if(!files.some(f=>f.path===path)&&!issues.some(x=>x.path===path))flag(path,'Tracked file is missing')
 files.sort((a,b)=>a.path<b.path?-1:1)
 if(!issues.length)issues.push(...lint(files))
 return {version,files,issues,token:digest({manifest,files,issues})}
}
