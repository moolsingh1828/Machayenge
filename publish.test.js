import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {execFileSync} from "node:child_process";
import {publisher} from "./publish.js";

const fields = {branch:"feature/demo",title:"Add demo",body:"Review demo"};
const approval = ({id}) => ({id,approved:true});
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"publish-")));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const git = (...args) => execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
  git("init","-q","-b","sprint/base");
  git("remote","add","origin","https://github.com/demo/product.git");
  fs.writeFileSync(path.join(root,"old.txt"),"old\n");
  git("add",".");
  git("-c","user.name=Test","-c","user.email=test@example.org","commit","-qm","base");
  git("rm","old.txt");
  fs.writeFileSync(path.join(root,"demo.txt"),"staged\n");
  git("add",".");
  fs.writeFileSync(path.join(root,"demo.txt"),"unstaged\n");
  const state = {git,root,base:git("rev-parse","HEAD"),tree:git("write-tree"),head:"a".repeat(40),writes:[]};
  const handle = publisher(() => null,async (url,payload) => {
    assert.ok(url.startsWith("repos/demo/product/"));
    if (payload) state.writes.push(payload);
    if (url.endsWith("/sprint/base")) return {object:{sha:state.base}};
    if (url.endsWith("/feature/demo")) return {object:{sha:state.head}};
    if (!payload) return {tree:{sha:git("rev-parse","HEAD^{tree}")}};
    if (url.endsWith("/trees")) return {sha:state.tree};
    if (url.endsWith("/commits")) return {sha:state.head};
    if (url.endsWith("/refs")) return {ref:payload.ref,object:{sha:payload.sha}};
    if (url.endsWith("/pulls")) return {number:42};
    assert.fail(url);
  });
  state.call = (action,data=fields) => handle(action,data,root);
  return state;
}

test("publish exact index including deletion, then separately approve draft",async t => {
  const {call,git,writes,base} = fixture(t);
  const plan = await call("preview");
  assert.match(plan.diff,/\+staged/);
  assert.doesNotMatch(plan.diff,/unstaged/);
  assert.equal(writes.length,0);
  await assert.rejects(call("publish",plan),/approve/);
  const published = await call("publish",approval(plan));
  assert.equal(writes.length,3);
  assert.equal(writes[0].tree[0].content,"staged\n");
  assert.equal(writes[0].tree[1].sha,null);
  assert.deepEqual(writes[1].parents,[base]);
  assert.equal(writes[2].ref,"refs/heads/feature/demo");
  await assert.rejects(call("publish",approval(plan)),/approve/);
  await assert.rejects(call("draft",published),/approve/);
  const pr = await call("draft",approval(published));
  assert.equal(pr.url,"https://github.com/demo/product/pull/42");
  assert.deepEqual(writes[3],{head:fields.branch,base:"sprint/base",title:fields.title,body:fields.body,draft:true});
  assert.equal(git("rev-parse","HEAD"),base);
  assert.equal(git("show",":demo.txt"),"staged");
});

test("stale index and moved base block uploads",async t => {
  const f = fixture(t);
  const plan = await f.call("preview");
  f.git("add",".");
  await assert.rejects(f.call("publish",approval(plan)),/changed/);
  f.base = "b".repeat(40);
  await assert.rejects(f.call("publish",approval(await f.call("preview"))),/base differs/);
  assert.equal(f.writes.length,0);
});

test("reject protected branch names, hidden paths, secrets and credential origins",async t => {
  const f = fixture(t);
  for (const branch of ["main","production","../demo","feature/--bad"])
    await assert.rejects(f.call("preview",{...fields,branch}),/branch/);
  fs.writeFileSync(path.join(f.root,"demo.txt"),'password' + ' = "example"');
  f.git("add",".");
  await assert.rejects(f.call("preview"),/credential/);
  fs.writeFileSync(path.join(f.root,".env"),"example");
  f.git("add",".");
  await assert.rejects(f.call("preview"),/Unstage/);
  f.git("remote","set-url","origin","https://example@github.com/demo/product.git");
  await assert.rejects(f.call("preview"),/plain GitHub/);
});

test("remote tree mismatch stops before commit and moved branch blocks PR",async t => {
  const f = fixture(t);
  f.tree = "b".repeat(40);
  await assert.rejects(f.call("publish",approval(await f.call("preview"))),/tree differs/);
  assert.equal(f.writes.length,1);
  f.tree = f.git("write-tree");
  const published = await f.call("publish",approval(await f.call("preview")));
  f.head = "c".repeat(40);
  await assert.rejects(f.call("draft",approval(published)),/branch changed/);
  assert.equal(f.writes.length,4);
});
