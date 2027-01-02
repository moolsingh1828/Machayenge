import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { blob, replay } from '../r4/decide.mjs';

const root = new URL('../',import.meta.url);
const read = file => readFileSync(new URL(file,root));
const sha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);

export function dispatch(decisionBytes, receipts, source) {
  const plan = JSON.parse(decisionBytes);
  if (plan.status !== 'assigned' || !isDeepStrictEqual(plan,replay()))
    throw Error('Decision must match the approved R4 ballot replay');
  if (!Array.isArray(receipts)) throw Error('Invalid receipts');
  const revision = blob(decisionBytes);
  const pending = new Map();
  for (const row of receipts) {
    if (!plan.assignments.some(t=>t.id===row.task) || pending.has(row.task))
      throw Error('Unknown or duplicate task');
    pending.set(row.task,row);
  }
  const done = new Map();
  const tasks = plan.assignments.map(({id,owner,path,branch,needs,work})=>{
    const missing = needs.filter(key=>!done.has(key));
    const row = pending.get(id);
    if (!row) return {id,owner,path,branch,state:missing.length?'blocked':'ready',missing,work};
    if (missing.length) throw Error(id + ' reported before dependencies');
    if (row.decision !== revision || row.owner !== owner || row.path !== path ||
        row.branch !== branch || !sha(row.commit) || !sha(row.blob))
      throw Error(id + ' receipt does not match assignment');
    const expected = Object.fromEntries(needs.map(key=>[key,done.get(key)]));
    if (!isDeepStrictEqual(row.inputs,expected)) throw Error(id + ' stale upstream files');
    const bytes = source(path);
    if (!bytes.length || blob(bytes) !== row.blob) throw Error(id + ' source mismatch');
    done.set(id,row.blob);
    return {id,owner,path,branch,state:'delivered',commit:row.commit,blob:row.blob};
  });
  return {run:'r5',decision:revision,delivered:done.size,total:tasks.length,
    ready:tasks.filter(t=>t.state==='ready').map(t=>t.owner),tasks};
}

export function snapshot() {
  return dispatch(read('.agents/r4/decision.json'), JSON.parse(read('.agents/r5/receipts.json')),read);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(snapshot(),null,2));
