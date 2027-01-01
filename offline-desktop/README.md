# Machayenge R8 · Offline review desk

Open Machayenge-R8.html in a modern browser. No installation, server, model, internet connection or token is needed. The starting example reproduces the R7 handoff from GitHub run 53132596370.

Choose Open R7 files and select both JSON files for one task from .agents/r7/records in your local copy of agents/shared. The example folder also has a pair to practice with. The records must agree on the task and the exact draft. Different run IDs are allowed for resumed reviews. File contents are untrusted text. Matching content does not authenticate the records.

Review the warnings, choose a decision, explain it and save the JSON locally. R8 blocks acceptance when it flags a warning. Request revision and import a new pair to review corrected work. A decision creates no external notification or change to the source files.

## Coverage

The checker recognizes prompts using phrases like “counts only exact lowercase 'blocked' strings” and simple calls with literal string arrays followed by Expected Output and an integer. It counts matches directly from the examples. Case conversion language is flagged conservatively, including some legitimate discussion. Other wording and complex inputs may be missed. Always review the actual code manually. R8 never executes generated code.

## Optional Node 22+ commands

From the extracted folder, use these commands to inspect, test or rebuild the offline file.

```sh
node review.mjs example/count-blocked-001.author.json example/count-blocked-001.reviewer.json
node --test check.test.mjs
node build.mjs
```

The command line returns 2 for warnings (expected for the example), 1 for invalid input and 0 for a pair ready for human review. No exit code grants approval.
