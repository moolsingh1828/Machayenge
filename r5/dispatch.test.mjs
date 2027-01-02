import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatch, snapshot } from './dispatch.mjs';

const read = file => readFileSync(new URL('../'+file,import.meta.url));
const decision = read('.agents/r4/decision.json');
const receipts = JSON.parse(read('.agents/r5/receipts.json'));
const run = rows => dispatch(decision,rows,read);

test('unblocks only the next owner after a verified delivery',()=>{
  for(const [i,owner] of ['A','B','C'].entries()){
    const state = run(receipts.slice(0,i));
    assert.equal(state.delivered,i);
    assert.deepEqual(state.ready,[owner]);
    assert.ok(state.tasks.slice(i+1).every(t=>t.state==='blocked'));
  }
  assert.equal(snapshot().delivered,3);
  assert.deepEqual(snapshot().ready,[]);
});
test('requires upstream work and unique known tasks',()=>{
  assert.throws(()=>run(receipts.slice(1)),/before dependencies/);
  assert.throws(()=>run([...receipts,receipts[0]]),/duplicate/);
  assert.throws(()=>run([{task:'other'}]),/Unknown/);
});
test('checks ownership, destination and revision',()=>{
  for(const key of ['owner','branch','path','decision','commit','blob'])
    assert.throws(()=>run([{...receipts[0],[key]:'wrong'}]),/assignment/);
  assert.throws(()=>dispatch('{"status":"assigned"}',[],read),/Decision/);
});
test('rejects stale upstream references and changed source',()=>{
  const rows = structuredClone(receipts);
  rows[2].inputs.cli = rows[0].blob;
  assert.throws(()=>run(rows),/stale upstream/);
  assert.throws(()=>dispatch(decision,receipts,()=>Buffer.from('changed')),/source mismatch/);
});
