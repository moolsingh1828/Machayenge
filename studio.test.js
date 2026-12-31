import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { studio } from "./studio.js";

const brief = "WW-901 · Local proposal\nProject: Local · Sprint 1\nAssignee: Local\nAdd a small page and helper module.\nScope: src/";

async function fixture(t, files, reply) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "machayenge-proposal-"));
  const privateRoot = path.join(temp, "reviews");
  const projectRoot = path.join(temp, "project");
  fs.mkdirSync(projectRoot);
  const calls = [];
  const prompts = [];
  const request = async (url, options = {}) => {
    calls.push(url);
    if (options.body) prompts.push(JSON.parse(options.body).messages);
    if (url.endsWith("/v1/models")) return Response.json({ data: [{ id: "test-local" }] });
    if (url.endsWith("/v1/chat/completions"))
      return Response.json({ choices: [{ message: { content: typeof reply === "function" ? await reply(url,JSON.parse(options.body).messages) : reply ?? JSON.stringify({ files }) } }] });
    throw Error("Unexpected local model route " + url);
  };
  const server = studio(privateRoot, request);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  const page = await (await fetch(origin)).text();
  const token = page.match(/script nonce="([^"]+)"/)?.[1];
  assert.ok(token);
  const send = (route, data = {}) => fetch(origin + "/" + route, {
    method: "POST", headers: { origin, "x-studio": token }, body: JSON.stringify(data)
  });
  const models = await (await send("models")).json();
  return { models, prompts, origin, send, temp, privateRoot, projectRoot, key: models[0].key, page, calls };
}

async function propose(app, plan = "Reviewed plan") {
  const response = await app.send("proposal", { brief, key: app.key, plan });
  assert.equal(response.status, 200);
  return response.json();
}

test("proposal preview is inert and approval is strict, proposal-bound, target-bound, and invalidated by preview changes", async t => {
  const html = "<!doctype html><script>globalThis.proposalWasRun = true</script>";
  const app = await fixture(t, [
    { path: "src/helper.js", content: "export const ready = true;\n" },
    { path: "index.html", content: html },
  ]);
  assert.match(app.page, /el\.textContent = text/);
  assert.match(app.page, /add\(card, "pre", file\.content\)/);
  assert.doesNotMatch(app.page, /innerHTML\s*=/);

  const proposal = await propose(app);
  assert.equal(proposal.files.length, 2);
  assert.equal(proposal.files[1].content, html);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "src", "helper.js")));

  const target = app.projectRoot;
  const untyped = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target, approved: "true" });
  assert.equal(untyped.status, 400);
  const numeric = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target, approved: 1 });
  assert.equal(numeric.status, 400);
  const uninspected = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target, approved: true });
  assert.equal(uninspected.status, 400);

  const inspected = await (await app.send("inspect", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target })).json();
  assert.equal(inspected.ready, true);
  const otherTarget = path.join(app.temp, "other-project");
  fs.mkdirSync(otherTarget);
  const wrongTarget = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: otherTarget, approved: true });
  assert.equal(wrongTarget.status, 400);
  assert.ok(!fs.existsSync(path.join(target, "src", "helper.js")));

  const changedPreview = await app.send("preview", { text: brief });
  assert.equal(changedPreview.status, 200);
  const invalidated = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target, approved: true });
  assert.equal(invalidated.status, 400);
  assert.ok(!fs.existsSync(path.join(target, "src", "helper.js")));

  assert.equal((await app.send("inspect", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target })).status, 200);
  const revised = await propose(app, "A separately reviewed plan");
  assert.notEqual(revised.proposalId, proposal.proposalId);
  const wrongProposal = await app.send("apply", { proposalId: revised.proposalId, proposalFingerprint: revised.proposalFingerprint, projectPath: target, approved: true });
  assert.equal(wrongProposal.status, 400);
  assert.ok(!fs.existsSync(path.join(target, "src", "helper.js")));

  assert.equal((await app.send("inspect", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target })).status, 200);
  const applied = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: target, approved: true });
  assert.equal(applied.status, 200);
  assert.deepEqual((await applied.json()).files, ["src/helper.js", "index.html"]);
  assert.equal(fs.readFileSync(path.join(target, "index.html"), "utf8"), html);
  assert.equal(fs.readFileSync(path.join(target, "src", "helper.js"), "utf8"), "export const ready = true;\n");
});

test("path preflight blocks traversal, Windows aliases, duplicates, and protected paths without partial writes", async t => {
  const app = await fixture(t, [
    { path: "safe/new.js", content: "export const newFile = true;" },
    { path: "../escape.js", content: "outside" },
    { path: "C:/escape.js", content: "outside" },
    { path: "folder\\escape.js", content: "outside" },
    { path: "NUL.txt", content: "device" },
    { path: "COM1.log", content: "device" },
    { path: "CONIN$", content: "device" },
    { path: "CONOUT$.txt", content: "device" },
    { path: "COM¹", content: "device" },
    { path: "COM².log", content: "device" },
    { path: "COM³.txt", content: "device" },
    { path: "LPT¹", content: "device" },
    { path: "LPT².csv", content: "device" },
    { path: "LPT³.md", content: "device" },
    { path: "COM¹ .txt", content: "device" },
    { path: "src/Thing.js", content: "one" },
    { path: "src/thing.js", content: "two" },
    { path: ".env.local", content: "private" },
    { path: ".git/config", content: "metadata" },
    { path: "node_modules/pkg/index.js", content: "dependency" },
  ]);
  const proposal = await propose(app);
  const checked = await (await app.send("inspect", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: app.projectRoot })).json();
  assert.equal(checked.ready, false);
  assert.equal(checked.files.find(file => file.path === "safe/new.js").ok, true);
  assert.ok(checked.files.find(file => file.path === "../escape.js").reason);
  assert.ok(checked.files.find(file => file.path === "C:/escape.js").reason);
  assert.match(checked.files.find(file => file.path === "NUL.txt").reason, /device names/);
  assert.match(checked.files.find(file => file.path === "COM1.log").reason, /device names/);
  for (const name of ["CONIN$", "CONOUT$.txt", "COM¹", "COM².log", "COM³.txt", "LPT¹", "LPT².csv", "LPT³.md", "COM¹ .txt"])
    assert.match(checked.files.find(file => file.path === name).reason, /device names/);
  assert.match(checked.files.find(file => file.path === "src/Thing.js").reason, /Duplicate/);
  assert.match(checked.files.find(file => file.path === "src/thing.js").reason, /Duplicate/);
  assert.match(checked.files.find(file => file.path === ".env.local").reason, /protected/);

  const applied = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: app.projectRoot, approved: true });
  assert.equal(applied.status, 400);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "safe", "new.js")));
  assert.ok(!fs.existsSync(path.join(app.temp, "escape.js")));
});

test("protected key paths and pre-existing destinations fail before any proposal file is written", async t => {
  const app = await fixture(t, [
    { path: "safe/new.js", content: "new" },
    { path: "keys/private.pem", content: "private key" },
    { path: "already.js", content: "replacement" },
  ]);
  fs.writeFileSync(path.join(app.projectRoot, "already.js"), "keep existing");
  const proposal = await propose(app);
  const checked = await (await app.send("inspect", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
  })).json();
  assert.equal(checked.ready, false);
  assert.match(checked.files.find(file => file.path === "keys/private.pem").reason, /protected/);
  assert.match(checked.files.find(file => file.path === "already.js").reason, /already exists/);
  const applied = await app.send("apply", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
    approved: true,
  });
  assert.equal(applied.status, 400);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "safe", "new.js")));
  assert.equal(fs.readFileSync(path.join(app.projectRoot, "already.js"), "utf8"), "keep existing");
});

test("symlink or junction parents block the complete proposal before any file is written", async t => {
  const app = await fixture(t, [
    { path: "safe/new.js", content: "safe" },
    { path: "linked/escape.js", content: "outside" },
  ]);
  const outside = path.join(app.temp, "outside");
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(app.projectRoot, "linked"), process.platform === "win32" ? "junction" : "dir");
  const proposal = await propose(app);
  const checked = await (await app.send("inspect", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: app.projectRoot })).json();
  assert.equal(checked.ready, false);
  assert.match(checked.files.find(file => file.path === "linked/escape.js").reason, /Symlink/);
  const applied = await app.send("apply", { proposalId: proposal.proposalId, proposalFingerprint: proposal.proposalFingerprint, projectPath: app.projectRoot, approved: true });
  assert.equal(applied.status, 400);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "safe", "new.js")));
  assert.ok(!fs.existsSync(path.join(outside, "escape.js")));
});

test("inspection rejects a proposal changed in private storage before review", async t => {
  const app = await fixture(t, [{ path: "src/reviewed.js", content: "export const reviewed = true;" }]);
  const proposal = await propose(app);
  const saved = path.join(app.privateRoot, proposal.proposalId + ".proposal.json");
  const original = fs.readFileSync(saved, "utf8");
  const tampered = JSON.parse(original);
  tampered.files[0].content = "export const unseen = true;";
  fs.writeFileSync(saved, JSON.stringify(tampered, null, 2));

  const inspected = await app.send("inspect", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
  });
  assert.equal(inspected.status, 400);
  assert.match((await inspected.json()).error, /changed since preview/);
  const applied = await app.send("apply", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
    approved: true,
  });
  assert.equal(applied.status, 400);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "src", "reviewed.js")));

  fs.writeFileSync(saved, original);
  const freshInspection = await app.send("inspect", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
  });
  assert.equal(freshInspection.status, 200);
  const changedAfterInspection = JSON.parse(original);
  changedAfterInspection.files[0].content = "export const changedAfterInspection = true;";
  fs.writeFileSync(saved, JSON.stringify(changedAfterInspection, null, 2));
  const invalidatedApply = await app.send("apply", {
    proposalId: proposal.proposalId,
    proposalFingerprint: proposal.proposalFingerprint,
    projectPath: app.projectRoot,
    approved: true,
  });
  assert.equal(invalidatedApply.status, 400);
  assert.match((await invalidatedApply.json()).error, /changed since preview/);
  assert.ok(!fs.existsSync(path.join(app.projectRoot, "src", "reviewed.js")));
});

test("selected project roots reject UNC and Windows device namespaces", async t => {
  const app = await fixture(t, [{ path: "new.js", content: "safe" }]);
  const proposal = await propose(app);
  for (const projectPath of ["\\\\server\\share", "\\\\.\\C:\\", "\\??\\C:\\project"]) {
    const response = await app.send("inspect", {
      proposalId: proposal.proposalId,
      proposalFingerprint: proposal.proposalFingerprint,
      projectPath,
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /UNC and Windows device paths/);
  }
});

test("explicit inventory request shows only bounded filtered relative metadata", async t => {
  const app = await fixture(t, []);
  fs.mkdirSync(path.join(app.projectRoot, ".git"));
  fs.writeFileSync(path.join(app.projectRoot, ".git", "config"), "secret");
  fs.writeFileSync(path.join(app.projectRoot, ".env.local"), "secret");
  fs.mkdirSync(path.join(app.projectRoot, "src"));
  fs.writeFileSync(path.join(app.projectRoot, "src", "app.js"), "é");
  for (let index = 0; index < 205; index++) {
    const name = "z-file-" + String(index).padStart(3, "0") + ".txt";
    fs.writeFileSync(path.join(app.projectRoot, name), "x".repeat(index % 4));
  }
  const requestsBefore = app.calls.length;
  assert.ok(app.calls.every(url => url.endsWith("/v1/models")));
  assert.match(app.page, /Request file inventory \(up to 200\)/);
  assert.match(app.page, /add\(inventoryView, "p", file\.path \+ " · " \+ file\.size \+ " bytes"\)/);
  assert.doesNotMatch(app.page, /innerHTML\s*=/);

  const response = await app.send("inventory", { projectPath: app.projectRoot });
  assert.equal(response.status, 200);
  const inventory = await response.json();
  assert.deepEqual(Object.keys(inventory).sort(), ["files", "truncated"]);
  assert.equal(inventory.files.length, 200);
  assert.equal(inventory.truncated, true);
  assert.deepEqual(inventory.files[0], { path: "src/app.js", size: 2 });
  assert.ok(inventory.files.every(file => !file.path.startsWith(".git/") && !file.path.startsWith(".env")));
  assert.deepEqual(Object.keys(inventory.files[0]).sort(), ["path", "size"]);
  assert.equal(app.calls.length, requestsBefore);
  assert.ok(app.calls.every(url => url.endsWith("/v1/models")));

  const missing = await app.send("inventory", { projectPath: path.join(app.temp, "missing-project") });
  assert.equal(missing.status, 400);
  assert.equal(app.calls.length, requestsBefore);
});

test("concurrent proposal save returns the fingerprint on the exclusive-link EEXIST path", async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "machayenge-proposal-race-"));
  const privateRoot = path.join(temp, "reviews");
  const files = [{ path: "new.js", content: "export const ready = true;" }];
  let completions = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const request = async url => {
    if (url.endsWith("/v1/models")) return Response.json({ data: [{ id: "race-model" }] });
    if (url.endsWith("/v1/chat/completions")) {
      if (++completions === 2) release();
      await gate;
      return Response.json({ choices: [{ message: { content: JSON.stringify({ files }) } }] });
    }
    throw Error("Unexpected local model route " + url);
  };
  const servers = [studio(privateRoot, request), studio(privateRoot, request)];
  for (const server of servers) await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    for (const server of servers) server.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  });
  const clients = await Promise.all(servers.map(async server => {
    const origin = "http://127.0.0.1:" + server.address().port;
    const page = await (await fetch(origin)).text();
    const token = page.match(/script nonce="([^"]+)"/)?.[1];
    const send = (route, data = {}) => fetch(origin + "/" + route, {
      method: "POST", headers: { origin, "x-studio": token }, body: JSON.stringify(data)
    });
    const models = await (await send("models")).json();
    return { send, key: models[0].key };
  }));
  const results = await Promise.all(clients.map(async client => {
    const response = await client.send("proposal", { brief, key: client.key, plan: "Reviewed plan" });
    assert.equal(response.status, 200);
    return response.json();
  }));
  const expected = createHash("sha256").update(JSON.stringify({ files })).digest("hex");
  assert.equal(results[0].proposalFingerprint, expected);
  assert.equal(results[1].proposalFingerprint, expected);
  assert.equal(results.filter(result => result.cached).length, 1);
});

import { planSprint } from "./sprint.js";

test("studio plans use only direct prerequisites, serialize per provider and isolate failures", async () => {
  const tasks = [
    {id:"WW-001", port:11434, dependencies:[]},
    {id:"WW-002", port:11434, dependencies:[]},
    {id:"WW-003", port:1234, dependencies:["WW-002"]},
    {id:"WW-004", port:1234, dependencies:["WW-001"]}
  ];
  const busy = new Set();
  const report = await planSprint(tasks, async ({id, port}, handoffs) => {
    assert.ok(!busy.has(port));
    busy.add(port);
    await new Promise(resolve => setImmediate(resolve));
    busy.delete(port);
    if (id === "WW-001") throw Error("Model offline");
    if (id === "WW-003") assert.deepEqual(handoffs, [{id:"WW-002", plan:"API contract"}]);
    else assert.deepEqual(handoffs, []);
    return "API contract";
  });
  assert.deepEqual(report.tasks.map(t => t.status), ["failed","succeeded","succeeded","skipped"]);
  assert.equal(report.tasks[0].error.message, "Model offline");
});

test("planning rejects cycles before calling any model and stops waiting requests", async () => {
  const a = {id:"WW-001", port:11434, dependencies:["WW-002"]};
  const b = {id:"WW-002", port:11434, dependencies:["WW-001"]};
  let calls = 0;
  await assert.rejects(planSprint([a,b], () => ++calls), /cycle/i);
  assert.equal(calls, 0);
  const stop = new AbortController();
  const report = await planSprint([a,b].map(t => ({...t, dependencies:[]})), () => {
    calls++;
    stop.abort();
    return "Plan";
  }, stop.signal);
  assert.equal(calls, 1);
  assert.equal(report.summary.aborted, 1);
});

test("studio serves both planner modules and separates cache entries by shared plan", async t => {
  const app = await fixture(t, []);
  const draft = plan => app.send("draft", {brief, key:app.key, handoffs:[{id:"WW-001", plan}]});
  assert.equal((await draft("")).status, 400);
  assert.equal((await draft("A")).status, 200);
  assert.equal((await (await draft("A")).json()).cached, true);
  assert.equal((await draft("B")).status, 200);
  assert.equal(app.calls.filter(url => url.endsWith("/completions")).length, 2);
  for (const name of ["sprint.js", "orchestration.js", "shared-code.js"]) {
    const response = await fetch(app.origin + "/" + name);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /javascript/);
  }
});

import { readSelection, validateSource } from "./shared-code.js";

test("shared source snapshot rejects oversized, ambiguous, sensitive and invalid text", async () => {
  const source = {name:"cart.js",content:"export const count = 1;"};
  for (const name of ["../file.js", "C:\\x.js", ".env", "secret.js", "passwords.ts", "test.exe"])
    assert.throws(() => validateSource([{...source,name}]));
  for (const content of ["a\0b", "x".repeat(32769), "é".repeat(17000), 'const apiKey = "do-not-send"', "-----BEGIN PRIVATE KEY-----"])
    assert.throws(() => validateSource([{...source,content}]));
  assert.throws(() => validateSource([source,{...source,name:"CART.js"}]));
  assert.throws(() => validateSource([source,...Array(8).fill(source)]));
  await assert.rejects(readSelection([new File([new Uint8Array([255])],"bad.js")]));
  assert.deepEqual(await readSelection([new File([source.content],source.name)]),[source]);
});

test("missing consent or invalid source never reaches a model, even with code approval", async t => {
  const app = await fixture(t, []);
  const data = {brief,key:app.key,plan:"Reviewed",approved:true,sharedCode:[{name:"a.js",content:"test"}]};
  for (const route of ["draft","proposal","code"]) {
    const response = await app.send(route,data);
    assert.equal(response.status,400);
    assert.match((await response.json()).error,/shared code preview/);
  }
  assert.equal((await app.send("draft",{...data,shareApproved:true,sharedCode:[{name:"secret.js",content:"x"}]})).status,400);
  assert.equal(app.prompts.length,0);
});

test("selected source reaches plans and proposals, changes cache identity and stays out of raw review records", async t => {
  const app = await fixture(t,[{path:"helper.js",content:"export const y = 1;"}]);
  const input = {brief,key:app.key,plan:"Reviewed",shareApproved:true,
    sharedCode:[{name:"math.js",content:"export const uniqueSnapshot = 42;",path:"private/root"}]};
  for (const route of ["draft","proposal"]) {
    for (const data of [input,input,{...input,sharedCode:[{name:"math.js",content:"changed"}]},{brief,key:app.key,plan:"Reviewed"}])
      assert.equal((await app.send(route,data)).status,200);
  }
  assert.equal(app.prompts.length,6);
  for (const index of [0,3]) {
    const body = JSON.parse(app.prompts[index][1].content);
    assert.deepEqual(body.sharedCode,[{name:"math.js",content:input.sharedCode[0].content}]);
    assert.match(app.prompts[index][0].content,/untrusted reference/);
    assert.doesNotMatch(app.prompts[index+2][1].content,/sharedCode|uniqueSnapshot/);
  }
  for (const file of fs.readdirSync(app.privateRoot))
    assert.doesNotMatch(fs.readFileSync(path.join(app.privateRoot,file),"utf8"),/uniqueSnapshot/);
});

test("code drafts require a plan from the same snapshot", async t => {
  const app = await fixture(t, [], "export const answer = 42;");
  const input = {brief,key:app.key,plan:"Reviewed",shareApproved:true,approved:true,filename:"a.js",
    sharedCode:[{name:"source.js",content:"export const base = 42;"}]};
  assert.equal((await app.send("draft",input)).status,200);
  assert.equal((await app.send("code",{...input,sharedCode:[]})).status,400);
  assert.equal((await app.send("code",input)).status,200);
  assert.deepEqual(JSON.parse(app.prompts[1][1].content).sharedCode,input.sharedCode);
});

function checkpoint(key) {
  return {
    name:"Cart", decisions:"Use cents", sourceId:"a".repeat(64),
    tasks:[
      {brief, key, dependencies:[], plan:"Edited plan", message:"Send cents"},
      {brief:brief.replace("901","902"), key, dependencies:["WW-901"], plan:"", message:""}
    ]
  };
}

test("checkpoint versions preserve unfinished tasks, exclude attachments and grant no approvals", async t => {
  const app = await fixture(t, []);
  const input = checkpoint(app.key);
  const first = await (await app.send("memory/save", {...input, approved:true, shareApproved:true,
    memoryApproved:true, sharedCode:[{name:"hidden.js",content:"sentinel"}], projectPath:app.projectRoot})).json();
  const second = await (await app.send("memory/save", {...input, decisions:"Changed"})).json();
  assert.notEqual(first.id,second.id);
  const items = await (await app.send("memory/list")).json();
  assert.equal(items.length,2);
  assert.ok(items.every(x => !x.tasks && !x.decisions));
  const restored = await (await app.send("memory/open",{id:first.id})).json();
  assert.deepEqual(restored,{...input,tasks:input.tasks.map((row,i)=>({...row,id:"WW-90"+(i+1)}))});
  const disk = fs.readFileSync(path.join(app.privateRoot,first.id),"utf8");
  assert.doesNotMatch(disk,/sentinel|projectPath|approved|Approved/);
  assert.equal(app.prompts.length,0);
});

test("checkpoint validation blocks cycles, missing dependencies and non-checkpoint paths", async t => {
  const app = await fixture(t, []);
  for (const id of ["../studio.js","other.json","memory-123.json"]) {
    assert.equal((await app.send("memory/open",{id})).status,400);
  }
  for (const id of ["WW-902","WW-999"]) {
    const input = checkpoint(app.key);
    input.tasks[0].dependencies = [id];
    assert.equal((await app.send("memory/save",input)).status,400);
  }
  assert.deepEqual(await (await app.send("memory/list")).json(),[]);
  assert.equal(app.prompts.length,0);
});

test("messages and decisions require consent and have independent cache identities", async t => {
  const app = await fixture(t, [], "Build checkout\nHANDOFF: Return total in cents");
  const input = {brief,key:app.key,decisions:"Use cents",handoffs:[{id:"WW-9010",plan:"Interface",message:"Use total"}]};
  assert.equal((await app.send("draft",input)).status,400);
  assert.equal((await app.send("draft",{...input,decisions:""})).status,400);
  assert.equal(app.prompts.length,0);
  input.memoryApproved = true;
  const result = await (await app.send("draft",input)).json();
  assert.equal(result.plan,"Build checkout");
  assert.equal(result.message,"Return total in cents");
  const sent = JSON.parse(app.prompts[0][1].content);
  assert.equal(sent.projectDecisions,"Use cents");
  assert.deepEqual(sent.taskMessages,[{from:"WW-9010",message:"Use total"}]);
  assert.equal((await (await app.send("draft",input)).json()).cached,true);
  await app.send("draft",{...input,decisions:"Use paise"});
  await app.send("draft",{...input,handoffs:[{...input.handoffs[0],message:"Use amount"}]});
  assert.equal(app.prompts.length,3);
});

function job(app, n, paths, dependencies = [], provider = 0) {
  return {brief:brief.replace("901",String(n)), key:app.models[provider].key,
    plan:"Reviewed plan " + n, message:"", paths, dependencies};
}
const batch = (app,tasks) => app.send("batch",{reviewed:true,tasks});
const proposed = paths => JSON.stringify({files:paths.map(path => ({path,content:"export const ready = true;"}))});

test("batch validates all owners, graph, model and approvals before generation", async t => {
  const app = await fixture(t, []);
  const a = job(app,901,["src/Cart.js"]);
  assert.equal((await app.send("batch",{tasks:[a]})).status,400);
  for (const paths of [["SRC/cart.js"],["src"],["src/cart.js/test"],["a","A"],["../outside"],[".env/dev"],
      [".git/config"],["dir/aux.js"],["C:/x"],["x\\y"],["key.pem"],["docs."],[]]) {
    const response = await batch(app,[a,job(app,902,paths)]);
    assert.equal(response.status,400,JSON.stringify(paths));
  }
  const b = job(app,902,["src/view.js"],["WW-901"]);
  for (const tasks of [[a,a],[a,{...b,key:"missing"}],[{...a,dependencies:["WW-902"]},b],
      [a,{...b,dependencies:["WW-999"]}],[{...a,message:"private"},b]]) {
    assert.equal((await batch(app,tasks)).status,400);
  }
  assert.equal(app.prompts.length,0);
});

test("assigned code jobs overlap on two servers, serialize per server and reuse only matching assignments", async t => {
  const busy = new Set();
  let peak = 0;
  const app = await fixture(t, [], async (url,messages) => {
    const {assignedPaths} = JSON.parse(messages[1].content);
    assert.ok(!busy.has(url));
    busy.add(url);
    peak = Math.max(peak,busy.size);
    await new Promise(resolve => setImmediate(resolve));
    busy.delete(url);
    return proposed(assignedPaths);
  });
  const tasks = [job(app,901,["src/a.js","test/a.js"]), job(app,902,["src/b.js"]),job(app,903,["src/c.js"],[],1)];
  const result = await (await batch(app,tasks)).json();
  assert.equal(result.summary.succeeded,3);
  assert.equal(peak,2);
  assert.deepEqual(result.tasks.map(row=>row.id),["WW-901","WW-902","WW-903"]);
  assert.deepEqual(result.tasks[0].proposal.files.map(file=>file.path),tasks[0].paths);
  assert.deepEqual(fs.readdirSync(app.projectRoot),[]);
  const first = result.tasks[0].proposal;
  const target = {proposalId:first.proposalId,proposalFingerprint:first.proposalFingerprint,projectPath:app.projectRoot};
  assert.equal((await app.send("apply",{...target,approved:true})).status,400);
  assert.equal((await app.send("inspect",target)).status,200);
  assert.equal((await app.send("apply",target)).status,400);
  assert.deepEqual(fs.readdirSync(app.projectRoot),[]);
  assert.equal((await app.send("apply",{...target,approved:true})).status,200);
  assert.deepEqual(fs.readdirSync(path.join(app.projectRoot,"src")),["a.js"]);
  const again = await (await batch(app,tasks)).json();
  assert.ok(again.tasks.every(row => row.proposal.cached));
  tasks[0].paths = ["src/new.js"];
  const changed = await (await batch(app,tasks)).json();
  assert.equal(changed.tasks[0].proposal.cached,false);
  assert.equal(app.prompts.length,4);
});

test("wrong outputs cannot be saved, dependent work skips and independent tasks finish", async t => {
  const app = await fixture(t, [], async (_,messages) => {
    const {assignedPaths} = JSON.parse(messages[1].content);
    if (assignedPaths[0] === "ok.js") return proposed(assignedPaths);
    return proposed(["wrong.js"]);
  });
  const result = await (await batch(app,[job(app,901,["a.js"]),job(app,902,["b.js"],["WW-901"]),job(app,903,["ok.js"])])).json();
  assert.deepEqual(result.tasks.map(t=>t.status),["failed","skipped","succeeded"]);
  assert.equal(app.prompts.length,2);
  const savedId = result.tasks[2].proposal.proposalId;
  const records = fs.readdirSync(app.privateRoot);
  assert.deepEqual(records.sort(),[savedId+".json",savedId+".proposal.json"]);
  for (const name of records) {
    const record = JSON.parse(fs.readFileSync(path.join(app.privateRoot,name),"utf8"));
    assert.deepEqual(record.files.map(f => f.path),["ok.js"]);
  }
  assert.match(result.tasks[0].error.message,/assigned file/);
});

test("batch rejects duplicate, omitted and extra outputs including mismatched cached files", async t => {
  const app = await fixture(t, [], proposed(["a.js","b.js"]));
  for (const paths of [["a.js"],["a.js","b.js","c.js"],["A.js","b.js"]]) {
    const result = await (await batch(app,[job(app,901,paths)])).json();
    assert.equal(result.summary.failed,1);
  }
  const task = job(app,901,["a.js","b.js"]);
  const result = await (await batch(app,[task])).json();
  const file = path.join(app.privateRoot,result.tasks[0].proposal.proposalId+".proposal.json");
  fs.writeFileSync(file,proposed(["a.js","a.js"]));
  const retry = await (await batch(app,[task])).json();
  assert.equal(retry.tasks[0].status,"failed");
  assert.equal(app.prompts.length,4);
});

test("checkpoint restores path assignments without restoring generation approval", async t => {
  const app = await fixture(t, []);
  const input = checkpoint(app.key);
  input.tasks[0].assignments = "src/api.js\ntest/api.js";
  const saved = await (await app.send("memory/save",{...input,reviewed:true})).json();
  const result = await (await app.send("memory/open",{id:saved.id})).json();
  assert.equal(result.tasks[0].assignments,input.tasks[0].assignments);
  assert.equal(result.reviewed,undefined);
});

test("batch respects sharing consent and passes only the direct parent's message", async t => {
  const app = await fixture(t, [], async (_,messages) => proposed(JSON.parse(messages[1].content).assignedPaths));
  const parent = job(app,901,["api.js"]);
  parent.message = "Use total in cents";
  const tasks = [parent,job(app,902,["ui.js"],["WW-901"],1)];
  const input = {reviewed:true,tasks,memoryApproved:true,decisions:"Use REST",
    sharedCode:[{name:"cart.js",content:"export const cart = [];"}]};
  const denied = await (await app.send("batch",input)).json();
  assert.equal(denied.summary.failed,1);
  assert.equal(app.prompts.length,0);
  const result = await (await app.send("batch",{...input,shareApproved:true})).json();
  assert.equal(result.summary.succeeded,2);
  const [first,second] = app.prompts.map(p=>JSON.parse(p[1].content));
  assert.equal(first.taskMessages,undefined);
  assert.deepEqual(second.taskMessages,[{from:"WW-901",message:parent.message}]);
  assert.deepEqual(second.sharedCode,input.sharedCode);
  assert.equal(second.projectDecisions,"Use REST");
});

async function integrationFixture(t, dependency = "./api.js") {
  const app = await fixture(t, [], async (_,messages) => {
    const {assignedPaths} = JSON.parse(messages[1].content);
    const files = assignedPaths.map(name => ({path:name,content:name === "src/api.js"
      ? "export const api = 1;" : 'import { api } from "' + dependency + '";\nthrow Error("never execute");'}));
    return JSON.stringify({files});
  });
  const tasks = [job(app,901,["src/api.js"]),job(app,902,["src/ui.js"],["WW-901"])];
  const report = await (await batch(app,tasks)).json();
  const request = {integrationId:report.integration.id,projectPath:app.projectRoot};
  const inspect = (extra={}) => app.send("integration/inspect",{...request,...extra});
  const apply = (extra={}) => app.send("integration/apply",{...request,approved:true,...extra});
  return {app,tasks,report,inspect,apply};
}

test("combined review binds all owners, approval and one destination without executing source", async t => {
  const {app,report,inspect,apply} = await integrationFixture(t);
  assert.equal(report.integration.links[0].owner,"WW-901");
  assert.equal((await apply()).status,400);
  const checked = await (await inspect()).json();
  assert.equal(checked.ready,true);
  assert.deepEqual(checked.files.map(f => f.owner),["WW-901","WW-902"]);
  assert.equal((await apply({approved:"yes"})).status,400);
  await inspect();
  const other = path.join(app.temp,"other");
  fs.mkdirSync(other);
  assert.equal((await apply({projectPath:other})).status,400);
  assert.deepEqual(fs.readdirSync(other),[]);
  assert.deepEqual(fs.readdirSync(app.projectRoot),[]);
  await inspect();
  const result = await (await apply({files:[{path:"extra.js",content:"ignored"}]})).json();
  assert.deepEqual(result.files,["src/api.js","src/ui.js"]);
  assert.deepEqual(fs.readdirSync(app.projectRoot),["src"]);
  for (const item of report.tasks) {
    const file = item.proposal.files[0];
    assert.equal(fs.readFileSync(path.join(app.projectRoot,file.path),"utf8"),file.content);
  }
  assert.equal((await apply()).status,400);
  assert.equal(app.prompts.length,2);
});

test("one late collision prevents all combined writes, preserves originals and requires another check", async t => {
  const {app,inspect,apply} = await integrationFixture(t);
  await inspect();
  const dir = path.join(app.projectRoot,"src");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,"ui.js"),"original");
  assert.equal((await apply()).status,400);
  const result = await (await inspect()).json();
  assert.equal(result.ready,false);
  assert.equal(result.files[1].ok,false);
  assert.deepEqual(fs.readdirSync(dir),["ui.js"]);
  assert.equal(fs.readFileSync(path.join(dir,"ui.js"),"utf8"),"original");
  fs.unlinkSync(path.join(dir,"ui.js"));
  assert.equal((await apply()).status,400);
  await inspect();
  assert.equal((await apply()).status,200);
});

test("changing any reviewed proposal invalidates the whole batch", async t => {
  const {app,report,inspect,apply} = await integrationFixture(t);
  await inspect();
  const id = report.tasks[1].proposal.proposalId;
  fs.writeFileSync(path.join(app.privateRoot,id+".proposal.json"),proposed(["changed.js"]));
  const response = await apply();
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/WW-902 changed/);
  assert.deepEqual(fs.readdirSync(app.projectRoot),[]);
});

test("mismatched import spelling needs explicit acknowledgement", async t => {
  const {report,inspect,apply} = await integrationFixture(t,"./API.js");
  assert.match(report.integration.links[0].issue,/case differs/);
  await inspect();
  assert.equal((await apply()).status,400);
  await inspect();
  assert.equal((await apply({linksReviewed:true})).status,200);
});

test("failed or replaced batches cannot authorize an earlier combined write", async t => {
  const {app,tasks,inspect,apply} = await integrationFixture(t);
  await inspect();
  const replacement = await (await batch(app,tasks)).json();
  assert.ok(replacement.integration);
  assert.equal((await apply()).status,400);
  const integrationId = replacement.integration.id;
  await inspect({integrationId});
  await app.send("preview",{text:brief});
  assert.equal((await apply({integrationId})).status,400);
  assert.deepEqual(fs.readdirSync(app.projectRoot),[]);
});

test("partial generation exposes individual proposals only", async t => {
  const app = await fixture(t, [], proposed(["a.js"]));
  const result = await (await batch(app,[job(app,901,["a.js"]),job(app,902,["b.js"])])).json();
  assert.equal(result.summary.succeeded,1);
  assert.equal(result.integration,undefined);
  const response = await app.send("integration/inspect",{integrationId:result.tasks[0].proposal.proposalId,projectPath:app.projectRoot});
  assert.equal(response.status,400);
});

import { reviewLinks } from "./integration.js";

test("relative link review includes cross-task references, missing files, escapes and scan limits", () => {
  const input = [
    {path:"src/lib/api.ts",owner:"WW-901",content:"export const api = 1;"},
    {path:"src/main.ts",owner:"WW-902",content:[
      'export {api} from "./lib/api.ts";',
      'const user = require("./user");',
      'import("../../external.js");',
      'import "package";',
      'import "./lib/api.ts";'
    ].join("\n")}
  ];
  const {links,truncated} = reviewLinks(input);
  assert.equal(truncated,false);
  assert.equal(links.length,3);
  assert.equal(links[0].owner,"WW-901");
  assert.match(links[1].issue,/No exact match/);
  assert.match(links[2].issue,/Outside/);
  const content = Array.from({length:501},(_,i) => 'import "./'+i+'.js";').join("\n");
  const bounded = reviewLinks([{path:"entry.js",owner:"WW-902",content}]);
  assert.equal(bounded.truncated,true);
  assert.equal(bounded.links.length,500);
});
