import {fileURLToPath} from 'node:url'
import {readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {runProject} from './project.mjs'
const root=fileURLToPath(new URL('.',import.meta.url))
const sample={
 async ready(){},
 async generate(model,system,data){
  if(system.startsWith('Split'))return JSON.stringify({tasks:[
   {instruction:'Count exact lowercase task statuses.',needs:[]},
   {instruction:'Use the counts to report outstanding work.',needs:[1]},
   {instruction:'Write example checks for both functions.',needs:[1,2]}]})
  if(data.draft)return JSON.stringify({verdict:'ready',feedback:'Scripted example. Check empty arrays and uppercase input manually before using this draft.'})
  return [
   "function counts(xs) { return Object.fromEntries(['pending','active','blocked','done'].map(k=>[k,xs.filter(x=>x===k).length])) }",
   "function remaining(xs) { const c=counts(xs); return c.pending+c.active+c.blocked }",
   "remaining([]) should return 0. remaining(['done','pending','blocked']) should return 2. counts(['BLOCKED']).blocked should be 0."
  ][data.inputs.length]
 }
}
try{
 const [arg,path]=process.argv.slice(2)
 if(arg && !['--demo','--accept'].includes(arg))throw Error('Use --demo, --accept decision.json, or no arguments.')
 const demo=arg==='--demo'
 let approval
 if(arg==='--accept'){
  if(!path||statSync(path).size>256000)throw Error('Choose one acceptance JSON.')
  approval=JSON.parse(readFileSync(path,'utf8'))
  if(!approval)throw Error('Invalid decision')
 }
 const goal=readFileSync(join(root,demo?'example/goal.txt':'goal.txt'),'utf8').replace(/^\uFEFF/,'').trim()
 const result=await runProject({goal,folder:join(root,'projects'),engine:demo?sample:undefined,demo,approval,log:console.log})
 for(const row of result.rows)console.log(row.id,row.state)
 if(result.rows.some(t=>t.state==='error'))process.exitCode=1
 if(process.platform==='win32')execFile('explorer.exe',[join(result.dir,'Board.html')],()=>{})
}catch(e){
 console.error(e.message==='fetch failed'?'Open Ollama on this PC and try again. No server was started.':e.message)
 process.exitCode=1
}
