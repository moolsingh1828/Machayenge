import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const blob = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
function requireThat(ok, message) {
  if (!ok) throw Error(message);
}
const words = x => typeof x === 'string' && x.trim().length > 0;
const exact = (list, ids) => Array.isArray(list) && list.length === ids.length && ids.every(id => list.includes(id));

function validatePlan(plan, ids) {
  requireThat(words(plan.contract) && exact(plan.tasks.map(t=>t.id),ids), 'Bad contract or task IDs');
  const paths = new Set();
  for (const t of plan.tasks) {
    requireThat(words(t.work) && typeof t.path === 'string' &&
      /^report\/[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.mjs$/i.test(t.path) &&
      !/^report\/(con|aux|prn|nul|com[0-9]|lpt[0-9])\./i.test(t.path), 'Unsafe path or missing work');
    const key = t.path.toLowerCase();
    requireThat(!paths.has(key), 'File conflict');
    paths.add(key);
    requireThat(Array.isArray(t.needs) && new Set(t.needs).size === t.needs.length &&
      t.needs.every(id=>ids.includes(id)), 'Invalid dependency');
  }
  const ordered = [];
  while (ordered.length < ids.length) {
    const ready = plan.tasks.filter(t=>!ordered.includes(t.id) && t.needs.every(id=>ordered.includes(id)));
    requireThat(ready.length, 'Dependency cycle');
    ordered.push(...ready.map(t=>t.id));
  }
  return ordered;
}

// Fixed three-seat pilot. The lexicographically first minimum-cost match wins ties.
function match(votes, ids) {
  let best;
  function search(taken, cost) {
    if (taken.length === votes.length) {
      if (!best || cost < best.cost) best = {cost, taken};
      return;
    }
    for (const id of ids) {
      if (!taken.includes(id)) search([...taken,id],cost + votes[taken.length].rank.indexOf(id));
    }
  }
  search([],0);
  return best.taken;
}

export function decide(request, proposals, ballots) {
  const req = JSON.parse(request);
  const {plans, requestBlob} = JSON.parse(proposals);
  const agents = ['A','B','C'];
  const ids = ['cli','core','tests'];
  requireThat(req.run === 'r4' && words(req.requirement) && exact(req.voters,agents), 'Invalid electorate');
  requireThat(requestBlob === blob(request), 'Stale request');
  requireThat(exact(plans.map(p=>p.author),agents), 'Missing or duplicate proposal');
  const order = new Map(plans.map(p=>[p.author,validatePlan(p,ids)]));
  const revision = blob(proposals);
  const votes = new Map();
  const tally = {A:0,B:0,C:0};
  for (const v of ballots) {
    requireThat(agents.includes(v.voter) && !votes.has(v.voter), 'Unregistered or duplicate voter');
    requireThat(v.plansBlob === revision, 'Stale ballot');
    requireThat(agents.includes(v.choice) && exact(v.rank,ids) && words(v.reason), 'Invalid ballot');
    votes.set(v.voter,v);
    tally[v.choice]++;
  }
  const threshold = Math.floor(agents.length/2)+1;
  const winner = agents.find(a=>tally[a]>=threshold);
  const result = {run:req.run, plansBlob:revision, threshold, tally, assignments:[]};
  if (votes.size !== agents.length) return {...result,status:'waiting-for-preferences'};
  if (!winner) return {...result,status:'revote-required'};
  const plan = plans.find(p=>p.author===winner);
  const picks = match(agents.map(a=>votes.get(a)), ids);
  result.assignments = order.get(winner).map(id=>{
    const task = plan.tasks.find(t=>t.id===id);
    const owner = agents[picks.indexOf(id)];
    return {...task,owner,branch:'agent/r4-'+owner.toLowerCase(),state:task.needs.length?'blocked':'ready'};
  });
  return {...result,status:'assigned',winner,contract:plan.contract};
}

export function replay() {
  const read = name => readFileSync(new URL('../.agents/r4/'+name+'.json',import.meta.url));
  return decide(read('request'),read('plans'),JSON.parse(read('ballots')));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(replay(),null,2));
