// Each run owns a new directory. No writes to existing records.
import {isDeepStrictEqual} from 'node:util'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
const branch='agents/shared'
const encode=data=>JSON.stringify(data,null,2)+'\n'
function name(key){
 if(!/^[a-z][a-z0-9-]{0,60}$/.test(key))throw Error('Invalid record name')
 return key+'.json'
}
export function folderMemory(root){
 mkdirSync(root,{recursive:true})
 return {
  async put(key,data){writeFileSync(join(root,name(key)),encode(data),{flag:'wx'})},
  async get(key){return JSON.parse(readFileSync(join(root,name(key)),'utf8'))}
 }
}
export function sharedMemory({token,run,send=fetch}){
 if(!token||!/^\d+-\d+$/.test(run))throw Error('Invalid GitHub run context')
 const path='.agents/projects/'+run+'/'
 const base='https://api.github.com/repos/moolsingh1828/Machayenge/contents/'+path
 async function request(key,body){
  const url=base+name(key)+(body?'':'?ref=agents%2Fshared')
  return send(url,{method:body?'PUT':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},
   body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)})
 }
 async function get(key){
  const r=await request(key)
  if(!r.ok)throw Error('Read '+key+' failed '+r.status)
  const file=await r.json()
  return JSON.parse(Buffer.from(file.content,'base64').toString('utf8'))
 }
 let writes=Promise.resolve()
 function put(key,data){
  const work=writes.then(async()=>{
   const payload={branch,message:'Project '+run+' / '+name(key),content:Buffer.from(encode(data)).toString('base64')}
   for(let i=0;i<3;i++){
    const r=await request(key,payload)
    if(r.status===201)return
    if(![409,422].includes(r.status))throw Error('Write '+key+' failed '+r.status)
    let existing
    try{existing=await get(key)}catch{continue}
    if(isDeepStrictEqual(existing,data))return
    throw Error('Conflicting record '+key)
   }
   throw Error('Could not publish '+key)
  })
  writes=work.catch(()=>{})
  return work
 }
 return {get,put,path}
}
