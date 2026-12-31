import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { studioURL, githubLink, restrict } from "./desktop-policy.cjs";

test("desktop only constructs loopback URLs from valid ports", () => {
  assert.equal(studioURL(8080),"http://127.0.0.1:8080/");
  for (const bad of [0, -1, 65536, 1.5, "80@example.org", null])
    assert.throws(() => studioURL(bad), /Invalid/);
});

test("external destinations limited to GitHub draft and branch links", () => {
  const repo = "https://github.com/demo/project";
  assert.ok(githubLink(repo + "/tree/sprint/08-electron-desktop"));
  assert.ok(githubLink(repo + "/pull/123"));
  for (const bad of [repo + "/pull/1?url=example",repo + "/tree/main",repo + "/pull/../1",
    "https://github.com.example.org/demo/project/pull/1","file:///tmp/a","javascript:alert(1)"])
    assert.equal(githubLink(bad),false);
});

test("window denies popups, permissions, redirects and unexpected navigation", () => {
  const contents = new EventEmitter();
  let check, request, popup;
  contents.session = {
    setPermissionCheckHandler(fn) {check = fn;},
    setPermissionRequestHandler(fn) {request = fn;}
  };
  contents.setWindowOpenHandler = fn => {popup = fn;};
  const opened = [];
  const home = studioURL(3210);
  restrict(contents, home, url => opened.push(url));
  assert.equal(check(),false);
  let allowed;
  request(null,"camera",answer => {allowed = answer;});
  assert.equal(allowed,false);
  assert.deepEqual(popup(),{action:"deny"});
  const blocked = (name,url) => {
    let denied = false;
    contents.emit(name,{url,preventDefault(){denied = true;}});
    return denied;
  };
  assert.equal(blocked("will-navigate",home + "#testing"),false);
  assert.ok(blocked("will-navigate",studioURL(3211)));
  assert.ok(blocked("will-redirect",home));
  assert.ok(blocked("will-attach-webview",home));
  const link = "https://github.com/demo/project/pull/42";
  assert.ok(blocked("will-navigate",link));
  assert.deepEqual(opened,[link]);
});

test("desktop Node backend serves protected Studio APIs and exits on disconnect", {timeout:15000}, async t => {
  const child = fork(new URL("./desktop-server.js",import.meta.url),[],{execArgv:[]});
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const [port] = await once(child,"message");
  const home = studioURL(port);
  const page = await (await fetch(home)).text();
  const token = page.match(/script nonce="([^"]+)"/)[1];
  assert.match(page,/GitHub automation/);
  assert.match(page,/Testing &amp; debugging/);
  const preview = key => fetch(home + "preview",{
    method:"POST", headers:{origin:home.slice(0,-1),"x-studio":key},
    body:JSON.stringify({text:"WW-001 · Desktop\nProject: Local · Sprint 1\nAssignee: Local\nTest\nScope: Planning only"})
  });
  assert.equal((await preview("bad")).status,403);
  assert.equal((await (await preview(token)).json())[0].id,"WW-001");
  const exit = once(child,"exit");
  child.disconnect();
  assert.deepEqual(await exit,[0,null]);
  await assert.rejects(fetch(home));
});
