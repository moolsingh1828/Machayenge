import test from 'node:test';
import assert from 'node:assert/strict';
import {runQueue} from './queue.mjs';
const summary = {id:'one',kind:'summary',statuses:['done','blocked']};
const review = {id:'two',kind:'review',needs:'one'};
const tasks = [review,summary];
function memory() {
  const files = new Map();
  const attempts = [];
  return {files,attempts,read:async key=>files.get(key),
    async create(key,value){
      attempts.push([key,value.owner]);
      if(value.owner==='A') await new Promise(resolve=>setImmediate(resolve));
      if(files.has(key)) return false;
      files.set(key,structuredClone(value));
      return true;
    }};
}
test('both workers claim, one wins, review waits for saved summary',async()=>{
  const store=memory();
  const rows=await runQueue(tasks,store,'1');
  assert.deepEqual(store.attempts,[['one.claim','A'],['one.claim','B'],['one.result','B'],['two.claim','C'],['two.result','C']]);
  assert.deepEqual(rows[1].output,{source:'one',sourceOwner:'B',remaining:1,decision:'unblock'});
});
test('simultaneous runs converge and replay makes no writes',async()=>{
  const store=memory();
  const [a,b]=await Promise.all(['1','2'].map(run=>runQueue(tasks,store,run)));
  assert.deepEqual(a,b);
  assert.equal(store.files.size,4);
  store.create=()=>assert.fail('unexpected write');
  assert.deepEqual(await runQueue(tasks,store,'3'),a);
});
test('resume an interrupted claim without reassignment',async()=>{
  const store=memory();
  store.files.set('one.claim',{task:summary,owner:'A',run:'old'});
  const [row]=await runQueue(tasks,store,'new');
  assert.equal(row.owner,'A');
  assert.equal(row.claimRun,'old');
});
test('invalid queues cannot write',async()=>{
  for(const bad of [[review],[summary,summary],[summary,{...review,needs:'two'}],[{...summary,id:'../bad'}],
    [{...summary,statuses:['x']}],[{...summary,kind:'shell'}],[{...summary,command:'ignored'}]]) {
    const store=memory();
    await assert.rejects(runQueue(bad,store,'1'));
    assert.equal(store.files.size,0);
  }
});
test('stale task IDs and conflicting results fail closed',async()=>{
  const store=memory();
  await runQueue(tasks,store,'1');
  await assert.rejects(runQueue([{...summary,statuses:[]}],store,'2'),/claim/);
  store.files.get('one.result').owner='C';
  await assert.rejects(runQueue(tasks,store,'3'),/result/);
});
