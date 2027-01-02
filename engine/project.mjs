import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {ask,models,schemas,retry} from './coordinator.mjs'
import {factory} from './factory.mjs'
import {build} from './run.mjs'

schemas.architecture={type:'object',additionalProperties:false,required:['kind'],properties:{kind:{type:'string',enum:['tracker','utility','unsupported']}}}
function dockerReady(){
 try{execFileSync('docker',['image','inspect','node:24-alpine'],{stdio:'ignore',timeout:15000})}
 catch{throw Error('Start Docker with Linux containers and run docker pull node:24-alpine before building a utility.')}
}
export async function project(goal,{choose=ask,tracker=build,utility=factory,checkDocker=dockerReady,log=console.log}={}){
 if(typeof goal!=='string'||!goal.trim()||goal.length>700)throw Error('Describe the project in 1 to 700 characters.')
 const kind=await retry(async(_,correction)=>{
  const result=await choose(models[0],'architecture',
   'Select one architecture. tracker means a single local table with add/edit/delete, search and a sum or count. utility means one text input with 2 to 5 transformations or simple numeric calculations. For any other requirements including authentication, cloud sync, payment, APIs, multiple tables or multi-user apps choose unsupported. Do not simplify an unsupported goal.',{goal,correction})
  if(!['tracker','utility','unsupported'].includes(result?.kind))throw Error('Choose tracker, utility or unsupported.')
  return result.kind
 })
 if(kind==='unsupported')throw Error('This engine currently supports single-table trackers and one-input utilities. No project was generated.')
 log('Selected '+kind)
 if(kind==='utility')checkDocker()
 return (kind==='tracker'?tracker:utility)({goal,log})
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 project(process.env.PROJECT_GOAL||process.argv.slice(2).join(' ')).catch(e=>{
  console.error(e.cause?.code==='ECONNREFUSED'?'Start Ollama and install qwen2.5-coder:3b and qwen2.5-coder:1.5b.':e.message)
  process.exitCode=1
 })
}
