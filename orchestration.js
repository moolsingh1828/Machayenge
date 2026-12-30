/**
 * orchestration.js
 *
 * Dependency-aware task scheduler.
 * Node.js 22+ ESM. No external dependencies.
 *
 * This module performs no filesystem, shell, network, model,
 * patch application or generated-code operations.
 *
 * The caller supplies the execute callback.
 *
 * Task format:
 * {
 *   id: "WW-001",
 *   dependencies: [],
 *   ...additionalMetadata
 * }
 *
 * Callback:
 * execute(task, { signal })
 *
 * Cancellation contract:
 * When the supplied signal is aborted, the callback marks its task as
 * aborted by rejecting with the exact value of signal.reason. Any other
 * rejection, including an error named "AbortError", is a task failure.
 *
 * Callback results must be trusted objects. JSON serialization can invoke
 * getters and toJSON methods while creating the report.
 *
 * Return value:
 * {
 *   aborted: boolean,
 *   summary: {
 *     total, succeeded, failed, skipped, aborted
 *   },
 *   tasks: [
 *     { id, status: "succeeded", result },
 *     { id, status: "failed", error },
 *     { id, status: "skipped", blockedBy },
 *     { id, status: "aborted" }
 *   ]
 * }
 */

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function validateId(id, context) {
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw new TypeError(
      `${context} must be a valid non-empty task ID`
    );
  }
}

function validateOptions(tasks, execute, concurrency, signal) {
  if (!Array.isArray(tasks)) {
    throw new TypeError("tasks must be an array");
  }

  if (typeof execute !== "function") {
    throw new TypeError("execute must be a function");
  }

  if (concurrency !== 1 && concurrency !== 2) {
    throw new RangeError("concurrency must be 1 or 2");
  }

  if (
    signal !== undefined &&
    !(signal instanceof AbortSignal)
  ) {
    throw new TypeError("signal must be an AbortSignal");
  }
}

/**
 * Build and validate the graph before any callback is invoked.
 *
 * Uses Kahn's algorithm for cycle detection.
 */
function buildGraph(tasks) {
  const nodes = new Map();
  const ordered = [];

  // Pass 1: validate task structure and unique IDs.
  for (let index = 0; index < tasks.length; index++) {
    const task = tasks[index];

    if (
      task === null ||
      typeof task !== "object" ||
      Array.isArray(task)
    ) {
      throw new TypeError(`Invalid task at index ${index}`);
    }

    const id = task.id;

    validateId(id, `Task at index ${index}`);

    if (nodes.has(id)) {
      throw new Error(`Duplicate task ID: ${id}`);
    }

    const dependencies =
      task.dependencies === undefined
        ? []
        : task.dependencies;

    if (!Array.isArray(dependencies)) {
      throw new TypeError(
        `Dependencies for ${id} must be an array`
      );
    }

    const uniqueDependencies = new Set();

    for (const dependency of dependencies) {
      validateId(dependency, `Dependency of ${id}`);

      if (dependency === id) {
        throw new Error(
          `Task ${id} cannot depend on itself`
        );
      }

      if (uniqueDependencies.has(dependency)) {
        throw new Error(
          `Duplicate dependency ${dependency} in ${id}`
        );
      }

      uniqueDependencies.add(dependency);
    }

    // Snapshot graph fields so callbacks cannot change scheduling.
    const dependencySnapshot = Object.freeze([
      ...uniqueDependencies
    ]);

    const taskSnapshot = Object.freeze({
      ...task,
      id,
      dependencies: dependencySnapshot
    });

    const node = {
      id,
      task: taskSnapshot,
      dependencies: dependencySnapshot,
      dependents: [],
      remaining: dependencySnapshot.length,
      outcome: null
    };

    nodes.set(id, node);
    ordered.push(node);
  }

  // Pass 2: validate references and construct reverse edges.
  for (const node of ordered) {
    for (const dependencyId of node.dependencies) {
      const dependency = nodes.get(dependencyId);

      if (!dependency) {
        throw new Error(
          `Unknown dependency ${dependencyId} in ${node.id}`
        );
      }

      dependency.dependents.push(node);
    }
  }

  // Pass 3: validate the entire graph for cycles.
  // Use separate counters to preserve scheduler state.
  const degrees = new Map();
  const queue = [];

  for (const node of ordered) {
    degrees.set(node.id, node.dependencies.length);

    if (node.dependencies.length === 0) {
      queue.push(node);
    }
  }

  const topological = [];
  let head = 0;

  while (head < queue.length) {
    const node = queue[head++];
    topological.push(node);

    for (const dependent of node.dependents) {
      const degree = degrees.get(dependent.id) - 1;

      degrees.set(dependent.id, degree);

      if (degree === 0) {
        queue.push(dependent);
      }
    }
  }

  if (topological.length !== ordered.length) {
    const unresolved = ordered
      .filter(node => degrees.get(node.id) > 0)
      .map(node => node.id);

    throw new Error(
      `Dependency cycle detected. Unresolved tasks: ${
        unresolved.join(", ")
      }`
    );
  }

  return { nodes, ordered, topological };
}

/**
 * Snapshot callback results into plain JSON-compatible data.
 * Undefined top-level results are represented as null.
 *
 * Unsupported values fail the individual task. JSON.stringify can invoke
 * getters and toJSON methods, so callback results must be trusted objects.
 */
function serializeResult(value) {
  if (value === undefined) {
    return null;
  }

  const json = JSON.stringify(value, (_key, current) => {
    const type = typeof current;

    if (
      type === "bigint" ||
      type === "function" ||
      type === "symbol" ||
      type === "undefined"
    ) {
      throw new TypeError(
        "Task result contains a non-JSON value"
      );
    }

    if (
      type === "number" &&
      !Number.isFinite(current)
    ) {
      throw new TypeError(
        "Task result contains a non-finite number"
      );
    }

    if (current !== null && type === "object") {
      const prototype = Object.getPrototypeOf(current);

      if (
        !Array.isArray(current) &&
        prototype !== Object.prototype &&
        prototype !== null
      ) {
        throw new TypeError(
          "Task result must contain plain JSON data"
        );
      }
    }

    return current;
  });

  return JSON.parse(json);
}

/**
 * Return only a serializable error description.
 * Stack traces and arbitrary error properties are excluded.
 */
function describeError(error) {
  try {
    if (error instanceof Error) {
      return {
        name:
          typeof error.name === "string"
            ? error.name
            : "Error",
        message:
          typeof error.message === "string"
            ? error.message
            : "Task execution failed"
      };
    }

    if (typeof error === "string") {
      return {
        name: "Error",
        message: error
      };
    }
  } catch {
    // Handle unusual thrown values with inaccessible properties.
  }

  return {
    name: "Error",
    message: "Task execution failed"
  };
}

function isCancellation(error, signal) {
  if (!signal?.aborted) {
    return false;
  }

  try {
    return error === signal.reason;
  } catch {
    return false;
  }
}

/**
 * Execute one task using only the injected callback.
 */
async function executeTask(node, execute, signal) {
  try {
    const value = await execute(node.task, { signal });

    return {
      id: node.id,
      status: "succeeded",
      result: serializeResult(value)
    };
  } catch (error) {
    if (isCancellation(error, signal)) {
      return {
        id: node.id,
        status: "aborted"
      };
    }

    return {
      id: node.id,
      status: "failed",
      error: describeError(error)
    };
  }
}

/**
 * Produce deterministic output in original input order.
 */
function createReport(ordered, aborted) {
  const summary = {
    total: ordered.length,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    aborted: 0
  };

  const tasks = ordered.map(node => {
    const outcome = node.outcome;
    summary[outcome.status]++;
    return outcome;
  });

  return {
    aborted,
    summary,
    tasks
  };
}

/**
 * Run a validated directed acyclic task graph.
 *
 * Scheduling rules:
 * - Default concurrency is one.
 * - Maximum concurrency is two.
 * - A task starts only after all dependencies succeed.
 * - Independent tasks continue after failures.
 * - Failed dependencies block downstream tasks.
 * - Abort prevents further scheduling.
 * - Already-running callbacks are awaited.
 *
 * Invalid input rejects before execute is called.
 */
export async function runTaskGraph({
  tasks,
  execute,
  concurrency = 1,
  signal
} = {}) {
  validateOptions(tasks, execute, concurrency, signal);

  const { nodes, ordered, topological } =
    buildGraph(tasks);

  const ready = ordered.filter(
    node => node.remaining === 0
  );

  let readyHead = 0;
  let active = 0;

  await new Promise(resolve => {
    function schedule() {
      while (
        !signal?.aborted &&
        active < concurrency &&
        readyHead < ready.length
      ) {
        const node = ready[readyHead++];

        active++;

        executeTask(node, execute, signal).then(outcome => {
          node.outcome = outcome;
          active--;

          if (outcome.status === "succeeded") {
            for (const dependent of node.dependents) {
              dependent.remaining--;

              if (dependent.remaining === 0) {
                ready.push(dependent);
              }
            }
          }

          schedule();
        });
      }

      const schedulingFinished =
        signal?.aborted || readyHead >= ready.length;

      if (active === 0 && schedulingFinished) {
        resolve();
      }
    }

    schedule();
  });

  const aborted = signal?.aborted === true;

  /*
   * Resolve unstarted tasks in topological order.
   *
   * This propagates dependency failures transitively without
   * recursion and keeps blockedBy in declared dependency order.
   *
   * Failure takes precedence when a pending task has both
   * a failed dependency and an aborted dependency.
   */
  for (const node of topological) {
    if (node.outcome !== null) {
      continue;
    }

    const blockedBy = node.dependencies.filter(id => {
      const status = nodes.get(id).outcome?.status;

      return status === "failed" || status === "skipped";
    });

    if (blockedBy.length > 0) {
      node.outcome = {
        id: node.id,
        status: "skipped",
        blockedBy
      };

      continue;
    }

    if (aborted) {
      node.outcome = {
        id: node.id,
        status: "aborted"
      };

      continue;
    }

    // Indicates an internal scheduling invariant violation.
    throw new Error(
      `Scheduler left task unresolved: ${node.id}`
    );
  }

  return createReport(ordered, aborted);
}
