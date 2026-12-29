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
