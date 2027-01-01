import { summarizeSprint } from '../report/summary.mjs';
import { isDeepStrictEqual as same } from 'node:util';

export function plan(tasks) {
  if (!Array.isArray(tasks) || tasks.length > 12) throw Error('Invalid queue size');
  const remaining = new Map();
  for (const task of tasks) {
    if (!task || typeof task.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(task.id)
        || remaining.has(task.id) || Object.keys(task).length !== 3) throw Error('Invalid task');
    if (task.kind === 'summary') {
      if (!Array.isArray(task.statuses) || task.statuses.length > 500) throw Error('Invalid statuses');
      summarizeSprint(task.statuses);
    } else if (task.kind !== 'review' || typeof task.needs !== 'string') throw Error('Invalid operation');
    remaining.set(task.id,task);
  }
  const ordered = [];
  while (remaining.size) {
    const next = [...remaining.values()].find(t=>t.kind==='summary' || ordered.some(u=>u.id===t.needs && u.kind==='summary'));
    if (!next) throw Error('Missing or invalid summary dependency');
    ordered.push(next);
    remaining.delete(next.id);
  }
  return ordered;
}

export async function runQueue(tasks,store,run) {
  const done = new Map();
  for (const task of plan(tasks)) {
    const {id,kind} = task;
    const workers = kind==='summary' ? ['A','B'] : ['C'];
    const key = id+'.claim';
    let claim = await store.read(key);
    if (!claim) {
      const attempts = await Promise.all(workers.map(async owner=>{
        const record = {task,owner,run};
        return await store.create(key,record) ? record : null;
      }));
      const wins = attempts.filter(Boolean);
      if (wins.length>1) throw Error('Multiple owners');
      claim = wins[0] ?? await store.read(key);
    }
    if (!claim || !same(claim.task,task) || !workers.includes(claim.owner) || !claim.run)
      throw Error('Conflicting claim for '+id);
    const upstream = done.get(task.needs);
    const output = kind==='summary' ? summarizeSprint(task.statuses) : {
      source:task.needs,sourceOwner:upstream.owner,
      remaining:upstream.output.total-upstream.output.done,
      decision:upstream.output.blocked ? 'unblock' : upstream.output.complete ? 'complete' : 'pending'
    };
    const result = {id,owner:claim.owner,claimRun:claim.run,state:'done',output};
    const path = id+'.result';
    let saved = await store.read(path);
    if (!saved) saved = await store.create(path,result) ? result : await store.read(path);
    if (!same(result,saved)) throw Error('Conflicting result for '+id);
    done.set(id,saved);
  }
  return [...done.values()];
}
