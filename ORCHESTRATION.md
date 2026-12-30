# Orchestration

`orchestration.js` exports `runTaskGraph`, a dependency-aware scheduler for Node.js 22+ ESM. It is a low-level optional primitive and is not yet connected to the studio or runner. The caller supplies the work through an `execute` callback.

## Usage

```js
import { runTaskGraph } from "./orchestration.js";

const report = await runTaskGraph({
  tasks: [
    { id: "prepare" },
    { id: "review", dependencies: ["prepare"] }
  ],
  concurrency: 2,
  execute(task) {
    return { completed: task.id };
  }
});

console.log(report.summary);
```

`tasks` must be an array of objects with unique IDs. An ID starts with a letter or digit and may contain letters, digits, `.`, `_`, or `-`, up to 128 characters. `dependencies` defaults to an empty array. Every dependency must name another task, and the graph must not contain self-dependencies, duplicate dependencies, or cycles. The graph is validated before `execute` is called.

`concurrency` accepts `1` or `2` and defaults to `1`. A task starts after all its dependencies succeed. Independent tasks continue after failures. A failed or skipped dependency skips its downstream task. Report entries preserve the original task order.

## Callback and cancellation

The callback receives `execute(task, { signal })`. `signal` is `undefined` when no signal was supplied. When the supplied signal is aborted, the callback records its task as aborted by rejecting with the exact value of `signal.reason`. Any other rejection is a failure, including an error named `AbortError`.

Abort stops scheduling new tasks and waits for already-running callbacks. Those callbacks may still succeed or fail. Unstarted tasks are reported as skipped when a dependency failed or was skipped, and otherwise as aborted.

## Results and report

Successful callback results are JSON-serialized and parsed to create detached report data. A top-level `undefined` result becomes `null`. Serialization failures mark that task failed. Error entries contain a name and message without a stack trace.

Callback code runs in the caller's process. Callback results must be trusted because serialization can invoke getters and `toJSON` methods, which may cause side effects or fail. This module does not sandbox callbacks or their returned objects.

The returned report has an `aborted` boolean, a `summary` with total and per-status counts, and a `tasks` array. Each task entry has one of these forms:

```js
{ id, status: "succeeded", result }
{ id, status: "failed", error: { name, message } }
{ id, status: "skipped", blockedBy }
{ id, status: "aborted" }
```
