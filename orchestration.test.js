/**
 * orchestration.test.js
 *
 * Node.js 22+ ESM.
 * All execution callbacks are fakes.
 */

import nodeTest from "node:test";
import assert from "node:assert/strict";

import { runTaskGraph } from "./orchestration.js";

const TEST_TIMEOUT_MS = 10_000;

function test(name, fn) {
  return nodeTest(name, { timeout: TEST_TIMEOUT_MS }, fn);
}

function task(id, dependencies = []) {
  return { id, dependencies };
}

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function statuses(report) {
  return report.tasks.map(item => [
    item.id,
    item.status
  ]);
}

function assertSerializable(report) {
  assert.deepEqual(
    JSON.parse(JSON.stringify(report)),
    report
  );
}

// ---------------------------------------------------------
// Graph validation
// ---------------------------------------------------------

const invalidGraphs = [
  {
    name: "non-array tasks",
    tasks: {},
    pattern: /tasks must be an array/i
  },
  {
    name: "null task",
    tasks: [task("A"), null],
    pattern: /invalid task/i
  },
  {
    name: "missing ID",
    tasks: [task("A"), {}],
    pattern: /task ID/i
  },
  {
    name: "empty ID",
    tasks: [task("A"), task("")],
    pattern: /task ID/i
  },
  {
    name: "numeric ID",
    tasks: [task("A"), task(123)],
    pattern: /task ID/i
  },
  {
    name: "whitespace ID",
    tasks: [task("A"), task("  ")],
    pattern: /task ID/i
  },
  {
    name: "invalid ID characters",
    tasks: [task("A"), task("../B")],
    pattern: /task ID/i
  },
  {
    name: "oversized ID",
    tasks: [task("A"), task("B".repeat(129))],
    pattern: /task ID/i
  },
  {
    name: "duplicate task IDs",
    tasks: [task("A"), task("A")],
    pattern: /duplicate task ID/i
  },
  {
    name: "dependencies must be an array",
    tasks: [task("A"), task("B", "A")],
    pattern: /must be an array/i
  },
  {
    name: "null dependencies",
    tasks: [task("A"), task("B", null)],
    pattern: /must be an array/i
  },
  {
    name: "invalid dependency ID",
    tasks: [task("A"), task("B", [123])],
    pattern: /dependency/i
  },
  {
    name: "unknown dependency",
    tasks: [task("A"), task("B", ["MISSING"])],
    pattern: /unknown dependency/i
  },
  {
    name: "duplicate dependency",
    tasks: [task("A"), task("B", ["A", "A"])],
    pattern: /duplicate dependency/i
  },
  {
    name: "self dependency",
    tasks: [task("A"), task("B", ["B"])],
    pattern: /itself/i
  },
  {
    name: "two-node cycle",
    tasks: [
      task("A", ["B"]),
      task("B", ["A"])
    ],
    pattern: /cycle/i
  },
  {
    name: "cycle after a valid independent task",
    tasks: [
      task("READY"),
      task("A", ["C"]),
      task("B", ["A"]),
      task("C", ["B"])
    ],
    pattern: /cycle/i
  },
  {
    name: "disconnected cyclic component",
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C", ["D"]),
      task("D", ["C"]),
      task("E", ["D"])
    ],
    pattern: /cycle/i
  }
];

for (const scenario of invalidGraphs) {
  test(
    `validation rejects ${scenario.name} before execution`,
    async () => {
      let calls = 0;

      await assert.rejects(
        runTaskGraph({
          tasks: scenario.tasks,
          concurrency: 2,
          execute() {
            calls++;
          }
        }),
        scenario.pattern
      );

      assert.equal(calls, 0);
    }
  );
}

test("rejects a missing execute callback", async () => {
  await assert.rejects(
    runTaskGraph({
      tasks: [task("A")]
    }),
    /execute must be a function/i
  );
});

test("rejects invalid concurrency with zero callbacks", async () => {
  for (const concurrency of [
    0, -1, 3, 10, 1.5, "2", null, NaN, Infinity
  ]) {
    let calls = 0;

    await assert.rejects(
      runTaskGraph({
        tasks: [task("A")],
        concurrency,
        execute() {
          calls++;
        }
      }),
      /concurrency must be 1 or 2/i
    );

    assert.equal(calls, 0);
  }
});

test("rejects an invalid abort signal before execution", async () => {
  let calls = 0;

  await assert.rejects(
    runTaskGraph({
      tasks: [task("A")],
      signal: { aborted: false },
      execute() {
        calls++;
      }
    }),
    /AbortSignal/
  );

  assert.equal(calls, 0);
});

// ---------------------------------------------------------
// Basic execution and dependency ordering
// ---------------------------------------------------------

test("empty graph returns an empty report", async () => {
  let calls = 0;

  const report = await runTaskGraph({
    tasks: [],
    execute() {
      calls++;
    }
  });

  assert.equal(calls, 0);

  assert.deepEqual(report, {
    aborted: false,
    summary: {
      total: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      aborted: 0
    },
    tasks: []
  });
});

test("missing dependencies default to an empty array", async () => {
  const report = await runTaskGraph({
    tasks: [{ id: "WW-001" }],
    execute(current) {
      assert.deepEqual(current.dependencies, []);
      return "ready";
    }
  });

  assert.deepEqual(report.tasks, [
    {
      id: "WW-001",
      status: "succeeded",
      result: "ready"
    }
  ]);
});

test("dependencies execute before dependents", async () => {
  const calls = [];

  const report = await runTaskGraph({
    tasks: [
      task("C", ["B"]),
      task("B", ["A"]),
      task("A")
    ],
    execute(current) {
      calls.push(current.id);
      return current.id;
    }
  });

  assert.deepEqual(calls, ["A", "B", "C"]);

  // Reporting preserves the original input order.
  assert.deepEqual(statuses(report), [
    ["C", "succeeded"],
    ["B", "succeeded"],
    ["A", "succeeded"]
  ]);

  assert.equal(report.summary.succeeded, 3);
  assertSerializable(report);
});

test("diamond graph waits for both prerequisites", async () => {
  const completed = new Set();
  const calls = [];

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C", ["A"]),
      task("D", ["B", "C"])
    ],
    concurrency: 2,
    async execute(current) {
      for (const dependency of current.dependencies) {
        assert.equal(completed.has(dependency), true);
      }

      calls.push(current.id);

      await Promise.resolve();

      completed.add(current.id);
      return current.id;
    }
  });

  assert.equal(report.summary.succeeded, 4);
  assert.equal(calls[0], "A");
  assert.equal(calls.at(-1), "D");
  assert.equal(new Set(calls).size, 4);
});

test("each task runs exactly once", async () => {
  const counts = new Map();

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C", ["A", "B"]),
      task("D", ["A", "B"]),
      task("E", ["C", "D"])
    ],
    concurrency: 2,
    execute(current) {
      counts.set(
        current.id,
        (counts.get(current.id) ?? 0) + 1
      );

      return true;
    }
  });

  assert.equal(report.summary.succeeded, 5);

  for (const id of ["A", "B", "C", "D", "E"]) {
    assert.equal(counts.get(id), 1);
  }
});

// ---------------------------------------------------------
// Concurrency
// ---------------------------------------------------------

test("default concurrency is one", async () => {
  const first = deferred();
  const started = [];

  let active = 0;
  let maximum = 0;

  const running = runTaskGraph({
    tasks: [task("A"), task("B"), task("C")],
    async execute(current) {
      started.push(current.id);
      active++;
      maximum = Math.max(maximum, active);

      try {
        if (current.id === "A") {
          await first.promise;
        }

        return current.id;
      } finally {
        active--;
      }
    }
  });

  assert.deepEqual(started, ["A"]);

  first.resolve();

  const report = await running;

  assert.equal(maximum, 1);
  assert.equal(active, 0);
  assert.deepEqual(started, ["A", "B", "C"]);
  assert.equal(report.summary.succeeded, 3);
});

test("concurrency two never starts a third active task", async () => {
  const gates = new Map(
    ["A", "B", "C", "D"].map(id => [id, deferred()])
  );

  const thirdStarted = deferred();
  const fourthStarted = deferred();

  const started = [];

  let active = 0;
  let maximum = 0;

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C"),
      task("D")
    ],
    concurrency: 2,
    async execute(current) {
      started.push(current.id);
      active++;
      maximum = Math.max(maximum, active);

      if (current.id === "C") {
        thirdStarted.resolve();
      }

      if (current.id === "D") {
        fourthStarted.resolve();
      }

      try {
        await gates.get(current.id).promise;
        return current.id;
      } finally {
        active--;
      }
    }
  });

  assert.deepEqual(started, ["A", "B"]);
  assert.equal(active, 2);

  gates.get("B").resolve();
  await thirdStarted.promise;

  assert.deepEqual(started, ["A", "B", "C"]);
  assert.equal(active, 2);

  gates.get("A").resolve();
  await fourthStarted.promise;

  assert.deepEqual(started, ["A", "B", "C", "D"]);
  assert.equal(active, 2);

  gates.get("D").resolve();
  gates.get("C").resolve();

  const report = await running;

  assert.equal(maximum, 2);
  assert.equal(active, 0);
  assert.equal(report.summary.succeeded, 4);

  assert.deepEqual(
    report.tasks.map(item => item.id),
    ["A", "B", "C", "D"]
  );

  assertSerializable(report);
});

test("ready dependent can run while unrelated work continues", async () => {
  const slow = deferred();
  const dependentStarted = deferred();

  const started = [];

  const running = runTaskGraph({
    tasks: [
      task("SLOW"),
      task("FAST"),
      task("NEXT", ["FAST"])
    ],
    concurrency: 2,
    async execute(current) {
      started.push(current.id);

      if (current.id === "SLOW") {
        await slow.promise;
      }

      if (current.id === "NEXT") {
        dependentStarted.resolve();
      }

      return current.id;
    }
  });

  await dependentStarted.promise;

  assert.deepEqual(started, ["SLOW", "FAST", "NEXT"]);

  slow.resolve();

  const report = await running;

  assert.equal(report.summary.succeeded, 3);
});

// ---------------------------------------------------------
// Failure propagation
// ---------------------------------------------------------

test("failed task skips direct and transitive dependents", async () => {
  const calls = [];

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C", ["B"]),
      task("D"),
      task("E", ["D"])
    ],
    concurrency: 2,
    execute(current) {
      calls.push(current.id);

      if (current.id === "A") {
        throw new Error("Fake model failure");
      }

      return { completed: current.id };
    }
  });

  assert.deepEqual(calls, ["A", "D", "E"]);

  assert.deepEqual(report.summary, {
    total: 5,
    succeeded: 2,
    failed: 1,
    skipped: 2,
    aborted: 0
  });

  assert.deepEqual(report.tasks[0], {
    id: "A",
    status: "failed",
    error: {
      name: "Error",
      message: "Fake model failure"
    }
  });

  assert.deepEqual(report.tasks[1], {
    id: "B",
    status: "skipped",
    blockedBy: ["A"]
  });

  assert.deepEqual(report.tasks[2], {
    id: "C",
    status: "skipped",
    blockedBy: ["B"]
  });

  assert.equal(report.tasks[3].status, "succeeded");
  assert.equal(report.tasks[4].status, "succeeded");

  assertSerializable(report);
});

test("asynchronous rejection does not stop independent tasks", async () => {
  const calls = [];

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C"),
      task("D", ["C"])
    ],
    async execute(current) {
      calls.push(current.id);

      if (current.id === "A") {
        throw new TypeError("Fake rejection");
      }

      return current.id;
    }
  });

  assert.deepEqual(calls, ["A", "C", "D"]);

  assert.deepEqual(statuses(report), [
    ["A", "failed"],
    ["B", "skipped"],
    ["C", "succeeded"],
    ["D", "succeeded"]
  ]);

  assert.equal(report.tasks[0].error.name, "TypeError");
});

test("multiple failures preserve declared dependency order", async () => {
  const first = deferred();
  const second = deferred();

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C", ["B", "A"])
    ],
    concurrency: 2,
    execute(current) {
      if (current.id === "A") {
        return first.promise;
      }

      if (current.id === "B") {
        return second.promise;
      }

      throw new Error("Blocked task should never execute");
    }
  });

  first.reject(new Error("A failed"));
  second.reject(new Error("B failed"));

  const report = await running;

  assert.equal(report.summary.failed, 2);
  assert.equal(report.summary.skipped, 1);

  assert.deepEqual(report.tasks[2], {
    id: "C",
    status: "skipped",
    blockedBy: ["B", "A"]
  });
});

test("non-Error rejection becomes a serializable failure", async () => {
  const report = await runTaskGraph({
    tasks: [task("A")],
    execute() {
      throw "Fake string failure";
    }
  });

  assert.deepEqual(report.tasks[0].error, {
    name: "Error",
    message: "Fake string failure"
  });

  assertSerializable(report);
});

// ---------------------------------------------------------
// Abort behavior
// ---------------------------------------------------------

test("pre-aborted signal starts zero tasks", async () => {
  const controller = new AbortController();
  controller.abort();

  let calls = 0;

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C")
    ],
    signal: controller.signal,
    concurrency: 2,
    execute() {
      calls++;
    }
  });

  assert.equal(calls, 0);
  assert.equal(report.aborted, true);
  assert.equal(report.summary.aborted, 3);

  assert.deepEqual(statuses(report), [
    ["A", "aborted"],
    ["B", "aborted"],
    ["C", "aborted"]
  ]);

  assertSerializable(report);
});

test("pre-abort does not bypass graph validation", async () => {
  const controller = new AbortController();
  controller.abort();

  let calls = 0;

  await assert.rejects(
    runTaskGraph({
      tasks: [
        task("A", ["B"]),
        task("B", ["A"])
      ],
      signal: controller.signal,
      execute() {
        calls++;
      }
    }),
    /cycle/i
  );

  assert.equal(calls, 0);
});

test("mid-run abort stops scheduling and awaits active work", async () => {
  const controller = new AbortController();
  const gate = deferred();
  const calls = [];

  let finished = false;

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C", ["A"])
    ],
    signal: controller.signal,
    async execute(current, context) {
      calls.push(current.id);

      assert.equal(context.signal, controller.signal);

      await gate.promise;
      finished = true;

      return "Completed active work";
    }
  });

  assert.deepEqual(calls, ["A"]);

  controller.abort();

  assert.equal(finished, false);

  gate.resolve();

  const report = await running;

  assert.equal(finished, true);
  assert.deepEqual(calls, ["A"]);
  assert.equal(report.aborted, true);

  assert.deepEqual(statuses(report), [
    ["A", "succeeded"],
    ["B", "aborted"],
    ["C", "aborted"]
  ]);
});

test("cooperative callback cancellation records aborted", async () => {
  const controller = new AbortController();

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"])
    ],
    signal: controller.signal,
    execute(_current, { signal }) {
      return new Promise((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(signal.reason),
          { once: true }
        );
      });
    }
  });

  controller.abort();

  const report = await running;

  assert.equal(report.aborted, true);
  assert.equal(report.summary.failed, 0);
  assert.equal(report.summary.aborted, 2);
});

test("synchronous abort prevents second parallel callback", async () => {
  const controller = new AbortController();
  const calls = [];

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C")
    ],
    concurrency: 2,
    signal: controller.signal,
    execute(current) {
      calls.push(current.id);
      controller.abort();
      return "finished";
    }
  });

  assert.deepEqual(calls, ["A"]);

  assert.deepEqual(statuses(report), [
    ["A", "succeeded"],
    ["B", "aborted"],
    ["C", "aborted"]
  ]);
});

test("abort waits for both active parallel callbacks", async () => {
  const controller = new AbortController();

  const first = deferred();
  const second = deferred();

  const calls = [];

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B"),
      task("C"),
      task("D", ["A"])
    ],
    concurrency: 2,
    signal: controller.signal,
    execute(current) {
      calls.push(current.id);

      return current.id === "A"
        ? first.promise
        : second.promise;
    }
  });

  assert.deepEqual(calls, ["A", "B"]);

  controller.abort();

  first.resolve("A completed");
  second.resolve("B completed");

  const report = await running;

  assert.deepEqual(calls, ["A", "B"]);

  assert.deepEqual(statuses(report), [
    ["A", "succeeded"],
    ["B", "succeeded"],
    ["C", "aborted"],
    ["D", "aborted"]
  ]);
});

test("real failure during abort remains a failure", async () => {
  const controller = new AbortController();
  const gate = deferred();

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C")
    ],
    signal: controller.signal,
    execute() {
      return gate.promise;
    }
  });

  controller.abort();
  gate.reject(new Error("Independent execution failure"));

  const report = await running;

  assert.deepEqual(statuses(report), [
    ["A", "failed"],
    ["B", "skipped"],
    ["C", "aborted"]
  ]);
});

test("unrelated AbortError during abort remains a failure", async () => {
  const controller = new AbortController();
  const gate = deferred();

  const running = runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C")
    ],
    signal: controller.signal,
    execute(current) {
      return current.id === "A" ? gate.promise : "completed";
    }
  });

  controller.abort();

  const unrelatedAbort = new Error("Independent AbortError");
  unrelatedAbort.name = "AbortError";
  gate.reject(unrelatedAbort);

  const report = await running;

  assert.deepEqual(statuses(report), [
    ["A", "failed"],
    ["B", "skipped"],
    ["C", "aborted"]
  ]);

  assert.deepEqual(report.tasks[0].error, {
    name: "AbortError",
    message: "Independent AbortError"
  });
});

// ---------------------------------------------------------
// Result serialization and graph integrity
// ---------------------------------------------------------

test("undefined callback result becomes null", async () => {
  const report = await runTaskGraph({
    tasks: [task("A")],
    execute() {}
  });

  assert.deepEqual(report.tasks[0], {
    id: "A",
    status: "succeeded",
    result: null
  });

  assertSerializable(report);
});

test("circular results fail safely and block dependents", async () => {
  const circular = {};
  circular.self = circular;

  const report = await runTaskGraph({
    tasks: [
      task("A"),
      task("B", ["A"]),
      task("C")
    ],
    execute(current) {
      if (current.id === "A") {
        return circular;
      }

      return "OK";
    }
  });

  assert.deepEqual(statuses(report), [
    ["A", "failed"],
    ["B", "skipped"],
    ["C", "succeeded"]
  ]);

  assertSerializable(report);
});

test("unsupported JSON values become task failures", async () => {
  const values = [
    100n,
    NaN,
    Infinity,
    Symbol("fake"),
    () => true,
    { nested: undefined },
    new Map([["key", "value"]])
  ];

  for (const value of values) {
    const report = await runTaskGraph({
      tasks: [task("A")],
      execute() {
        return value;
      }
    });

    assert.equal(report.tasks[0].status, "failed");
    assertSerializable(report);
  }
});

test("result is detached from callback-owned data", async () => {
  const original = {
    plan: {
      steps: ["review"]
    }
  };

  const report = await runTaskGraph({
    tasks: [task("A")],
    execute() {
      return original;
    }
  });

  original.plan.steps.push("modified");

  assert.deepEqual(report.tasks[0].result, {
    plan: {
      steps: ["review"]
    }
  });
});

test("callbacks cannot mutate scheduling fields", async () => {
  const input = [
    task("A"),
    task("B", ["A"])
  ];

  const original = structuredClone(input);

  const report = await runTaskGraph({
    tasks: input,
    execute(current) {
      assert.equal(Object.isFrozen(current), true);

      assert.equal(
        Object.isFrozen(current.dependencies),
        true
      );

      assert.throws(() => {
        current.id = "MODIFIED";
      }, TypeError);

      assert.throws(() => {
        current.dependencies.push("UNKNOWN");
      }, TypeError);

      return current.id;
    }
  });

  assert.deepEqual(input, original);
  assert.equal(report.summary.succeeded, 2);
});

test("callback cannot change the graph through original arrays", async () => {
  const input = [
    task("A"),
    task("B", ["A"]),
    task("C", ["B"])
  ];

  const calls = [];

  const report = await runTaskGraph({
    tasks: input,
    execute(current) {
      calls.push(current.id);

      if (current.id === "A") {
        input[1].dependencies.push("UNKNOWN");
        input[2].id = "CHANGED";
      }

      return current.id;
    }
  });

  assert.deepEqual(calls, ["A", "B", "C"]);
  assert.equal(report.summary.succeeded, 3);
});

test("special object property names are safe task IDs", async () => {
  const report = await runTaskGraph({
    tasks: [
      task("constructor"),
      task("toString", ["constructor"]),
      task("hasOwnProperty", ["toString"])
    ],
    execute(current) {
      return current.id;
    }
  });

  assert.equal(report.summary.succeeded, 3);
  assertSerializable(report);
});

test("long dependency chain avoids recursive graph traversal", async () => {
  const count = 5000;

  const tasks = Array.from(
    { length: count },
    (_, index) =>
      task(
        `T${index}`,
        index === 0 ? [] : [`T${index - 1}`]
      )
  );

  let calls = 0;

  const report = await runTaskGraph({
    tasks,
    execute(current) {
      calls++;

      if (current.id === "T0") {
        throw new Error("Root failure");
      }

      return true;
    }
  });

  assert.equal(calls, 1);
  assert.equal(report.summary.failed, 1);
  assert.equal(report.summary.skipped, count - 1);
  assert.equal(report.tasks.at(-1).status, "skipped");
});
