# Machayenge project engine

## Start an online build

1. Open [Build a multi-file utility](https://github.com/moolsingh1828/Machayenge/actions/workflows/assemble.yml) and choose **Run workflow** on main.
2. Enter one public goal. For example, “First trim the text. Using the trimmed text, show uppercase and lowercase versions.” Do not include secrets. The project description, tests, generated expressions and results are public on agents/shared.
3. Open the run. After all checks pass, download **app**, extract the ZIP and open index.html with its JavaScript files beside it. No server is required. GitHub sign-in and repository write access are needed to start a run. The workflow consumes GitHub Actions runner time.

The utility engine supports two to five independent or linked expressions over one string, including conversions, simple arithmetic and text transformations. It cannot generate a backend, logins or a database. For a form-based record manager, use [Build a tracker](https://github.com/moolsingh1828/Machayenge/actions/workflows/project.yml).

## Sprints

| Sprint | Acceptance criterion |
| --- | --- |
| 1. Coordinator | Turn the requirement into distinct file assignments. Reject duplicate names before assigning work. |
| 2. Execution | Schedule up to two feature tasks at a time. Use independent examples for known operations and a second model for other cases. Retry invalid output up to three attempts. |
| 3. Shared memory | Write the plan, test cases, results and report as new JSON records in .agents/projects/RUN-ATTEMPT on agents/shared. Read back records before integration. |
| 4. Integration | Run each feature and the combined set in isolated containers. Withhold delivery on failures. Bundle the passing JavaScript files with a static HTML shell. |
| 5. Dependencies | Run each task after its parent succeeds. Pass on its verified result through shared records. Block dependents of failed tasks. |
| 6. Repair | Return failing examples to the author for up to three attempts. Preserve the tester’s original examples and stop delivery on unresolved failures. |
| 7. Architecture | Select file names, labels and links from the goal. Each feature takes the original string or the output of one previous operation. Multiple inputs and general application architectures remain future work. |

A change to engine/chain.acceptance.json on main starts a regression run. The agents receive only the goal. The coordinator chooses tasks and the engine selects independent checks or requests them from the second model. Expected final values are checked separately. Regression runs use a temporary shared folder and upload it as integration-report to avoid writing benchmark data to the public project branch. Manual GitHub builds use agents/shared. Model-generated checks can be wrong, so review them. Function checks do not verify browser rendering.

## Run locally

Use Node 22 or later, Docker with Linux containers and Ollama. Install qwen2.5-coder:3b and qwen2.5-coder:1.5b. Pull node:24-alpine in Docker before running the engine. Local runs use a private directory under builds instead of the shared branch. On Windows double-click engine\Project.cmd to let the local model select a tracker or utility. This is a command-line launcher. Docker is needed only for utilities. For a specific utility use engine\Utility.cmd, or run the following from the repository root.

```
node --test engine/*.test.mjs
node engine/project.mjs "Build a single-table task tracker with title and status. Count tasks."
node engine/factory.mjs "Show uppercase and lowercase versions of one input"
```

Read report.json and the memory folder if a build stops. When an agent fails, other independent tasks may still finish. A new run gets a separate directory.
