import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {execFileSync} from "node:child_process";
import {release, snapshot, verify} from "./release.js";

const url = "https://machayenge-staging.demo.workers.dev";
function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),"release-test-"));
  t.after(() => fs.rmSync(cwd,{recursive:true,force:true}));
  const git = (...args) => execFileSync("git",args,{cwd});
  git("init","-q");
  const write = (name,value) => fs.writeFileSync(path.join(cwd,name),value);
  const commit = () => {
    git("add",".");
    git("-c","user.name=QA","-c","user.email=test@example.org","commit","-qm","test");
    return snapshot(cwd);
  };
  fs.mkdirSync(path.join(cwd,"site"));
  for (const file of ["index.html","v3.html","allocator.js","github.js"]) write("site/"+file,file);
  write("studio.js","local only");
  return {cwd,write,commit,plan:commit()};
}

test("dry run stages only committed public blobs and discards temporary files",async t => {
  const {cwd,write,plan} = fixture(t);
  write("site/index.html","uncommitted");
  write("site/.env","private");
  let temp;
  const result = await release(snapshot(cwd),undefined,{run(dir,dry) {
    assert.equal(dry,true);
    temp = dir;
    assert.deepEqual(fs.readdirSync(dir).sort(),["site","wrangler.json"]);
    assert.equal(fs.readdirSync(path.join(dir,"site")).length,4);
    assert.equal(fs.readFileSync(path.join(dir,"site/index.html"),"utf8"),"index.html");
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir,"wrangler.json"))).name,"machayenge-staging");
  }});
  assert.equal(result.approval,plan.approval);
  assert.equal(fs.existsSync(temp),false);
});

test("unexpected committed files fail closed",t => {
  const {commit,write} = fixture(t);
  write("site/debug.log","private");
  assert.throws(commit,/four public/);
});

test("stale approval prevents upload and rollback restores the reviewed ancestor",async t => {
  const {cwd,write,commit,plan} = fixture(t);
  write("site/v3.html","version 2");
  const next = commit();
  await assert.rejects(release(next,plan.approval,{run:assert.fail}),/Approval mismatch/);
  assert.throws(() => snapshot(cwd,"HEAD~1"),/full commit/);
  const previous = snapshot(cwd,plan.manifest.commit);
  assert.equal(previous.approval,plan.approval);
  const events = [];
  const result = await release(previous,previous.approval,{
    run(dir,dry) {
      events.push(dry ? "dry" : "upload");
      assert.equal(fs.readFileSync(path.join(dir,"site/v3.html"),"utf8"),"v3.html");
      return url;
    },
    check:async target => assert.equal(target,url),
    record:status => events.push(status)
  });
  assert.equal(result.status,"verified");
  assert.deepEqual(events,["dry","started","upload","verified"]);
});

test("verify checks exact content at canonical routes and refuses other hosts",async t => {
  const {plan} = fixture(t);
  const paths = [];
  await verify(url,plan.manifest,async (address,opts) => {
    assert.equal(opts.redirect,"error");
    const route = new URL(address).pathname;
    paths.push(route);
    return new Response(route === "/" ? "index.html" : route === "/v3" ? "v3.html" : route.slice(1));
  });
  assert.deepEqual(paths,["/allocator.js","/github.js","/","/v3"]);
  await assert.rejects(verify(url.replace("-staging",""),plan.manifest,assert.fail),/Unexpected/);
  await assert.rejects(verify(url,plan.manifest,async () => new Response("wrong")),/verification failed/);
});

test("a failed dry run blocks upload and verification failures never record success",async t => {
  const {plan} = fixture(t);
  await assert.rejects(release(plan,plan.approval,{run(_,dry){
    assert.equal(dry,true);
    throw Error("invalid assets");
  }}),/invalid assets/);
  const events = [];
  let attempts = 0;
  await assert.rejects(release(plan,plan.approval,{
    run:() => url, check:async () => { attempts++; throw Error("mismatch"); },
    pause:async () => {}, record:status => events.push(status)
  }),/mismatch/);
  assert.equal(attempts,3);
  assert.deepEqual(events,["started"]);
});
