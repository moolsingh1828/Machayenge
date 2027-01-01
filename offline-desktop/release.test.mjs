import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync,symlinkSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {runProject} from './project.mjs'
import {decision} from './check.mjs'
import {validatePath,unique,unpack} from './files.mjs'
import {preview,assemble,current,rollback} from './release.mjs'
import {revise} from './revise.mjs'
const read=p=>JSON.parse(readFileSync(p))
const pack=(path,content='example')=>JSON.stringify({files:[{path,content}]})
const goal='test project'
async function fixture(t,paths=['src/lib.js','tests/example.js']){
 const root=mkdtempSync(join(tmpdir(),'r11-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const opts={goal,folder:join(root,'projects'),engine:{ready:async()=>{},generate:async(m,s,x)=>{
  if(s.startsWith('Split'))return JSON.stringify({tasks:[{instruction:'library',needs:[]},{instruction:'tests',needs:[1]}]})
  if(x.draft)return JSON.stringify({feedback:'Reviewed for testing',verdict:'ready'})
  return pack(paths[x.inputs.length],x.instruction)
 }}}
 const {dir}=await runProject(opts)
 const pair=i=>['author','reviewer'].map(role=>read(join(dir,'task-'+i+'.'+role+'.json')))
 const accept=i=>runProject({...opts,approval:decision(pair(i),'accept-draft','Reviewed')})
 const build=()=>assemble(root,goal,preview(root,goal).token)
 return {root,dir,accept,build,pair,opts}
}
test('no release before all tasks have been accepted',async t=>{
 const {dir,accept,build}=await fixture(t)
 await accept(1)
 assert.throws(build,/Missing acceptance/)
 assert.equal(existsSync(join(dir,'versions')),false)
})
test('one output tree contains exact approved bytes, repeated builds isolate user changes',async t=>{
 const {dir,accept,build}=await fixture(t)
 await accept(1);await accept(2)
 const one=build(),two=build()
 assert.equal(current(dir),two)
 assert.equal(readFileSync(join(two,'tests/example.js'),'utf8'),'tests')
 assert.equal(readFileSync(join(two,'src/lib.js'),'utf8'),'library')
 writeFileSync(join(two,'src/lib.js'),'manual change')
 assert.equal(rollback(dir,two),one)
 assert.equal(readFileSync(join(two,'src/lib.js'),'utf8'),'manual change')
 assert.equal(current(dir),one)
 assert.throws(()=>rollback(dir,two),/changed/)
 assert.equal(rollback(dir,one),null)
 assert.equal(current(dir),null)
})
test('conflict rejected in either acceptance order',async t=>{
 for(const first of [1,2]){
  const {dir,accept}=await fixture(t,['src/a.js','SRC/A.JS'])
  await accept(first)
  await assert.rejects(accept(3-first),/not imported/)
  assert.equal(existsSync(join(dir,'task-'+(3-first)+'.accepted.json')),false)
 }
})
test('Windows aliases, protected files and traversal rejected',()=>{
 for(const path of ['../x.js','C:/lib.js','/lib.js','a\\b.js','a. /x.js','aux.js','NUL.test.js','src/com9/x.ts','a.js:x.js','a//x.js','.git/config.js','package.json','NODE_MODULES/x.js','run.cmd','a.js.','x/../a.js'])
  assert.throws(()=>validatePath(path),path)
})
test('folder/file collisions in both orders and duplicates',()=>{
 for(const pair of [['a.js','a.js/b.js'],['a.js/b.js','a.js'],['a.js','A.js'],['a.js','a.js']])
  assert.throws(()=>unique(pair.map(path=>({path}))),/conflict/)
})
test('no guessing filenames from prose or malformed content',()=>{
 for(const s of ['hello','{}',pack('x.js',''),pack('x.js','\0'),pack('x.js','\ud800')])assert.throws(()=>unpack(s))
})
test('stale preview cannot be built',async t=>{
 const {dir,root,accept}=await fixture(t)
 await accept(1);await accept(2)
 const {token}=preview(root,goal)
 const f=join(dir,'task-1.accepted.json')
 writeFileSync(f,JSON.stringify({...read(f),note:'new reason'}))
 assert.throws(()=>assemble(root,goal,token),/Preview changed/)
 assert.equal(current(dir),null)
})
test('tampering and locked workspaces stop assembly',async t=>{
 const {dir,root,accept,build}=await fixture(t)
 await accept(1);await accept(2)
 const live=build()
 writeFileSync(join(dir,'.running'),'busy')
 assert.throws(build,/EEXIST/)
 rmSync(join(dir,'.running'))
 const f=join(dir,'task-1.accepted.json'),d=read(f)
 d.author.output=pack('other.js')
 writeFileSync(f,JSON.stringify(d))
 assert.throws(()=>preview(root,goal))
 assert.equal(current(dir),live)
})
test('linked version root cannot redirect writes',async t=>{
 const {root,dir,accept,build}=await fixture(t)
 await accept(1);await accept(2)
 mkdirSync(join(root,'other'))
 symlinkSync(join(root,'other'),join(dir,'versions'),'junction')
 assert.throws(build,/linked/)
})
test('new accepted upstream revision regenerates unaccepted dependent work',async t=>{
 const {dir,root,opts,pair,accept,build}=await fixture(t)
 const old=pair(2)[0].origin
 const request=decision(pair(1),'request-revision','change')
 const revision=await revise(request,{folder:root,engine:{ready:async()=>{},generate:async(m,s,x)=>x.draft?'OK':pack('src/new.js')}})
 const updated=['author','reviewer'].map(r=>read(join(revision.file,'..',r+'.json')))
 await runProject({...opts,approval:decision(updated,'accept-draft','checked')})
 assert.notEqual(old,pair(2)[0].origin)
 await accept(2)
 assert.equal(readFileSync(join(build(),'src/new.js'),'utf8'),'example')
})
