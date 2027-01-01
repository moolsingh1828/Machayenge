import test from 'node:test'
import assert from 'node:assert/strict'
import { run } from './agents.mjs'
const t={id:'task',prompt:'Count blocked statuses'}
const memory=()=>{const map=new Map();return {map,read:k=>map.get(k),create(k,v){if(map.has(k))return false;map.set(k,v);return true}}}
test('review reads saved work, replay needs no model',async()=>{
 const s=memory()
 await run([t],s,(role,m,p,d)=>{if(role==='reviewer')assert.equal(d,s.map.get('task.author').output);return role+' output'},'1')
 assert.equal(s.map.size,2)
 await run([t],s,assert.fail,'2')
 await assert.rejects(run([{...t,prompt:'changed'}],s,assert.fail,'3'),/mismatch/)
})
test('failed review resumes from existing draft',async()=>{
 const s=memory()
 await assert.rejects(run([t],s,r=>r==='author'?'draft':'','1'),/Invalid/)
 assert.equal(s.map.size,1)
 await run([t],s,r=>{assert.equal(r,'reviewer');return 'review'},'2')
 assert.equal(s.map.get('task.reviewer').source,'draft')
})
test('reject malformed queues before inference',async()=>{
 for(const tasks of [[t,t],[{...t,id:'../a'}],[{...t,model:'unknown'}],[{...t,prompt:' '}],Array(6).fill(t)])
   await assert.rejects(run(tasks,memory(),assert.fail,'1'),/unique|five/)
})
test('competing write uses the winning draft',async()=>{
 const s=memory(),create=s.create.bind(s)
 s.create=(k,v)=>{if(k==='task.author'){create(k,{...v,output:'winner'});return false}return create(k,v)}
 await run([t],s,(role,m,p,d)=>role==='author'?'loser':d,'1')
 assert.equal(s.map.get('task.reviewer').output,'winner')
})
