import test from "node:test";
import assert from "node:assert/strict";
import { inspectHandoff, localMessage } from "./handoff.mjs";

test("an incomplete conversation waits for the correct next participant", () => {
  for (const [n,from] of [[0,"A"],[1,"B"],[2,"A"]]) {
    const result = inspectHandoff(name => Number(name.slice(0,2)) <= n ? localMessage(name) : null);
    assert.equal(result.status,"waiting");
    assert.equal(result.next.from,from);
    assert.equal(result.events.length,n);
  }
});
test("missing, edited and misaddressed events stop integration", () => {
  assert.throws(() => inspectHandoff(n => n.startsWith("02") ? null : localMessage(n)), /Out-of-order/);
  assert.throws(() => inspectHandoff(n => n.startsWith("01") ? Buffer.concat([localMessage(n),Buffer.from(" ")]) : localMessage(n)), /Stale/);
  assert.throws(() => inspectHandoff(n => Buffer.from(JSON.stringify({...JSON.parse(localMessage(n)),to:"other"}))), /Wrong/);
});
test("live GitHub transcript reaches acknowledgement", () => {
  assert.equal(inspectHandoff(localMessage).status,"acknowledged");
});
