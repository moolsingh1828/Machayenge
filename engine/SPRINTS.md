# Machayenge project engine

## Build with two independently hosted agents

Open [Two-host project build](https://github.com/moolsingh1828/Machayenge/actions/workflows/team.yml), choose **Run workflow** on main and enter a public goal. An example is “Build an expense tracker with amount in INR, date, category Food or Travel, and a sum.” No external model account is needed. Both jobs consume GitHub Actions runner time and download model weights.

1. The first GitHub runner uses Qwen2.5-Coder 3B on Ollama to produce a plan and a field schema.
2. The second GitHub runner reads the completed design. SmolLM2 1.7B on llama.cpp writes the form labels and configures the summary calculation.
3. The integration engine validates both outputs, assembles the SQLite app and checks it against an isolated test database. Download **team-app** only from a passing run. Extract the ZIP and start it with **Start.cmd** on Windows with Node.js 24. The **team-reports** archive contains the assignments and test results.

Manual runs store shared records under `.agents/projects/RUN-ATTEMPT` on the public `agents/shared` branch. Never include private data. The benchmark triggered by a change to `engine/team.acceptance.json` uses the GitHub Actions **handoff** artifact instead. For a new attempt, rerun all jobs together so both use the same run directory. A failed service blocks delivery. No other provider is substituted.

## Build a database app

Open [Build a SQLite app](https://github.com/moolsingh1828/Machayenge/actions/workflows/database.yml), choose **Run workflow** on main and enter a public goal such as “Track expenses with amount in INR, date and category Food or Travel. Show the sum of amounts.” This runs two Qwen models on a GitHub runner. The plan, assignments, field definitions, text, aggregate and test report are public on agents/shared. Do not include confidential information.

Download **sqlite-app** after the run passes. Extract all the files, open the delivery folder and double-click **Start.cmd** on Windows with Node.js 24 installed. Open the address printed in the terminal. Keep the terminal open while using the app. On other platforms run `node server.mjs` in the delivery folder. No agent, API key or npm install is required to use the result.

The generated app supports one table with two to eight required fields, search, one count or sum, and adding, changing and deleting records. The model defines the field schema, labels and metric. The engine supplies the form, loopback HTTP server, CRUD routes and SQLite storage. The app has no accounts or remote access. Keep records.sqlite private and back it up while the app is stopped.

## Build a text or number utility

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
| 7. Architecture | Select file names, labels and links from the goal. Each feature takes the original string or the output of one previous operation. Multi-input utilities and general application architectures remain future work. |
| 8. Frontend | Generate a validated form, result table and metric from the model-produced specification. |
| 9. Backend | Serve the form and provide create, list, update and delete operations at /api/records with stale-edit rejection. |
| 10. Database | Create SQLite columns from the field list. Verify that records survive restart. Test in a temporary folder so the delivery starts empty. |
| 11. Multiple services | Transfer the verified design between two runners using distinct inference engines and models. |

A change to engine/chain.acceptance.json on main starts a regression run. The agents receive only the goal. The coordinator chooses tasks and the engine selects independent checks or requests them from the second model. Expected final values are checked separately. Regression runs use a temporary shared folder and upload it as integration-report to avoid writing benchmark data to the public project branch. Manual GitHub builds use agents/shared. Model-generated checks can be wrong, so review them. Function checks do not verify browser rendering.

## Run locally

Use Node.js 24, Docker with Linux containers and Ollama. Install qwen2.5-coder:3b and qwen2.5-coder:1.5b. Pull node:24-alpine in Docker before running the engine. Local runs use a private directory under builds or runs instead of the shared branch. On Windows double-click engine\Project.cmd to let the local model select a tracker, utility or SQLite app. This is a command-line launcher. Docker is needed only for utilities. For a specific utility use engine\Utility.cmd, or run the following from the repository root.

```
node --test engine/*.test.mjs
node engine/project.mjs "Build a single-table task tracker with title and status. Count tasks."
node engine/fullstack.mjs "Track inventory by name and quantity and sum the quantities."
node engine/factory.mjs "Show uppercase and lowercase versions of one input"
```

Read report.json and the memory folder if a build stops. When an agent fails, other independent tasks may still finish. A new run gets a separate directory.
