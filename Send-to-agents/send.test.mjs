import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {chmodSync,mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {append,readTask,submit} from './send.mjs'
const task={id:'task-1800000000000',prompt:'Test "quotes", $HOME, & and हिन्दी.\nOne example.'}
test('reject conflicts, invalid records and full queues',()=>{
 assert.throws(()=>append([task],{...task,prompt:'Different'}))
 assert.throws(()=>append([task,task],task))
 assert.throws(()=>append([],{...task,url:'untrusted'}))
 assert.throws(()=>append(Array.from({length:5},(_,i)=>({id:'id-'+i,prompt:'ok'})),task))
})
test('temporary Git repository preserves existing files and avoids duplicate submissions',t=>{
 const root=mkdtempSync(join(tmpdir(),'board-test-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
 git('init','-q','-b','main')
 mkdirSync(join(root,'.agents/r7'),{recursive:true})
 const file='.agents/r7/queue.json',prior={id:'old',prompt:'Keep me'}
 writeFileSync(join(root,file),JSON.stringify([prior]))
 writeFileSync(join(root,'unrelated'),'keep')
 git('add','.')
 git('-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','Start')
 git('branch','agents/shared')
 const path=join(root,'task.json')
 writeFileSync(path,JSON.stringify(task))
 assert.match(submit(readTask(path),root),/Queued/)
 assert.equal(git('diff','--name-only','main','agents/shared'),file)
 assert.deepEqual(JSON.parse(git('show','agents/shared:'+file)),[prior,task])
 assert.match(submit(task,root),/Already queued/)
 assert.equal(git('rev-list','--count','main..agents/shared'),'1')
 if(process.platform!=='win32'){
  const hook=join(root,'.git/hooks/pre-receive')
  const head=git('rev-parse','agents/shared')
  const other=git('-c','user.name=Test','-c','user.email=test@example.org','commit-tree',git('rev-parse','agents/shared^{tree}'),'-p',head,'-m','Concurrent update')
  writeFileSync(hook,'#!/bin/sh\nunset GIT_QUARANTINE_PATH GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\ngit update-ref refs/heads/agents/shared '+other+' '+head+'\n')
  chmodSync(hook,0o755)
  assert.throws(()=>submit({...task,id:'task-1800000000001'},root),/Push not confirmed/)
  assert.equal(git('rev-parse','agents/shared'),other)
 }
})
test('cancel before any Git operation',t=>{
 const root=mkdtempSync(join(tmpdir(),'cancel-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const file=join(root,'task.json')
 writeFileSync(file,JSON.stringify(task))
 const out=execFileSync(process.execPath,['send.mjs',file],{cwd:import.meta.dirname,input:'\n',encoding:'utf8'})
 assert.match(out,/Cancelled/)
 writeFileSync(file,JSON.stringify({...task,id:'wrong'}))
 assert.throws(()=>readTask(file))
})
