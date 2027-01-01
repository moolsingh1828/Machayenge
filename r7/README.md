# R7 · AI handoff

Open the [monitor](https://machayenge.moolsinghmsimsi.workers.dev/r7) and prepare a short public coding task. Review the generated JSON before committing it to [.agents/r7/queue.json](../.agents/r7/queue.json) on agents/shared. Keep unfinished tasks. Use a fresh lowercase ID for each change. A queue holds up to five tasks, with at most 1200 characters each. No secrets, private data or sensitive code.

GitHub Actions serializes runs by branch. An isolated Ollama container on the hosted runner loads two open models. The Node coordinator sends only the task to Qwen2.5 Coder 1.5B, writes the answer to records/<id>.author.json, then rereads that file from GitHub. Qwen2.5 3B gets the original task and the published draft. Its reviewer record includes the source text for comparison. The GitHub token stays in the coordinator process. The Ollama container receives neither the checkout nor the token.

Already completed records are reused. After an interruption, rerun the workflow to resume. A conflicting task ID or truncated response fails the run. Inspect Actions for errors. A new push replaces a pending run, so keep the queue cumulative. Only trusted collaborators should be able to edit workflows and code. Results are public, untrusted proposals. No generated code is run or merged. A review does not guarantee correctness.

This is a separate AI queue alongside R6. Both models share one hosted machine and operate in sequence. No paid model API or desktop process is used. Cold starts download the models and consume runner time.

Run the offline tests with Node 22 or newer.

```sh
node --test r7/agents.test.mjs
```
