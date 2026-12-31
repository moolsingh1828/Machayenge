import { parseSprint } from "./runner.js";
import { planSprint } from "./sprint.js";

// Ownership is per batch. Only explicit portable paths can be assigned.
export function verifyOwnership(tasks, pathProblem) {
  const owners = new Map();
  for (const {id, paths} of tasks) {
    if (!Array.isArray(paths) || !paths.length || paths.length > 20)
      throw Error(id + " needs 1–20 assigned files.");
    for (const name of paths) {
      const problem = pathProblem(name);
      if (problem) throw Error(id + " · " + problem);
      if (!/^[a-zA-Z0-9._@+ /-]+$/.test(name) || name.split("/").some(part => part.startsWith(" ") || /^\.env/i.test(part)))
        throw Error(id + " · Use portable project paths without environment folders.");
      const key = name.toLowerCase();
      for (const [other, owner] of owners) {
        if (key === other || key.startsWith(other + "/") || other.startsWith(key + "/"))
          throw Error("File conflict between " + owner + " and " + id + " · " + name);
      }
      owners.set(key, id);
    }
  }
}

export function checkOutput(proposal, paths) {
  if (!paths) return;
  const remaining = new Set(paths);
  if (proposal.files.some(file => !remaining.delete(file.path)) || remaining.size)
    throw Error("Proposal must contain each assigned file exactly once and no other paths.");
}

export async function codeBatch(data, catalog, pathProblem, propose, signal) {
  if (data.reviewed !== true) throw Error("Review all plans and file assignments first.");
  if (!Array.isArray(data.tasks) || !data.tasks.length || data.tasks.length > 20)
    throw Error("Choose 1–20 tasks for a code batch.");
  const tasks = data.tasks.map(row => {
    const parsed = parseSprint(row.brief);
    const target = catalog.get(row.key);
    if (parsed.length !== 1 || !target || typeof row.plan !== "string" || !row.plan.trim() ||
        !Array.isArray(row.dependencies) || typeof row.message !== "string" || row.message.length > 2000)
      throw Error("Each task needs one brief, a local model, dependencies and a reviewed plan.");
    return {id:parsed[0].id, brief:row.brief, plan:row.plan, message:row.message.trim(),
      paths:row.paths, key:row.key, port:target.port, dependencies:row.dependencies};
  });
  verifyOwnership(tasks, pathProblem);
  const byId = new Map(tasks.map(task => [task.id, task]));
  for (const task of tasks) {
    task.handoffs = task.dependencies.map(id => {
      const parent = byId.get(id);
      if (!parent) throw Error("Missing dependency for " + task.id);
      return {id, plan:parent.plan, ...(parent.message ? {message:parent.message} : {})};
    });
    if (JSON.stringify(task.handoffs).length > 48000) throw Error("Upstream plans too large for " + task.id);
    if (task.handoffs.some(h => h.message) && data.memoryApproved !== true)
      throw Error("Approve task messages before generation.");
  }

  // Put the first ready task from each server first to avoid queuing both slots on one server.
  const ports = new Set();
  const first = [], rest = [];
  for (const task of tasks) {
    if (!task.dependencies.length && !ports.has(task.port)) {
      first.push(task);
      ports.add(task.port);
    } else rest.push(task);
  }
  const previews = new Map();
  const report = await planSprint([...first, ...rest], async task => {
    const result = await propose(task);
    previews.set(task.id, {proposalId:result.proposalId, proposalFingerprint:result.proposalFingerprint,
      files:result.files, cached:!!result.cached});
    return result.proposalId;
  }, signal);
  const outcomes = new Map(report.tasks.map(item => [item.id, item]));
  report.tasks = tasks.map(({id}) => ({...outcomes.get(id), proposal:previews.get(id)}));
  return report;
}
