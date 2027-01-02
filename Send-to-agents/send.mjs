import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,statSync,readdirSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
import {join,resolve,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline/promises'

const remote='https://github.com/moolsingh1828/Machayenge.git'
const branch='agents/shared', file='.agents/r7/queue.json'
const safe=t=>t && typeof t.id==='string' && /^[a-z][a-z0-9-]{0,39}$/.test(t.id)
 && typeof t.prompt==='string' && t.prompt.trim() && t.prompt.length<=1200 && Object.keys(t).length===2

export function readTask(path){
 if(!path.endsWith('.json')||!statSync(path).isFile()||statSync(path).size>16000)throw Error('Choose a Machayenge task JSON file.')
 const task=JSON.parse(readFileSync(path,'utf8'))
 if(!safe(task)||!/^task-[0-9]{13}$/.test(task.id))throw Error('Invalid task. Download it again from the board.')
 return task
}

export function append(queue,task){
 if(!safe(task)||!Array.isArray(queue)||queue.length>5||!queue.every(safe)||new Set(queue.map(t=>t.id)).size!==queue.length)
  throw Error('Invalid task or queue. No changes made.')
 const prior=queue.find(t=>t.id===task.id)
 if(prior){
  if(prior.prompt===task.prompt)return null
  throw Error('Task ID conflict. Download a fresh task.')
 }
 if(queue.length===5)throw Error('The queue is full. Free a slot on GitHub first.')
 return [...queue,{id:task.id,prompt:task.prompt}]
}

// A fresh object database and index avoid touching the user's checkout.
export function submit(task,url=remote){
 const cwd=mkdtempSync(join(tmpdir(),'machayenge-'))
 const env={...process.env}
 for(const k of Object.keys(env))if(/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE)$/i.test(k))delete env[k]
 const git=(args,input)=>execFileSync('git',['-c','core.hooksPath='+join(cwd,'no-hooks'),...args],{
  cwd,env,input,encoding:'utf8',stdio:['pipe','pipe','inherit'],timeout:120000
 }).trim()
 try{
  git(['init','-q'])
  git(['fetch','-q','--depth=1','--no-tags',url,'refs/heads/'+branch])
  const parent=git(['rev-parse','FETCH_HEAD'])
  const queue=JSON.parse(git(['show',parent+':'+file]))
  const next=append(queue,task)
  if(!next)return 'Already queued. No duplicate created.'
  git(['read-tree',parent])
  const blob=git(['hash-object','-w','--stdin'],JSON.stringify(next,null,2)+'\n')
  git(['update-index','--add','--cacheinfo','100644,'+blob+','+file])
  const tree=git(['write-tree'])
  const commit=git(['-c','user.name=Machayenge Desktop','-c','user.email=machayenge@users.noreply.github.com','commit-tree',tree,'-p',parent,'-m','Queue '+task.id])
  try{git(['push','--quiet',url,commit+':refs/heads/'+branch])}
  catch{throw Error('Push not confirmed. Check Git sign-in and the board, then retry the same file. A concurrent change will never be force-pushed.')}
  return 'Queued '+task.id+' at '+commit.slice(0,10)+'. Refresh the board to follow the agents.'
 }finally{rmSync(cwd,{recursive:true,force:true,maxRetries:3})}
}

function newest(){
 const dir=join(homedir(),'Downloads')
 const files=readdirSync(dir).filter(name=>/^machayenge-task-\d{13}( \(\d+\))?\.json$/.test(name))
 if(!files.length)throw Error('Drag the downloaded task onto Send.cmd.')
 return files.map(name=>join(dir,name)).sort((a,b)=>statSync(b).mtimeMs-statSync(a).mtimeMs)[0]
}
async function main(){
 const path=process.argv[2]||newest()
 const task=readTask(path)
 console.log('File',JSON.stringify(basename(path)))
 console.log('PUBLIC GitHub task for moolsingh1828/Machayenge on agents/shared')
 console.log(JSON.stringify(task,null,2).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,''))
 console.log('This publishes the description and starts the agent workflow. Do not share private information.')
 const rl=createInterface({input:process.stdin,output:process.stdout})
 let answer
 try{answer=await rl.question('Type SEND to publish, or press Enter to cancel > ')}finally{rl.close()}
 if(answer.trim()!=='SEND')return console.log('Cancelled.')
 console.log(submit(task))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
 main().catch(err=>{console.error(err.code==='ENOENT'?'Check that Git is installed and the downloaded task exists.':err.message);process.exitCode=1})
