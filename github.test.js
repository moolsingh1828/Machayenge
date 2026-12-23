import { test } from "node:test";
import assert from "node:assert/strict";
import "./site/allocator.js";
import "./site/github.js";
const G = WinWinSync,
  P = WinWinPlanner;
const fake =
  (data, log = []) =>
  async (url, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.body, undefined);
    assert.ok(url.startsWith("https://api.github.com/repos/moolsingh1828/WinWin/"));
    log.push(url);
    const branch = G.branches.find((k) => url.endsWith("/branches/" + k));
    const h = Object.values(data.heads).find((h) => url.includes("/trees/" + h.sha));
    if (branch) {
      const sha = data.heads[branch].sha;
      return { ok: true, json: () => ({ commit: { sha, commit: { tree: { sha } } } }) };
    }
    if (h)
      return {
        ok: true,
        json: () => ({ tree: Object.entries(h.files).map(([path, sha]) => ({ type: "blob", sha, path })) }),
      };
    if (url.includes("/issues?"))
      return { ok: true, json: () => [{ number: 8, state: "open", title: "Rendering fix" }] };
    throw Error(url);
  };
test("fresh starter links preserve IDs and produce separate pinned prompts", () => {
  let ts = P.backlog("");
  const data = G.bundled();
  for (const r of G.rules.slice(0, 5)) ts = G.draft(data, ts, r);
  assert.equal(ts.length, 12);
  assert.ok(P.validTasks(ts));
  assert.deepEqual(
    ts.slice(0, 5).map((t) => G.rule(t.sync).branch),
    [G.branches[0], G.branches[0], "main", G.branches[0], G.branches[0]],
  );
  assert.ok(G.describe(ts[2]).join(" ").includes(data.heads.main.sha));
  assert.equal(G.draft(data, ts, G.rules[0]), ts);
});
test("live sync reads two branches, tracked files and issues, then reuses unchanged trees", async () => {
  const log = [];
  const first = G.bundled(),
    transport = fake(first, log);
  const data = await G.sync(first, transport);
  assert.ok(G.valid(data));
  assert.equal(log.length, 5);
  assert.equal(data.activity[0].n, 8);
  await G.sync(data, transport);
  assert.equal(log.length, 8);
});
test("only changed branches block assignments, references and finished targets are checked", async () => {
  const old = G.bundled(),
    data = structuredClone(old),
    r = G.rules[2];
  const ts = G.draft(old, P.backlog(""), r);
  data.heads.main.sha = "f".repeat(40);
  const now = await G.sync(old, fake(data));
  const plan = P.plan(ts, P.defaults(), "", [], 1, (t) => G.status(now, t));
  assert.equal(plan.find((t) => t.task.id === 3).owner, -1);
  assert.equal(plan.find((t) => t.task.id === 1).owner, 0);
  await assert.rejects(G.context(now, ts[2], fake(now)));
  now.heads.main.files[r.files[0]] = "d".repeat(40);
  assert.match(G.assess(now, r), /Target exists/);
  delete now.heads.main.files[r.refs[0]];
  assert.match(G.assess(now, r), /Requires/);
});
test("failed sync preserves previous snapshot and rejects truncated trees", async () => {
  const old = G.bundled(),
    original = JSON.stringify(old);
  await assert.rejects(
    G.sync(old, async () => ({ status: 429 })),
    /rate limit/,
  );
  await assert.rejects(
    G.sync(old, async (url, o) =>
      url.includes("/trees/") ? { ok: true, json: () => ({ truncated: true }) } : fake(old)(url, o),
    ),
    /Incomplete file tree/,
  );
  assert.equal(JSON.stringify(old), original);
});
test("source comes only from the expected blob and decodes UTF-8", async () => {
  const data = G.bundled(),
    t = G.draft(data, [], G.rules[0])[0];
  const content = Buffer.from("नमस्ते").toString("base64");
  const text = await G.context(data, t, async (url) => ({
    ok: true,
    json: () => ({ sha: url.split("/").pop(), size: 18, encoding: "base64", content }),
  }));
  assert.match(text, /नमस्ते/);
  await assert.rejects(
    G.context(data, t, async () => ({ ok: true, json: () => ({ sha: "0".repeat(40) }) })),
    /differs/,
  );
});
