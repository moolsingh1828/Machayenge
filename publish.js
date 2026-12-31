import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";

function command(cwd, program, args, input = "") {
  return new Promise((resolve, reject) => {
    const child = execFile(program, args, {
      cwd, timeout: 60000, windowsHide: true, maxBuffer: 2 ** 20,
      env: {...process.env, GH_PROMPT_DISABLED:"1", GIT_TERMINAL_PROMPT:"0"}
    }, (error, output) => {
      if (error) reject(Error(program === "gh"
        ? "GitHub request failed. Check gh authentication, permissions and remote state before retrying."
        : "Git inspection failed. Check the checkout, index and change size."));
      else resolve(output);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

async function github(endpoint, payload) {
  const args = ["api", "--hostname", "github.com", endpoint];
  if (payload) args.push("--method","POST","--input","-");
  const output = await command(process.cwd(), "gh", args, JSON.stringify(payload));
  try { return JSON.parse(output); }
  catch { throw Error("Invalid GitHub response. Verify remote state."); }
}

function sha(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{40}$/.test(value)) throw Error("Invalid Git object.");
  return value;
}

function screen(value) {
  if (/\0|\ufffd|-----BEGIN [\w ]*PRIVATE KEY|\b(?:gh[pousr]_|github_pat_|sk-|AKIA)[\w-]{12,}|(?:password|secret|api[_-]?key|token)\s*["']?\s*[:=]\s*["'][^"']+["']|https?:\/\/[^\s/]+:[^\s/]+@/i.test(value))
    throw Error("Binary data, invalid text or possible credential detected. Review locally.");
}

async function snapshot(root, fields, pathProblem) {
  const git = (...args) => command(root,"git",["--no-replace-objects",...args]);
  if (path.resolve((await git("rev-parse","--show-toplevel")).trim()) !== root)
    throw Error("Choose the top-level Git checkout.");
  const url = (await git("remote","get-url","origin")).trim();
  const repo = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(url)?.[1];
  if (!repo || /^\.+$/.test(repo.split("/")[1])) throw Error("Use a plain GitHub.com origin without credentials.");
  const {branch,title,body} = fields;
  const base = (await git("symbolic-ref","--short","HEAD")).trim();
  if (![base,branch].every(ref => typeof ref === "string" && /^[\w.-]+(?:\/[\w.-]+)*$/.test(ref)
      && !ref.includes("..") && !ref.includes("/.")) ||
      !/^(feature|sprint|fix)\/[a-z0-9][a-z0-9_-]{0,79}$/.test(branch) || branch === base)
    throw Error("Choose a new feature/, fix/ or sprint/ branch with a simple lowercase name.");
  if (typeof title !== "string" || !title.trim() || title.length > 120 || /[\r\n]/.test(title) ||
      typeof body !== "string" || body.length > 4000) throw Error("Enter a short title and up to 4000 description characters.");
  screen(title + "\n" + body);
  const parent = sha((await git("rev-parse","HEAD")).trim());
  const tree = sha((await git("write-tree")).trim());
  const raw = await git("diff-tree","-r","--no-commit-id","--no-renames","--no-abbrev","-z",parent,tree);
  const parts = raw.split("\0");
  if (parts.length < 3 || parts.length > 101) throw Error("Stage between 1 and 50 changed text files.");
  const changes = [];
  let bytes = 0;
  for (let i=0; i<parts.length-1; i+=2) {
    const file = parts[i+1];
    const [,mode,,object,status] = parts[i].split(" ");
    if (pathProblem(file) || /(^|\/)\.|credential|secret|password|token|private[_-]?key|api[_-]?key|\ufffd/i.test(file)
        || !/^:(100644|100755|000000) (100644|100755|000000) /.test(parts[i]) || !["A","M","D"].includes(status))
      throw Error("Unstage hidden, protected, linked or unsupported paths.");
    const entry = {path:file,mode:status === "D" ? parts[i].slice(1,7) : mode,type:"blob"};
    if (status === "D") entry.sha = null;
    else {
      entry.content = await git("cat-file","blob",sha(object));
      screen(entry.content);
      bytes += Buffer.byteLength(entry.content);
      if (bytes > 256 * 1024) throw Error("Stage up to 256 KiB of replacement text.");
    }
    changes.push(entry);
  }
  const diff = await git("diff","--no-color","--no-ext-diff","--no-textconv","--no-renames",parent,tree,"--");
  screen(diff);
  if (/^Binary files /m.test(diff)) throw Error("Binary changes are unsupported.");
  return {repo,base,parent,tree,branch,title,body,diff,changes};
}

export function publisher(pathProblem, api = github) {
  const pending = new Map();
  function remember(item) {
    if (pending.size >= 20) pending.delete(pending.keys().next().value);
    const id = randomUUID();
    pending.set(id,item);
    return id;
  }
  return async (action,data,root) => {
    if (action === "preview") {
      const plan = await snapshot(root,data,pathProblem);
      const {changes,...review} = plan;
      return {...review,id:remember({root,plan,action:"publish"})};
    }
    const item = pending.get(data.id);
    if (!item || item.root !== root || item.action !== action || data.approved !== true)
      throw Error("Review and explicitly approve this action first.");
    pending.delete(data.id);
    const {plan} = item;
    const {repo,base,parent,tree,branch,title,body,changes} = plan;
    const remote = (endpoint,payload) => api("repos/" + repo + "/" + endpoint,payload);
    const tip = async ref => sha((await remote("git/ref/heads/" + ref)).object?.sha);
    if (await tip(base) !== parent) throw Error("Remote base differs from local HEAD. Synchronize and review again.");
    const link = "https://github.com/" + repo;
    if (action === "publish") {
      const current = await snapshot(root,plan,pathProblem);
      if (JSON.stringify(current) !== JSON.stringify(plan)) throw Error("Checkout changed. Review again.");
      const baseTree = sha((await remote("git/commits/" + parent)).tree?.sha);
      const created = await remote("git/trees",{base_tree:baseTree,tree:changes});
      if (created.sha !== tree) throw Error("Remote tree differs from staged tree. No branch created.");
      const commit = sha((await remote("git/commits",{message:title,tree,parents:[parent]})).sha);
      // Create only. A collision cannot update an existing branch.
      const ref = "refs/heads/" + branch;
      const result = await remote("git/refs",{ref,sha:commit});
      if (result.ref !== ref || result.object?.sha !== commit) throw Error("Check branch creation on GitHub.");
      return {id:remember({root,plan,commit,action:"draft"}),commit,url:link + "/tree/" + branch};
    }
    if (await tip(branch) !== item.commit) throw Error("Published branch changed. Review on GitHub.");
    const pr = await remote("pulls",{base,head:branch,title,body,draft:true});
    if (!Number.isSafeInteger(pr.number)) throw Error("Check draft status on GitHub.");
    return {url:link + "/pull/" + pr.number};
  };
}
