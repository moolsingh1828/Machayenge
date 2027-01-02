import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { summarizeSprint } from "./summary.mjs";

const cli = fileURLToPath(new URL("./cli.mjs", import.meta.url));
function checkCli(input, status, stdout, stderr) {
  const result = spawnSync(process.execPath, [cli], {
    input, encoding: "utf8", shell: false, timeout: 10000
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, status);
  assert.equal(result.stdout, stdout);
  assert.equal(result.stderr, stderr);
}

const cases = [
  ["empty", [], { total: 0, pending: 0, active: 0, done: 0, blocked: 0, complete: false }],
  ["complete", ["done", "done"], { total: 2, pending: 0, active: 0, done: 2, blocked: 0, complete: true }],
  ["mixed", ["pending", "active", "blocked", "done", "active"],
    { total: 5, pending: 1, active: 2, done: 1, blocked: 1, complete: false }]
];

for (const [label, statuses, expected] of cases) {
  test(label + " sprint preserves input and returns ordered counts", () => {
    const original = statuses.slice();
    const actual = summarizeSprint(Object.freeze(statuses));
    assert.deepEqual(actual, expected);
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
    assert.deepEqual(statuses, original);
  });

  test(label + " CLI accepts multiline JSON without a final newline", () => {
    checkCli(JSON.stringify(statuses, null, 2), 0, JSON.stringify(expected) + "\n", "");
  });
}

test("summary rejects bad arrays and non-array inputs", () => {
  for (const value of [undefined, null, {}, "done", [1], [null], ["Done"], ["done "],
    ["pending", "unknown"], ["constructor"], ["__proto__"], new Array(1)]) {
    assert.throws(() => summarizeSprint(value), TypeError);
  }
});

test("malformed JSON yields only the exact stderr message", () => {
  for (const input of ["", '["done",]', '["done"]\n[]']) {
    checkCli(input, 1, "", "Invalid input\n");
  }
});

test("invalid shape or status exits 1 without partial results", () => {
  for (const value of [null, "done", {}, [false], ["done", "Blocked"], ["__proto__"]]) {
    checkCli(JSON.stringify(value), 1, "", "Invalid input\n");
  }
});
