import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { studio } from "./studio.js";
import { summarize } from "./testing.js";

const testFile = "sum.test.mjs";
const name = "sum.mjs";
const content = "export const sum = (x,y) => x-y;\r\n";
const patch = {analysis:"Use addition",content:content.replace("x-y","x+y")};

async function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"repair-")));
  const projectPath = path.join(base,"project");
  const dir = path.join(base,"private");
  fs.mkdirSync(projectPath);
  const file = path.join(projectPath,name);
  fs.writeFileSync(file,content);
  fs.writeFileSync(path.join(projectPath,testFile),`
    import test from "node:test";
    import assert from "node:assert/strict";
    import {appendFileSync} from "node:fs";
    import {sum} from "./sum.mjs";
    test("sensitive-test-name", () => {
      appendFileSync("runs","x");
      console.error("sensitive-output");
      assert.equal(sum(1,2),3);
    });
  `);
  const ctx = {file,dir,projectPath,requests:[],answer:JSON.stringify(patch),
    runs:() => fs.readFileSync(path.join(projectPath,"runs"),"utf8")};
  let server;
  t.after(() => {
    server?.close();
    fs.rmSync(base,{recursive:true,force:true});
  });
  ctx.start = async () => {
    server?.close();
    server = studio(dir,async (url,opts) => {
      if (url.endsWith("/models")) return Response.json({data:[{id:"local"}]});
      assert.equal(url,"http://127.0.0.1:11434/v1/chat/completions");
      ctx.requests.push(opts.body);
      return Response.json({choices:[{message:{content:ctx.answer}}]});
    });
    await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
    const origin = "http://127.0.0.1:" + server.address().port;
    const page = await (await fetch(origin)).text();
    assert.match(page,/Testing &amp; debugging/);
    const token = page.match(/script nonce="([^"]+)"/)[1];
    const post = async (route,data) => {
      const response = await fetch(origin + "/" + route,{method:"POST",headers:{origin,"x-studio":token},
        body:JSON.stringify({projectPath,...data})});
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      return value;
    };
    ctx.key = (await post("models",{}))[0].key;
    ctx.call = (action,fields = {}) => post("testing/" + action,fields);
  };
  await ctx.start();
  return ctx;
}
const runInput = {approved:true,test:testFile};
const approval = ({id,version}) => ({id,version,approved:true});
const debug = (ctx,run) => ctx.call("debug",{...approval(run),key:ctx.key,name,content});

test("approved test, local proposal, separate apply and retest, restart and byte-exact rollback", async t => {
  const ctx = await fixture(t);
  const {call,file} = ctx;
  const run = await call("run",runInput);
  assert.equal(run.result.category,"assertion");
  assert.equal(run.result.failed,1);
  assert.deepEqual(await call("preview",{...approval(run),name}),{content});
  const draft = await debug(ctx,run);
  assert.equal(draft.proposal.content,patch.content);
  assert.equal(fs.readFileSync(file,"utf8"),content);
  assert.doesNotMatch(ctx.requests[0],/sensitive-|sum\.test|projectPath/);
  await assert.rejects(call("apply",{...approval(draft),approved:false}),/approval/);
  const applied = await call("apply",approval(draft));
  assert.equal(ctx.runs(),"x");
  assert.equal(fs.readFileSync(file,"utf8"),patch.content);
  await assert.rejects(call("retest",{...approval(applied),approved:1}),/approval/);
  const passed = await call("retest",approval(applied));
  assert.equal(passed.result.passed,1);
  assert.equal(passed.result.category,"passed");
  await ctx.start();
  assert.equal((await ctx.call("list")).history[0].id,run.id);
  const restored = await ctx.call("rollback",approval(passed));
  assert.equal(restored.attempts,1);
  assert.equal(fs.readFileSync(file,"utf8"),content);
  assert.equal(ctx.runs(),"xx");
  assert.doesNotMatch(fs.readFileSync(path.join(ctx.dir,fs.readdirSync(ctx.dir)[0]),"utf8"),/sensitive-/);
});

test("restricted execution rejects unapproved, traversal, non-test and linked targets", async t => {
  const {call,projectPath,file} = await fixture(t);
  fs.linkSync(file,path.join(projectPath,"link.test.js"));
  assert.deepEqual((await call("list")).tests,[testFile]);
  await assert.rejects(call("run",{test:testFile}),/approval/);
  await assert.rejects(call("run",{...runInput,command:"npm test"}),/Custom/);
  for (const value of ["../sum.test.mjs","link.test.js",name,"--eval",testFile+" & echo foo"])
    await assert.rejects(call("run",{approved:true,test:value}),/indexed/);
  assert.equal(fs.existsSync(path.join(projectPath,"runs")),false);
});

test("malformed responses consume attempts across restart and retest", async t => {
  const ctx = await fixture(t);
  ctx.answer = "untrusted invalid JSON";
  let run = await ctx.call("run",runInput);
  for (let i=1;i<=3;i++) {
    await assert.rejects(debug(ctx,run),/unavailable repair/);
    await ctx.start();
    run = await ctx.call("open",{id:run.id});
    assert.equal(run.attempts,i);
  }
  run = await ctx.call("retest",approval(run));
  await assert.rejects(debug(ctx,run),/Three/);
  assert.equal(ctx.requests.length,3);
});

test("reject stale review, secret sharing and concurrent edits before apply or undo", async t => {
  const ctx = await fixture(t);
  const {call,file} = ctx;
  const run = await call("run",runInput);
  fs.writeFileSync(file,'const password = "example"');
  await assert.rejects(debug(ctx,run),/secret/);
  assert.equal(ctx.requests.length,0);
  fs.writeFileSync(file,content);
  const draft = await debug(ctx,run);
  await assert.rejects(call("apply",approval(run)),/Reload/);
  fs.writeFileSync(file,"edited");
  await assert.rejects(call("apply",approval(draft)),/changed/);
  fs.writeFileSync(file,content);
  const applied = await call("apply",approval(draft));
  fs.writeFileSync(file,"edited");
  await assert.rejects(call("rollback",approval(applied)),/changed/);
  assert.equal(fs.readFileSync(file,"utf8"),"edited");
});

test("distinguish empty, syntax, dependency, timeout and output failures", () => {
  assert.equal(summarize(null,"","").category,"no passing tests");
  for (const [error,log,category] of [
    [{},"SyntaxError","syntax"],[{},"ERR_MODULE_NOT_FOUND","missing module"],
    [{killed:true},"","timeout"],[{code:"ERR_CHILD_PROCESS_STDIO_MAXBUFFER"},"","output limit"]
  ]) assert.equal(summarize(error,log,"").category,category);
});
