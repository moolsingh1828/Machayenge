# R6 · GitHub task queue

Edit [queue.json](../.agents/r6/queue.json) on agents/shared. A push runs tests, then starts a Node worker process on GitHub Actions. Keep the queue cumulative while tasks are pending. Each run scans the whole snapshot, with at most 12 tasks. Give changed work a fresh ID. To add a summary and a dependent review, append these objects inside the array.

```json
[
  {"id":"sprint-002","kind":"summary","statuses":["done","pending"]},
  {"id":"review-002","kind":"review","needs":"sprint-002"}
]
```

A and B compete through concurrent GitHub file creation. The worker uses the winning label for the summary. C waits for the stored summary and reports how many tasks remain and whether to unblock work. Inspect [records](../.agents/r6/records) for each claim and result. The workflow writes only these records using its temporary contents-write token. It runs on pushes to the shared and R6 staging branches affecting the queue, worker code or workflow. Record commits alone do not trigger it.

If interrupted, rerun the Actions job. A matching claim can resume, and a matching result requires no write. Conflicting records stop processing. Earlier completed tasks remain saved. Queue entries cannot supply commands or file destinations. Restrict branch write access to trusted collaborators because workflow and worker source changes can affect the token.

These labels share a process and account. They exercise task coordination with fixed operations. No external AI session starts here. The queue has no timer or automatic retry after a failed workflow.

Run locally with Node 22 or later. The tests use an in-memory store and require no token.

```sh
node --test report/summary.test.mjs r6/queue.test.mjs
```
