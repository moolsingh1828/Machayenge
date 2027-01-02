# Build a tracker from one goal

Supported projects are single-table, browser-local trackers. Specify two to eight required fields using text, date, number or choice, and one sum or count. Each delivered app includes add, edit, delete, search and local storage. It has no server, accounts or shared database.

On Windows, extract the repository ZIP, start Ollama with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed, and double-click Build.cmd with Node 22+ available. Enter your requirement. No shell commands are taken from the goal. On any platform run:

```
node engine/run.mjs "Track expense amount in INR, category and date. Sum the amounts."
```

Use the printed delivery/index.html path. Reuse the same browser and file location for stored data. The run directory contains the request, assignments, plan, worker outputs, retry feedback and validation report. Keep it private for sensitive requirements. Local builds use one model at a time by default. AGENT_PARALLEL=2 permits two independent requests.

The coordinator delegates field design, interface copy and the metric to two local model roles. Assignments and dependencies are fixed for this app family. Each worker reads its dependencies from the run folder. The integration step assembles validated data with a trusted app implementation. Generated model text is never evaluated as code. A failed dependency or validation blocks delivery. Successful checks cover behavior, not every possible interpretation of a requirement.

Run offline tests with node --test engine/run.test.mjs. Tests supply simulated model responses.
