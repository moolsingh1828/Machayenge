const validStatuses = new Set(["pending", "active", "done", "blocked"]);

export function summarizeSprint(statuses) {
  if (!Array.isArray(statuses)) throw new TypeError("Expected an array of sprint statuses.");

  const total = statuses.length;
  const counts = { pending: 0, active: 0, done: 0, blocked: 0 };
  for (let i = 0; i < total; i++) {
    if (!Object.hasOwn(statuses, i)) throw new TypeError(`Missing status at index ${i}.`);
    const status = statuses[i];
    if (!validStatuses.has(status)) throw new TypeError(`Invalid status at index ${i}.`);
    counts[status]++;
  }
  return { total, ...counts, complete: total > 0 && counts.done === total };
}
