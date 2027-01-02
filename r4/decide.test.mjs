import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {blob,decide,replay} from './decide.mjs';
const read = name => readFileSync(new URL('../.agents/r4/'+name+'.json',import.meta.url));
const request = read('request'), plans = read('plans'), ballots = JSON.parse(read('ballots'));
const vote = b => decide(request,plans,b);
test('replay matches the recorded allocation and ignores arrival order',()=>{
  const actual = replay();
  assert.deepEqual(actual,JSON.parse(read('decision')));
  assert.deepEqual(actual,vote([...ballots].reverse()));
  assert.equal(actual.winner,'B');
  assert.equal(new Set(actual.assignments.map(t=>t.owner)).size,3);
  assert.deepEqual(actual.assignments.map(t=>t.state),['ready','blocked','blocked']);
});
test('two out of three wins',()=>{
  const revised = ballots.map((v,i)=>({...v,choice:i?'A':'C'}));
  assert.equal(vote(revised).winner,'A');
});
test('split vote and missing preferences allocate nothing',()=>{
  const split = vote(ballots.map(v=>({...v,choice:v.voter})));
  assert.equal(split.status,'revote-required');
  assert.deepEqual(split.assignments,[]);
  assert.deepEqual(vote(ballots.slice(0,2)).assignments,[]);
});
test('duplicate, unknown, malformed and stale ballots fail closed',()=>{
  for(const patch of [{voter:'C'},{voter:'D'},{rank:['cli','cli','tests']},{plansBlob:'stale'},{choice:'D'}])
    assert.throws(()=>vote([{...ballots[0],...patch},...ballots.slice(1)]));
  assert.throws(()=>decide(Buffer.concat([request,Buffer.from(' ')]),plans,ballots),/Stale/);
});
test('unsafe paths, aliases, cycles and missing requirements fail before dispatch',()=>{
  for(const change of [{path:'../test.mjs'},{path:'report/CLI.mjs'},{path:'report/nul.mjs'},{needs:['tests']},{needs:['none']}]) {
    const body=JSON.parse(plans);
    Object.assign(body.plans[1].tasks[0],change);
    const bytes=Buffer.from(JSON.stringify(body));
    assert.throws(()=>decide(request,bytes,ballots.map(b=>({...b,plansBlob:blob(bytes)}))));
  }
});
test('all agents can receive first preference if distinct',()=>{
  const result=vote(ballots.map((v,i)=>i===1?{...v,rank:['cli','core','tests']}:v));
  assert.deepEqual(result.assignments.map(t=>t.owner),['A','B','C']);
});
