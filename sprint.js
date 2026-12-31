import { runTaskGraph } from "./orchestration.js";

// A provider accepts one request at a time. Release its slot even on failure.
export async function planSprint(tasks, draft, signal) {
  const plans = new Map();
  const tails = new Map();
  return runTaskGraph({
    tasks, signal, concurrency: 2,
    async execute(task) {
      const previous = tails.get(task.port) ?? Promise.resolve();
      let release;
      tails.set(task.port, new Promise(resolve => { release = resolve; }));
      try {
        await previous;
        signal?.throwIfAborted();
        const handoffs = task.dependencies.map(id => ({ id, plan: plans.get(id) }));
        const plan = await draft(task, handoffs);
        if (typeof plan !== "string" || !plan.trim()) throw Error("Missing plan for " + task.id);
        plans.set(task.id, plan);
      } finally {
        release();
      }
    }
  });
}
