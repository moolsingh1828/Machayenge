import {validate} from './quality.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline/promises'
import {execFile} from 'node:child_process'
import {location,current,preview,assemble,rollback} from './release.mjs'
const root=fileURLToPath(new URL('.',import.meta.url))
const goal=()=>readFileSync(join(root,'goal.txt'),'utf8').replace(/^\uFEFF/,'').trim()
async function confirm(word){
 const rl=createInterface({input:process.stdin,output:process.stdout})
 try{return (await rl.question('Type '+word+' to confirm, or Enter to cancel: ')).trim()===word}
 finally{rl.close()}
}
function show(path){
 console.log(path?'Active project: '+path:'No active version. All saved versions remain on disk.')
 if(path&&process.platform==='win32')execFile('explorer.exe',[path],()=>{})
}
try{
 const g=goal(),dir=location(root,g),action=process.argv[2]
 if(action==='open')show(current(dir))
 else if(action==='rollback'){
  const old=current(dir)
  if(!old)throw Error('No active version')
  console.log('Deactivate '+old+'. Its files and edits will be kept.')
  if(await confirm('UNDO'))show(rollback(dir,old))
 }else if(action==='assemble'){
  const p=preview(root,g)
  console.log('New version from approved files only. No manual edits will be copied from older folders.')
  for(const f of p.files)console.log(f.task+'  '+f.path+'  '+Buffer.byteLength(f.content)+' bytes')
  if(await confirm('BUILD')){show(assemble(root,goal(),p.token));if(validate(dir,g).s.issues.some(x=>x.severity==='error'))process.exitCode=2}
 }else throw Error('Choose assemble, rollback or open')
}catch(e){console.error(e.code==='EEXIST'?'Another operation may be running. Wait and retry.':e.message);process.exitCode=1}
