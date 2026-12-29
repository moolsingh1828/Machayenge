import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run, parseSprint, generate } from "./runner.js";

const one = "WW-001 · Library\nProject: WinWin · Sprint 1\nAssignee: Claude\nBuild library\nScope: library.js";
const batch = one + "\n\n---\n\n" + one.replace("001", "002");
const quiet = () => {};
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sprint.md");
  fs.writeFileSync(file, batch);
  return file;
}
test("Windows exports parse and malformed or duplicate sections fail", () => {
  assert.equal(parseSprint(batch.replaceAll("\n", "\r\n")).length, 2);
  assert.throws(() => parseSprint(batch.replace("002", "001")));
  assert.throws(() => parseSprint("invalid"));
});
test("preview and bad flags never dispatch or write", async t => {
  const file = fixture(t);
  await run([file], assert.fail, quiet);
  await assert.rejects(run([file, "--run"], assert.fail, quiet), /Usage/);
  assert.ok(!fs.existsSync(file + ".results"));
});
test("partial failure continues and reruns only unfinished or changed tasks", async t => {
  const file = fixture(t);
  const args = [file, "--run", "local"];
  let calls = 0;
  const worker = async () => {
    if (++calls === 1) throw Error("offline");
    return "draft";
  };
  await assert.rejects(run(args, worker, quiet), /WW-001/);
  assert.equal(calls, 2);
  await run(args, worker, quiet);
  assert.equal(calls, 3);
  fs.writeFileSync(file, batch.replace("Build", "Test"));
  await run(args, worker, quiet);
  assert.equal(calls, 4);
  for (const dir of fs.readdirSync(file + ".results")) {
    const data = JSON.parse(fs.readFileSync(path.join(file + ".results", dir, "review.json")));
    assert.equal(data.status, "needs-review");
    assert.equal(data.plan, "draft");
  }
});
test("local adapter sends one brief and rejects incomplete results", async () => {
  const mock = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:11434/v1/chat/completions");
    assert.equal(options.redirect, "error");
    assert.equal(JSON.parse(options.body).messages[1].content, one);
    return Response.json({ choices: [{ message: { content: "plan" } }] });
  };
  assert.equal(await generate(one, "local", mock), "plan");
  await assert.rejects(generate(one, "local", async () => Response.json({})), /incomplete/);
  await assert.rejects(generate(one, "local", async () => new Response("", {status:503})), /503/);
});

import { studio } from "./studio.js";
async function connect(t, worker) {
  const server = studio(fixture(t) + ".studio", worker);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const html = await (await fetch(origin)).text();
  const token = html.match(/script nonce="([^"]+)"/)[1];
  return (route, body = {}, headers = {}) => fetch(origin + "/" + route, {
    method: "POST", headers: { origin, "x-studio": token, ...headers }, body: JSON.stringify(body)
  });
}
test("studio blocks foreign requests and unlisted model routes", async t => {
  const send = await connect(t, assert.fail);
  assert.equal((await send("models", {}, {origin:"https://example.com"})).status, 403);
  assert.equal((await send("draft", {}, {"x-studio":"wrong"})).status, 403);
  assert.equal((await send("draft", {brief:one,key:"custom"})).status, 400);
  assert.equal((await (await send("preview", {text:batch})).json()).length, 2);
});
test("studio discovers two servers, retries failures and isolates saved plans by provider", async t => {
  const calls = [];
  const send = await connect(t, async (url, opts) => {
    assert.equal(opts.redirect, "error");
    if (url.endsWith("/models")) return Response.json({data:[{id:"test"},{id:"demo:cloud"}]});
    calls.push(new URL(url).port);
    if (calls.length === 1) return new Response("", {status:503});
    return Response.json({choices:[{message:{content:"plan"}}]});
  });
  const models = await (await send("models")).json();
  assert.equal(models.length, 2);
  const draft = i => send("draft", {brief:one,key:models[i].key});
  assert.equal((await draft(0)).status, 400);
  assert.equal((await (await draft(0)).json()).plan, "plan");
  assert.equal((await (await draft(0)).json()).cached, true);
  assert.equal((await (await draft(1)).json()).status, "needs-review");
  assert.deepEqual(calls, ["11434","11434","1234"]);
});
test("studio allows concurrent servers but limits each to one active request", async t => {
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const send = await connect(t, async url => {
    if (url.endsWith("/models")) return Response.json({data:[{id:"test"}]});
    if (url.includes(":11434/")) {
      started.resolve();
      await finish.promise;
    }
    return Response.json({choices:[{message:{content:"plan"}}]});
  });
  const models = await (await send("models")).json();
  const draft = i => send("draft", {brief:one,key:models[i].key});
  const first = draft(0);
  try {
    await started.promise;
    assert.equal((await draft(0)).status, 400);
    assert.equal((await draft(1)).status, 200);
  } finally { finish.resolve(); }
  assert.equal((await first).status, 200);
});
