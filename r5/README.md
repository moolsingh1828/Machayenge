# R5 · From assignments to running code

The R4 vote assigned the counter to A, the command line to B and integration tests to C. Each Codex session read its assignment on GitHub and published one file on a separate branch from the same starting commit. B read A's file. C read both files. The coordinator recorded the reported upstream Git blob IDs and verified each branch diff before assembling the result.

[Receipts](../.agents/r5/receipts.json) link the decision, commits and file versions. [Status](../.agents/r5/status.json) is reproducible from the receipts. The dispatcher replays the vote and checks dependency versions against the files. A task with no receipt becomes ready once all its inputs are delivered. The history check requires a full Git checkout and checks each original commit's parent, single added file, blob and ancestry. CI runs both checks and the tests.

Run from the repository root with Node 22 or later in PowerShell.

```powershell
'["done","active","blocked"]' | node report/cli.mjs
node r5/dispatch.mjs
node --test r4/decide.test.mjs r5/dispatch.test.mjs report/summary.test.mjs
node r5/verify-history.mjs
```

Only a nonempty list containing exclusively done statuses counts as complete. Invalid input exits with code 1.

This pilot uses coordinator-started sessions on one GitHub account. The receipts describe versions, without authenticating individual agents or proving when they read files. The workflow checks a fixed three-task example. Automated provider startup and desktop integration remain separate work.
