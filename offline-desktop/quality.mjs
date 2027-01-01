import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
import {createInterface} from 'node:readline/promises'
import {digest,read} from './project.mjs'
import {location,current} from './release.mjs'
import {propose,apply} from './repair.mjs'
import {scan} from './validate.mjs'
import {report} from './report.mjs'

function show(path){
 console.log(path)
 if(process.platform==='win32')execFile('explorer.exe',[path],()=>{})
}
export function validate(dir,goal){
 const s=scan(dir,goal)
 const out=mkdtempSync(join(dirname(current(dir)),'check-'))
 const {files,...summary}=s
 writeFileSync(join(out,'findings.json'),JSON.stringify(summary,null,2),{flag:'wx'})
 writeFileSync(join(out,'Report.html'),report(s),{flag:'wx'})
 const n=s.issues.filter(x=>x.severity==='error').length, m=s.issues.length-n
 console.log(n+' error'+(n===1?'':'s')+'. '+m+' notice'+(m===1?'':'s')+'.')
 show(join(out,'Report.html'))
 return {s,out}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  const root=dirname(fileURLToPath(import.meta.url))
  const goal=readFileSync(join(root,'goal.txt'),'utf8').replace(/^\uFEFF/,'').trim()
  const dir=location(root,goal)
  const [, ,action,file]=process.argv
  if(action==='validate'){
   if(validate(dir,goal).s.issues.some(i=>i.severity==='error'))process.exitCode=2
  }else if(action==='repair'){
   const s=scan(dir,goal)
   const proposal=await propose(s,goal,undefined,console.log)
   if(scan(dir,goal).token!==s.token)throw Error('Source changed during review. Retry.')
   const out=mkdtempSync(join(dirname(current(dir)),'repair-'))
   writeFileSync(join(out,'proposal.json'),JSON.stringify(proposal,null,2),{flag:'wx'})
   writeFileSync(join(out,'Review.html'),report(s,proposal),{flag:'wx'})
   show(join(out,'Review.html'))
   if(!proposal.ready){console.log('Blocked. The reviewer or static checks found problems.');process.exitCode=2}
   else console.log('Review the changes, then drag '+join(out,'proposal.json')+' onto Apply-repair.cmd.')
  }else if(action==='apply'){
   if(!file||basename(file)!=='proposal.json')throw Error('Choose one proposal.json from your repair folder.')
   const p=read(file),s=scan(dir,goal)
   if(!p?.ready||s.token!==p.base)throw Error('Blocked or stale proposal.')
   const out=mkdtempSync(join(dirname(current(dir)),'confirm-'))
   const token=digest(p)
   writeFileSync(join(out,'Confirm.html'),report(s,p),{flag:'wx'})
   show(join(out,'Confirm.html'))
   const rl=createInterface({input:process.stdin,output:process.stdout})
   let confirmed=false
   try{confirmed=(await rl.question('Review Confirm.html. Type APPLY to create a new version: ')).trim()==='APPLY'}finally{rl.close()}
   if(confirmed){show(apply(dir,goal,read(file),token));validate(dir,goal)}
   else console.log('Cancelled.')
  }else throw Error('Use validate, repair or apply.')
 }catch(e){console.error(e.message==='fetch failed'?'Open your existing Ollama app and retry.':e.message);process.exitCode=1}
}
