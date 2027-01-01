import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,existsSync,rmSync,readdirSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {revise,validate,ollama} from './revise.mjs'
import {decision} from './check.mjs'
const read=f=>JSON.parse(readFileSync(f))
const d=read(new URL('example/revision.json',import.meta.url))
function dir(t){const f=mkdtempSync(join(tmpdir(),'r9-'));t.after(()=>rmSync(f,{recursive:true,force:true}));return f}
const engine={ready:async()=>{},generate:async(m,s,x)=>x.draft?'Looks plausible':'new proposal'}
test('two sequential models, localhost only, source preserved',async t=>{
 const folder=dir(t),calls=[]
 const local=ollama(async(url,o)=>{
  assert.equal(o.redirect,'error')
  assert.ok(url.startsWith('http://127.0.0.1:11434/api/'))
  if(url.endsWith('tags'))return {ok:true,json:()=>({models:['1.5b','3b'].map(x=>({name:'qwen2.5-coder:'+x}))})}
  const body=JSON.parse(o.body);calls.push(body.model)
  if(calls.length===2)assert.equal(JSON.parse(body.messages[1].content).draft,'draft')
  return {ok:true,json:()=>({done:true,message:{content:calls.length===1?'draft':'review'}})}
 })
 const {file}=await revise(d,{folder,engine:local})
 assert.deepEqual(calls,['qwen2.5-coder:1.5b','qwen2.5-coder:3b'])
 assert.equal(read(join(dirname(file),'reviewer.json')).source,'draft')
 assert.deepEqual(read(join(dirname(file),'request.json')),d)
})
test('reject accepted, rejected or altered decisions before starting',async()=>{
 for(const x of [{...d,choice:'accept-draft'},{...d,choice:'reject-draft'},{...d,findings:[]},{...d,reviewer:{...d.reviewer,source:'stale'}}])
  assert.throws(()=>validate(x))
})
test('three revisions and no fourth',async t=>{
 const folder=dir(t);let task=d
 for(let i=1;i<=3;i++){
  const path=dirname((await revise(task,{folder,engine})).file)
  task=decision(['author','reviewer'].map(r=>read(join(path,r+'.json'))),'request-revision','try again')
  assert.equal(task.author.round,i)
 }
 await assert.rejects(revise(task,{folder,engine}),/limit/)
 assert.equal(readdirSync(folder).length,3)
})
test('missing models fail before writing',async t=>{
 const folder=dir(t)
 await assert.rejects(revise(d,{folder,engine:ollama(async()=>({ok:true,json:()=>({models:[]})}))}),/Missing/)
 assert.equal(readdirSync(folder).length,0)
})
test('invalid author output stops before review',async t=>{
 let n=0
 await assert.rejects(revise(d,{folder:dir(t),engine:{...engine,generate:()=>{n++;return ' '}}}),/Invalid/)
 assert.equal(n,1)
})
test('review failure preserves draft without a completed report',async t=>{
 const folder=dir(t)
 await assert.rejects(revise(d,{folder,engine:{...engine,generate:(m,s,x)=>x.draft?'':'draft'}}))
 const path=join(folder,readdirSync(folder)[0])
 assert.equal(read(join(path,'author.json')).output,'draft')
 assert.ok(!existsSync(join(path,'Review.html')))
})
test('model HTML stays inert and repeated input gets separate folders',async t=>{
 const opts={folder:dir(t),engine:{...engine,generate:()=>'</script><script>attack()</script>/*PRIOR*/'}}
 const first=await revise(d,opts),second=await revise(d,opts)
 assert.notEqual(first.file,second.file)
 const html=readFileSync(first.file,'utf8')
 assert.equal(html.split('</script>').length,2)
 assert.ok(!html.includes('<script>attack'))
})
test('demo output cannot start inference',()=>assert.throws(()=>validate({...d,author:{...d.author,demo:true}}),/demo/))
test('truncated generations rejected',async()=>{
 const local=ollama(async()=>({ok:true,json:()=>({done:true,done_reason:'length'})}))
 await assert.rejects(local.generate('x','y',{}),/Incomplete/)
})
