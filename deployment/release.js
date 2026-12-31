import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const wrangler = fileURLToPath(new URL("./node_modules/wrangler/bin/wrangler.js", import.meta.url));
const files = ["allocator.js", "github.js", "index.html", "v3.html"];
const config = {
  name: "machayenge-staging", compatibility_date: "2026-12-17",
  workers_dev: true, assets: {directory: "./site", html_handling: "auto-trailing-slash"}
};
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const commitPattern = /^[a-f0-9]{40}$/;

export function snapshot(cwd, revision = "HEAD") {
  const git = (...args) => execFileSync("git", ["--no-replace-objects", ...args],
    {cwd, maxBuffer: 4 * 1024 * 1024, stdio:["ignore","pipe","pipe"]});
  if (revision !== "HEAD" && !commitPattern.test(revision)) throw Error("Use a full commit SHA.");
  const commit = git("rev-parse","--verify",revision + "^{commit}").toString().trim();
  if (revision !== "HEAD") git("merge-base","--is-ancestor",commit,"HEAD");
  const entries = git("ls-tree","-rz",commit,"--","site/").toString().split("\0").filter(Boolean);
  if (entries.length !== files.length) throw Error("Expected only the four public planner files.");
  const assets = files.map(name => {
    const entry = entries.find(line => line.endsWith("\tsite/" + name));
    if (!entry?.startsWith("100644 blob ")) throw Error("Missing or unsafe public file: " + name);
    const data = git("cat-file","blob",commit + ":site/" + name);
    if (!data.length || data.includes(0)) throw Error("Invalid public file: " + name);
    return {name, data, bytes:data.length, sha256:hash(data)};
  });
  const manifest = {commit, config, files:assets.map(({name,bytes,sha256}) => ({name,bytes,sha256}))};
  return {assets,manifest,approval:hash(JSON.stringify(manifest))};
}

function invoke(dir, dry) {
  if (!fs.existsSync(wrangler)) throw Error("Run npm ci --prefix deployment first.");
  const env = {HOME:dir, USERPROFILE:dir, XDG_CONFIG_HOME:dir, APPDATA:dir, LOCALAPPDATA:dir, CI:"true", WRANGLER_SEND_METRICS:"false", NO_COLOR:"1"};
  for (const key of ["PATH","SystemRoot","TEMP","TMP","NODE_EXTRA_CA_CERTS"])
    if (process.env[key]) env[key] = process.env[key];
  if (!dry) {
    for (const key of ["CLOUDFLARE_ACCOUNT_ID","CLOUDFLARE_API_TOKEN"]) {
      if (!process.env[key]?.trim()) throw Error("Missing " + key + " for staging.");
      env[key] = process.env[key];
    }
  }
  try {
    return execFileSync(process.execPath,[wrangler,"deploy","--config","wrangler.json",...(dry ? ["--dry-run"] : [])],
      {cwd:dir,env,encoding:"utf8",timeout:120000,stdio:["ignore","pipe","pipe"]});
  } catch {
    throw Error(dry ? "Wrangler dry run failed. Check the deployment install and config."
      : "Wrangler upload failed or timed out. Check staging status before retrying.");
  }
}

export async function verify(url, manifest, request = fetch) {
  if (!/^https:\/\/machayenge-staging\.[a-z0-9-]+\.workers\.dev$/.test(url))
    throw Error("Unexpected staging URL.");
  for (const file of manifest.files) {
    const response = await request(url + "/" + (file.name === "index.html" ? "" : file.name === "v3.html" ? "v3" : file.name),
      {redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
    if (response.status !== 200 || hash(Buffer.from(await response.arrayBuffer())) !== file.sha256)
      throw Error("Staging verification failed for " + file.name);
  }
}

export async function release(plan, approval, {run=invoke, check=verify, record=()=>{}, pause=delay} = {}) {
  if (approval !== undefined && approval !== plan.approval) throw Error("Approval mismatch. Review the current release.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"machayenge-stage-"));
  try {
    fs.mkdirSync(path.join(dir,"site"));
    for (const {name,data} of plan.assets) fs.writeFileSync(path.join(dir,"site",name),data);
    fs.writeFileSync(path.join(dir,"wrangler.json"),JSON.stringify(config));
    run(dir,true);
    if (approval === undefined) return {status:"dry-run",...plan.manifest,approval:plan.approval};
    record("started");
    const output = run(dir,false);
    const url = output.match(/https:\/\/machayenge-staging\.[a-z0-9-]+\.workers\.dev(?=\s|\/|$)/)?.[0];
    if (!url) throw Error("Upload may have succeeded. Check the staging URL in Cloudflare.");
    for (let attempt=1; attempt<=3; attempt++) {
      try {
        await check(url,plan.manifest);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await pause(attempt * 3000);
      }
    }
    record("verified",url);
    return {status:"verified",commit:plan.manifest.commit,url};
  } finally {
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

async function main([action, ...args]) {
  const old = action === "rollback" || action === "review-rollback";
  const upload = action === "stage" || action === "rollback";
  if ((!old && !upload && action !== "check") || args.length !== Number(old) + Number(upload))
    throw Error("Use check, stage <approval>, review-rollback <commit>, or rollback <commit> <approval>.");
  const plan = snapshot(root,old ? args.shift() : "HEAD");
  const record = (status,url) => {
    const dir = path.join(os.homedir(),".machayenge");
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const event = {time:new Date().toISOString(),action,status,url,commit:plan.manifest.commit,approval:plan.approval};
    fs.appendFileSync(path.join(dir,"staging.jsonl"),JSON.stringify(event)+"\n",{mode:0o600});
  };
  try {
    console.log(JSON.stringify(await release(plan,args[0],{record}),null,2));
  } catch (error) {
    if (upload && args[0] === plan.approval) record("failed or unverified");
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.cmd ? "Cannot read the requested Git snapshot. Check the commit and ancestry." : error.message);
    process.exitCode = 1;
  });
}
