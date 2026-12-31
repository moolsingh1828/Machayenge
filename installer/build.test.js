import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fork } from "node:child_process";
import { once } from "node:events";
import { stageApp } from "./build.js";

function stage(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),"Studio package "));
  t.after(() => fs.rmSync(base,{recursive:true,force:true}));
  const target = path.join(base,"app");
  stageApp(target);
  return target;
}

test("packaged app has a minimal manifest and contains only runtime code", t => {
  const folder = stage(t);
  const manifest = JSON.parse(fs.readFileSync(path.join(folder,"package.json")));
  assert.equal(manifest.main,"desktop.cjs");
  assert.equal(manifest.type,"module");
  assert.equal(manifest.scripts,undefined);
  assert.ok(fs.existsSync(path.join(folder,manifest.main)));
  for (const file of fs.readdirSync(folder)) {
    assert.match(file,/^(?:[a-z-]+\.c?js|studio\.html|package\.json)$/);
    assert.ok(fs.lstatSync(path.join(folder,file)).isFile());
  }
  assert.throws(() => stageApp(folder),{code:"EEXIST"});
});

test("isolated package serves Studio and browser modules outside the checkout", {timeout:15000}, async t => {
  const cwd = stage(t);
  const child = fork(path.join(cwd,"desktop-server.js"),[],{cwd,execArgv:[]});
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const [port] = await Promise.race([once(child,"message"),once(child,"exit").then(() => {
    throw Error("Packaged backend exited before startup");
  })]);
  for (const route of ["","sprint.js","shared-code.js","orchestration.js"]) {
    const response = await fetch("http://127.0.0.1:" + port + "/" + route);
    assert.equal(response.status,200);
    assert.match(await response.text(),route ? /export / : /Machayenge/);
  }
  const exit = once(child,"exit");
  child.disconnect();
  assert.deepEqual(await exit,[0,null]);
});
