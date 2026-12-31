import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseSprint } from "./runner.js";
import { runTaskGraph } from "./orchestration.js";

function text(value, max) {
  if (typeof value !== "string" || value.length > max) throw Error("Invalid checkpoint field or text too long.");
  return value;
}

export function projectDecisions(value = "") {
  return text(value, 6000).trim();
}

// Explicit allowlist: never serialize browser state, approval flags or raw attachments.
async function validate(input) {
  const name = text(input.name, 80).trim();
  if (!name || /[\x00-\x1f]/.test(name)) throw Error("Enter a project name.");
  if (!Array.isArray(input.tasks) || !input.tasks.length || input.tasks.length > 100)
    throw Error("Save between 1 and 100 tasks.");
  const tasks = input.tasks.map(row => {
    const brief = text(row.brief, 100000);
    const parsed = parseSprint(brief);
    if (parsed.length !== 1 || !Array.isArray(row.dependencies)) throw Error("Invalid saved task.");
    return {id:parsed[0].id, brief:parsed[0].brief, dependencies:row.dependencies,
      ...(row.assignments ? {assignments:text(row.assignments, 8100)} : {}),
      key:text(row.key, 1024), plan:text(row.plan, 150000), message:text(row.message, 2000)};
  });
  // Pre-abort validates the graph without scheduling any work.
  await runTaskGraph({tasks, signal:AbortSignal.abort(), execute:() => {}});
  const sourceId = text(input.sourceId, 64);
  if (sourceId && !/^[a-f0-9]{64}$/.test(sourceId)) throw Error("Invalid source fingerprint.");
  return {name, decisions:projectDecisions(input.decisions), sourceId, tasks};
}

const filename = /^memory-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/;
function read(root, id) {
  if (typeof id !== "string" || !filename.test(id)) throw Error("Invalid checkpoint ID.");
  const file = path.join(root, id);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 2100000) throw Error("Invalid checkpoint file.");
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  if (saved.version !== 1 || typeof saved.saved !== "string") throw Error("Unknown checkpoint format.");
  return saved;
}

export async function memory(root, route, data) {
  if (route === "/memory/list") {
    const items = [];
    for (const id of fs.readdirSync(root).filter(name => filename.test(name))) {
      try {
        const {name,saved} = read(root,id);
        items.push({id,name:text(name,80),saved});
      } catch { /* A damaged checkpoint must not hide other projects. */ }
    }
    return items.sort((a,b) => b.saved.localeCompare(a.saved));
  }
  if (route === "/memory/open") return validate(read(root,data.id));
  if (route !== "/memory/save") throw Error("Unknown memory action.");
  const project = await validate(data);
  const id = "memory-" + randomUUID() + ".json";
  const saved = new Date().toISOString();
  const body = JSON.stringify({version:1,saved,...project});
  if (body.length > 512000) throw Error("Checkpoint too large. Shorten the plans.");
  const temp = path.join(root,id + ".tmp");
  fs.writeFileSync(temp, body, {flag:"wx",mode:0o600});
  try { fs.renameSync(temp,path.join(root,id)); }
  finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  return {id,name:project.name,saved};
}
