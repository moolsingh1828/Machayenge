# WinWin Dev Controller 2.1

A static sprint planner for ChatGPT, Claude, Gemini, Antigravity and Devin. A separate local mode adds Git snapshots and patch checks. Browser planning runs in plain JavaScript, with no model calls or API keys.

![Sprint planner with suggested owners](overview.webp)

## Windows installer · Sprint 10

The **Windows installer** GitHub Actions workflow builds a per-user x64 test installer on Windows. Open the successful run for the reviewed commit and download **Machayenge-windows-x64** from Artifacts while it is available (14 days). Extract the ZIP. Compare the output of `Get-FileHash .\Machayenge-2.1.0-windows-x64.exe -Algorithm SHA256` with the accompanying `.sha256` file and the build log. This checks integrity. The installer is unsigned, so verify its source before running it and follow your organization's security policy.

- Close Studio and save your work first. Run the installer on Windows 10 or 11 x64. It installs under `%LOCALAPPDATA%\Programs\Machayenge` by default and adds a Start menu shortcut. The desktop shortcut is optional.
- Launch **Machayenge** from Start. Electron and Node are bundled. No separate Node or npm installation is needed. Model features still require your own local model server. GitHub publishing requires Git and authenticated GitHub CLI.
- To update, close the application and run the newer installer. Remove it through **Settings → Apps → Installed apps**. Keep a backup of private reviews. Uninstall leaves `%USERPROFILE%\.machayenge`, profile data and project folders intact.
- To build locally, use Windows x64, the official Node 24 x64 distribution with its LICENSE, npm and Inno Setup 6.3+ in its default location. Run `npm ci` and `npm run build:windows`. Outputs appear in `dist/`. Use a clean checkout and freshly installed dependencies. CI tests silent install, reinstall, startup, task preview, shutdown and uninstall in a disposable account. The verification script is for clean CI runners only.

## Local studio

With Node 22.12+ installed, double-click **Studio.cmd** on Windows or run `node studio.js` and open the printed local address. Keep the terminal open. Ctrl+C stops the server.

1. Enter one requirement or import the Markdown file from **Export approved**. Preview works without an AI model.
2. Start Ollama with a downloaded model and click **Refresh models**. The studio checks OpenAI-compatible servers on 127.0.0.1 ports 11434 and 1234 using /v1/models. Only use servers and models you trust with the full brief. Local servers may forward requests.
3. Check the model beside each task. An exact model ID matching the assignee is preferred, otherwise the first available model is selected. Planner labels do not connect to vendor accounts.
4. Click **Generate plans**. Separate servers can run in parallel. Each server processes one brief at a time. Review the plans and suggested tests on screen. Generated text is never executed.
5. Repeat to retry failures. The studio reuses matching drafts saved under `%USERPROFILE%\.machayenge\reviews`. Keep these JSON files private. They contain complete briefs. Move a draft out of that directory to regenerate it.

### Sprint 9 · Cloudflare staging

Deployment targets the separate public **machayenge-staging** Worker on workers.dev. It never modifies the production Worker or reads production routes and bindings. Use a dedicated staging account with workers.dev enabled and reserve this Worker name for Machayenge.

1. Use Node 24 for deployment tooling. Run `npm ci --prefix deployment` to install locked Wrangler dependencies separately from Electron. Commit the intended changes, run `npm test`, then run `npm run deploy -- check`. The staging preflight workflow runs these checks on pull requests without deployment credentials.
2. Review the commit and manifest. The dry run reads Git blobs from HEAD, ignoring uncommitted edits. Only the four regular files in `site/` are eligible. Review them for private data before publishing. The approval digest covers the commit, staging configuration and file hashes. It identifies the reviewed snapshot and is not a password.
3. For an authorized upload, provide `CLOUDFLARE_ACCOUNT_ID` and a scoped `CLOUDFLARE_API_TOKEN` with Workers Scripts write access through your secure environment. Keep credentials out of the repository, command arguments and test jobs. Confirm the account separately. Run `npm run deploy -- stage APPROVAL` with the exact digest from your local check. The command repeats the dry run, publishes to staging, then verifies the bytes at `/`, `/v3`, `/allocator.js` and `/github.js` up to three times.
4. Check `~/.machayenge/staging.jsonl` for attempted and verified releases. An upload can succeed even when verification fails. Check Cloudflare before retrying. To restore a known good snapshot, run `npm run deploy -- review-rollback FULL_COMMIT_SHA` using a verified ancestor in your local history. Inspect the manifest, then run `npm run deploy -- rollback FULL_COMMIT_SHA APPROVAL`. This republishes the old public assets using the current staging configuration and leaves Git history unchanged.

### Sprint 8 · Electron desktop

Use Node.js 22.12+ with npm. In the checkout root run `npm ci`, then `npm run desktop`. On Windows, you can also double-click **Desktop.cmd** after installation. First launch downloads the pinned Electron runtime if needed. Allow access to the npm registry and official Electron releases. A graphical desktop and working Chromium sandbox are required. The existing **Studio.cmd** and `node studio.js` browser workflow still work without Electron.

- Use **Studio → Choose testing folder** (Ctrl+O) or **Choose GitHub checkout** to fill in a project path. Selecting a directory does not scan files, run tests or upload changes. Review and approve each action in Studio.
- A second launch focuses the existing window. Published GitHub branch and PR links open in your default browser. Other external navigation, popups and permission requests are blocked.
- Save checkpoints and finish active operations before quitting. Closing the window stops accepting new requests. Active backend operations can finish after the window closes. The desktop shares the local Studio review directory and history. Unsaved page state is temporary.
- Desktop runs Studio on a random loopback port in a separate Node process. The isolated renderer cannot call Node directly. Approved tests still run with your user privileges. Only use trusted checkouts.
- Run `npm test` for the Node suite. With a graphical session, run `npm run desktop:smoke` to check a real Electron window, renderer isolation and offline task preview. No model is required.

### Sprint 7 · GitHub automation

1. Install Git and GitHub CLI (`gh`) on PATH. Authenticate with `gh auth login` for GitHub.com and verify `gh auth status`. Use an account with contents and pull request write access. Never paste credentials into Studio.
2. In a trusted checkout with a plain GitHub HTTPS or SSH origin, start from an up-to-date base branch. Stage only reviewed files with Git. Run tests and check `git diff --cached`. Unstaged edits and untracked files are excluded.
3. In **GitHub automation**, enter the absolute checkout root, a fresh branch such as `feature/cart`, title and description. Preview checks the local index without contacting GitHub. Inspect the destination, base commit, diff and complete files. Secret detection is heuristic. Hidden paths, links, submodules and binary changes are unsupported. Limit each submission to 50 changes and 256 KiB of new file contents.
4. **Publish new branch** requires confirmation. Studio checks the remote base against local HEAD and rechecks the index. It uploads complete changed blobs through the GitHub API, verifies the resulting Git tree ID, then creates a commit and a new remote ref. Publishing can trigger CI. It never updates existing refs, switches branches or clears the index.
5. Review the branch and confirm **Open draft pull request** separately. Studio rechecks both tips before submitting. There is no merge action. Other writers can still race these checks. After an error or restart, inspect GitHub before retrying. Uploaded objects can remain even if ref creation fails. For an already published branch, finish the PR on GitHub.

### Sprint 6 · Testing and debugging

**Use only trusted, stable projects.** Read the test and everything it loads first, including generated code. Tests run with your account permissions and can access files, the network and other processes. Command restrictions, a minimal environment and time limits do not sandbox a project. Keep a separate backup and use one studio instance per project.

1. Open **Testing & debugging** and enter an absolute project directory. **Find tests & history** scans the first 500 indexed files. Use simple filenames with letters, digits, underscores, dots and hyphens. Choose one `.test` or `.spec` file ending in `.js`, `.mjs` or `.cjs`. Hidden paths, linked files and protected names are excluded.
2. Confirm the displayed command. The studio launches its own Node executable directly with fixed test options. No shell, package scripts or custom flags are accepted. Tests have a 30-second default timeout and the runner has a 45-second limit and 512 KiB per output stream. Descendants may outlive the runner. Check the exit status, counts, duration and inferred failure category. Zero passing tests never counts as success.
3. For a failure, refresh models and choose a trusted local Ollama model on port 11434. A small quantized model such as `qwen2.5-coder:3b` is a starting point for CPU use. Preview one existing non-test JavaScript source (UTF-8, up to 32 KiB). Remove secrets first. Detection is incomplete. **Request repair** sends the approved source and failure summary including numeric trace positions. Raw logs, test names and project paths are omitted. The limited context can lead to incorrect suggestions.
4. Review the explanation, original and full replacement. Every model request counts toward the three attempts per run, including malformed answers. Reload history after errors. Applying a proposal replaces that one file after a separate confirmation. It never starts a test. **Retest** requires another confirmation and retains the attempt count. Starting a new run creates independent history.
5. Reopen a run from **Run history** after restarting. Roll back the most recent applied change first. Apply and rollback refuse unexpected content changes. Replacing a file may change filesystem metadata. Keep the tree stable because concurrent junction changes can race path checks.

Run records in `~/.machayenge/reviews/tests-*.json` contain results, event timestamps, proposals and original source for rollback. Keep them private. Removing a record also removes its backups. If interrupted between file replacement and history update, compare the file with the saved proposal and recover manually. The hosted board has no testing endpoints.


### Sprint 5 · Combined project review

1. Generate assigned files for the entire sprint. When all tasks succeed, **Combined project review** lists each proposed file with its task ID and full source. Incomplete batches keep individual previews. Resolve the failed tasks and retry to include them.
2. Check the relative imports. The studio scans proposed JS and TS text for common literal imports, re-exports and require calls. It marks exact matches with the owning task. Review warnings about case mismatches, references outside the project and paths absent from the batch. This advisory scan stops at 500 references. It can miss imports or flag text in comments. It does not inspect existing file contents, check exports, resolve bundler aliases or run code.
3. Enter one existing project folder. Select **Check all paths**. If a target exists, choose a different folder or update the owning task's assigned path and any plans referencing it, then regenerate. Existing files are preserved. A blocked path prevents the combined write. If warnings remain, verify them before checking the acknowledgement.
4. Choose **Apply reviewed batch** and confirm the destination and file count. The studio rechecks the saved proposals and destination before creating any files. A new preview, another batch, an individual apply or a studio restart invalidates the combined review. Recheck the folder after a failed approval.
5. Files are created individually using exclusive creation. Keep the folder stable while applying. A filesystem error during writing can leave partial results. Review the reported paths before retrying. The studio does not delete or overwrite existing work. Test the resulting project separately.

### Sprint 4 · Generate code for multiple tasks

1. Import a sprint, choose models and dependencies, then generate and review each plan. For parallel work, choose models on two different local servers. One server processes one request at a time.
2. Enter **Assigned files** on every task. Use exact, new project-relative paths, one per line. For example, give WW-001 `src/cart.js` and WW-002 `test/cart.test.js`. Link WW-002 to WW-001 if it needs the first task to succeed. File assignments survive checkpoint saves.
3. Choose **Generate assigned files** and confirm after review. The studio checks all assignments before calling a model. It rejects duplicate names across the batch, case aliases, file/folder collisions, protected paths and traversal. The batch accepts up to 20 tasks with 1–20 paths each. Use forward slashes and simple ASCII filenames. The request limit is 512,000 characters.
4. Review the returned proposals. Each must contain every assigned path exactly once with no extras. A failure blocks dependent tasks. Independent tasks continue. Retry to reuse successful matching proposals. Stopping the batch stops scheduling after disconnect, but active requests can finish and save private results.
5. Use the combined review above or check and approve proposals separately. Generation alone does not write project files or execute generated code.

Ownership applies within one batch. It does not reserve files against other applications or studio processes. Changing an assignment clears the displayed proposals. Clear all assignments to re-enable individual multi-file proposals. Model inputs include the reviewed plan, that task's assigned paths, approved shared code, decisions and direct handoff messages. Generated files are kept for review and are not automatically forwarded to other models.

### Sprint 3 · Messages, decisions and local checkpoints

1. Preview a task or import a sprint. Enter a project name and any decisions that should guide all models. Link tasks under **Choose upstream plans**. Each task can send a short handoff to its direct dependents. A model can suggest one by ending its answer with a single HANDOFF line. Older saved drafts may need a manually entered message.
2. Review outgoing messages. Select **Allow decisions and task messages** to include them in generation, including messages generated during that run. Leave it unchecked to pause tasks that need those fields. Review, allow and generate again to resume. Selected upstream plans still follow the existing dependency rules. Answers may repeat upstream material. Use trusted models.
3. Select **Save checkpoint** before leaving. Each explicit save creates a new local version with briefs, dependencies, model choices, plans, handoffs and decisions. Save after editing to preserve changes. A checkpoint holds up to 100 tasks and must fit within the studio request limit of 512,000 characters. Change decisions before drafting because changing them invalidates existing plans.
4. After restarting the studio, expand **Resume a saved sprint**, list checkpoints, select one and open it. If source was attached, reselect the same files in the same order under **Original source files**. The content fingerprint must match. Opening does not generate anything. Review restored plans, reapprove sharing where needed and select **Generate plans** to run unfinished tasks. If a model is offline, refresh after starting it or choose another model. Replacing a model clears affected plans.

Checkpoints are plain JSON files named memory-*.json in the private reviews directory. Keep this folder private. Plans and notes can contain sensitive text. Raw file attachments, target folders, generated file proposals, approvals and active model requests are excluded. Code drafts and proposals retain their existing separate caches. Checkpoints are local to the machine and are never uploaded by the hosted board.

### Sprint 2 · Share repository code

1. Preview a requirement or import a sprint. Under **Shared code**, choose up to eight UTF-8 source files (32 KiB total) from your project. Use unique filenames. Select all desired files together because a new selection replaces the previous one.
2. Check the full preview for private data and secrets. The filename and content checks catch only some sensitive files. Only approve if every selected provider may receive all of the code. Local servers may forward prompts.
3. Check **Share this snapshot** and generate plans. Every selected task receives the same filenames and contents. Code drafts and multi-file proposals also use this snapshot. Existing plan and proposal approvals still apply.
4. After editing files on disk, reselect them to refresh. Changing or clearing the snapshot resets on-screen drafts and edits after confirmation. A new preview or reload clears the selection. Changing models requires renewed consent. Unchecking consent stops new source submissions, but does not erase material already shared.

The file picker reads only the selected copies in your browser. Full local paths and sibling files are excluded. The studio does not save the raw snapshot as a separate file. Saved responses, edited plans and downstream handoffs can contain copied code. Cache keys include the snapshot. Inventory remains a separate metadata-only action. This feature is limited to the local studio.

### Sprint 1 · Coordinate plans in the local studio

Import an approved sprint with several tasks. Under **Choose upstream plans**, select the tasks whose plans each model should receive. Leave all boxes clear for independent work. Select **Generate plans**. Cycles stop the run before model calls. Up to two tasks run at once, with one request per provider. A failed task blocks its dependents. **Stop after active requests** lets in-flight requests finish. Generate again to resume.

The selected model receives the direct upstream plan text, including manual edits, automatically during generation. Only connect tasks if you trust the receiving provider with that information. Avoid secrets. Shared plans are limited to 48,000 serialized characters. Generated answers may repeat shared information. No project files are read for handoffs. Review each plan before requesting code.

Changing a dependency, model or upstream draft clears affected downstream drafts in the page, including unsaved edits. Copy edits first. Dependency choices last until you replace the preview or reload. Saved plans are reused only with matching input context.

### Draft one JavaScript file

Edit the plan in the review box. Specify one module, its inputs, exports and tests. Enter a simple filename such as `validateLogin.js` and click **Approve plan and draft file**. The selected model receives your edited plan, filename and original brief. It receives only the repository code you select and approve. The studio checks ES module syntax with Node, stores successful drafts as JSON alongside the original plan, and offers a manual download. Review and test the source before using it. Syntax checks do not verify correctness or security.

The original plan remains unchanged. Keep a copy of edits before refreshing. Repeat a request with the same plan, model, task and filename to reuse its code draft. JSX and TypeScript are currently unsupported.

### Propose files for a local project

After reviewing a plan, choose **Generate multi-file proposal**. The selected localhost model receives the requirement and edited plan. The proposal is saved privately under `%USERPROFILE%\.machayenge\reviews`. The studio displays every returned path and complete file content as text. Generated HTML is shown as inert text. No proposal file is executed.

Enter the absolute path of a separate existing project folder, choose **Check target folder**, and review every result. UNC and Windows device-namespace roots are refused. A drive letter can still refer to a mapped network share, and the studio does not verify the backing drive type. The check is read-only. To apply, choose **Apply reviewed files** and confirm the browser prompt. The server binds inspection to a fingerprint of the displayed proposal and the canonical target directory, then checks both again before writing. New parent folders can be created, while exclusive file creation refuses existing destinations.

Paths must be relative and use forward slashes. Traversal, absolute paths, Windows device names, duplicate or conflicting paths, symlinks and junctions are blocked. Protected paths include `.git`, `node_modules`, `.machayenge`, `.ssh`, `.aws`, `.gnupg`, `.env*`, credential and secret files, and private-key files. Any existing target is blocked, including project configuration. The target path and project files are not sent to the model. The apply step does not run code or tests. Use only a trusted localhost model and review each file before approval.

**Request file inventory (up to 200)** explicitly calls the existing `repository-index.js` metadata scanner for the selected project. It displays only excluded-filtered relative paths and byte sizes. No file contents are read for the inventory, and it is never included in model prompts or sent to the hosted planner. Use a stable project directory while requesting it. Directory changes and permission errors are reported without a partial inventory. Truncation is shown when the 200-file or traversal safety bound is reached.

The server rechecks paths and uses exclusive creation, though portable Node path operations cannot make every parent-directory check atomic with file creation. A concurrent process changing the target tree could race the symlink checks and redirect a new file. Avoid applying while another process is changing that folder. If a filesystem error happens after creation starts, the studio reports paths created so far and leaves them for manual review and cleanup.

This local tool has a separate cache from the command-line runner. It does not update the hosted board, verify dashboard approval or publish results. Project changes happen only through the reviewed local apply step above.

## Check a login validator on Windows

This optional command checks 17 examples for three named exports in a standalone JavaScript module. The example contract requires an email with a dotted domain and a nonblank password of at least eight characters. Run from the Machayenge folder.

```cmd
node check-login.js --reviewed examples\validateLogin.mjs
```

Only use --reviewed after reading and trusting the entire module. The checker executes the file with your user privileges. A separate process and timeout do not sandbox code. Never run an unreviewed model response.

For a trusted download, replace the path as needed. The second command requests a repair only when tests fail. It shares the entire module and failed examples with the selected Ollama model. Use a trusted local model with no secrets in the file.

```cmd
node check-login.js --reviewed "%USERPROFILE%\Downloads\validateLogin.js"
node check-login.js --reviewed "%USERPROFILE%\Downloads\validateLogin.js" --repair qwen2.5-coder:3b
```

Inspect the new .fixed.mjs file next to the input. It is syntax checked only. To retest after review, run the first command with the new filename. Exit codes are 0 for all passing, 1 for failed tests even if a repair was drafted, and 2 for a checker or model error. The checker never overwrites the input or an existing repair.

## Local sprint runner (optional)

Use **Export approved → Download .md** and review the file. Keep it outside your checkout. From the controller directory, preview the queue with Node 22.12 or later.

```powershell
$file = "$HOME\Downloads\WinWin-sprint-1.md"
node runner.js $file
```

Preview works offline without a model. To generate implementation plans and test suggestions, start a trusted local OpenAI-compatible chat server on 127.0.0.1 port 11434. Select an installed local model and verify the server does not forward requests externally. Replace MODEL with its exact name.

```powershell
node runner.js $file --run MODEL
```

This sends each section sequentially to the same model. Assignee names are labels. The runner trusts the file you select and cannot verify dashboard approval. It saves private briefs and unverified responses in review.json files inside a .results folder beside the export. It never executes responses, changes board status or applies patches.

Repeat the command to retry failed tasks. Completed drafts are reused for identical briefs, instructions and model names. To regenerate a draft, move its review.json elsewhere. After an interrupted run, remove the reported running folder only after confirming the previous process has stopped.


## Deploy the planner

Choose the **main** branch of [Machayenge](https://github.com/moolsingh1828/Machayenge), a static site with no framework, no build command and **site** as the publish directory relative to repository root. If your host requires a build command, use `node --version`. A manual upload needs only the contents of `site/`. Publish all four public files including `github.js` and `v3.html`. No environment variables are needed. Never publish the generated `local/` directory or a Git snapshot.

Open the deployment in a desktop or mobile browser. Each browser profile and origin stores an independent board. Hosting serves the same application to multiple visitors. It does not synchronize task changes or quotas between them. Keep one editing tab open. Use Reports to back up your board regularly.

## Coordinate work with WinWin

1. Choose **Sync WinWin** to read the public studio and compiler branches, watched file paths and recent GitHub issues and pull requests. The banner distinguishes bundled reference data from a live sync. No credentials or local task data are sent. A first sync uses up to five public API reads, then three if branch heads are unchanged. If a branch lookup fails the previous snapshot is retained. A partial activity failure is reported separately.
2. Existing boards can use **Connect starter tasks** to link matching Ready starter briefs after review. Edited or active tasks are left alone. Under **GitHub sync**, inspect path-based suggestions and open issues. New task opens an editable draft. Confirm branches and scope before assigning. These checks cannot tell whether a feature already exists elsewhere.
3. A changed branch blocks linked handoffs until you review the GitHub comparison and confirm the new commit. If a target file now exists, inspect it and retire the task or create a separate follow-up. A GitHub issue being closed never marks a task complete automatically.
4. Once assigned, download a per-assistant brief. It includes the branch, exact commit, allowed files and reference links. **Include public references** fetches selected GitHub blobs only when clicked. Large reference files are excerpted. Read the result before sharing. The combined export includes links only.
5. Under **GitHub sync → Details**, use the GitHub issue draft link to coordinate in public. It sends only the standard project brief to GitHub when you open the link. Review and submit it yourself. Keep the [ww:...] tag to match future activity. No private instructions are prefilled. Assistant messages, GitHub edits and board status changes remain manual.

The hosted planner syncs public project information on demand. It never mirrors private browser state or communicates directly with AI accounts. Offline Git snapshots retain a restrictive network policy. Transferred GitHub tasks require the correct matching checkout and base before export.

## First sprint

1. Open **Team settings**. Set each assistant’s available tools, quota remaining, concurrent task limit, and skill ratings. Initial values are estimates, including 100% remaining quota and one slot per assistant.
2. **Sprint planner** includes 12 proposed WinWin tasks across three sprints. The first five tasks use a bundled WinWin snapshot. Additional sprints are suggested templates. Edit paths and acceptance criteria as needed. New task titles suggest a skill and tool using keyword rules. You can change both.
3. Click a score to see all five candidates, exclusions and factor contributions. **Review plan** shows the batch before approval. Leave a task on Auto to request a suggestion. Saving a specific owner manually is an override.
4. Approve the plan. Click the download icon beside an assignment to review, copy or save one prompt. **Export approved** creates a Markdown file with eligible assignments in this sprint. Share each section manually. The website cannot send work to assistants or read your Git checkout.
5. Update statuses and rate completed work from one to five. Switch sprints to check what unlocked. Updating an assistant’s quota to zero proposes moving their Ready work. In-progress and review work stays assigned. The review dialog discloses any owners to release if no replacement fits.
6. **Reports → Back up tasks** creates JSON with your tasks and team settings. Restore it on another device or in the local controller. After moving to local mode, check paths and confirm the Git base in the task editor before exporting. Restoring replaces existing data after confirmation. Backups contain your instructions and paths, so keep them private.

## How scoring works

The planner checks unresolved dependencies, matching Git base in local mode, conflicting file paths, availability, required tool, minimum skill, quota and workload capacity. It schedules the most constrained tasks first and reserves files and slots as it goes. Ties use task and assistant order. This is a deterministic heuristic. It does not guarantee a globally optimal assignment.

The score uses 40 points for skill, 20 for rated work, 15 for quota, 10 for project familiarity, 10 for token efficiency and 5 for unused capacity. Ratings start with two neutral observations and update from completed tasks. Other values are entered manually. Scores are estimates, not measured AI benchmarks. No tokens are used to calculate assignments.

## Local Git mode

## Start on Windows

1. Install Node.js 22.12+ and Git for Windows. Clone the project you want to manage in GitHub Desktop. Use the studio branch or the standalone compiler branch as appropriate.
2. Download this controller branch as a ZIP. Extract it somewhere **outside** the project checkout.
3. Double-click **Start.cmd** and select the project folder containing the Git checkout. Alternatively drag the project folder onto Start.cmd. The generated dashboard opens in your default browser.
4. **New task** lets you assign an assistant, specify the expected result and choose files. **Save & preview** shows the precise text and size. Optionally include committed source. Copy the prompt or download the Markdown file. Supply it to the assistant yourself.
5. Request a unified Git patch containing the supplied WinWin-Base header. Use **Patch review** to inspect it. Copy the PowerShell check command with its full path. Apply only reviewed changes to a clean feature branch. Review, stage, commit and push through GitHub Desktop.

Opening index.html directly opens the browser planner. On an empty Git dashboard, choose **Load WinWin backlog** if you want the starter tasks. Start.cmd or the Node command creates a separate dashboard for each checkout.

## Commands

From this controller's folder in PowerShell, substitute your actual project path.

```powershell
$repo = 'D:\Projects\WinWin'
node controller.js $repo --open
node controller.js $repo --metadata --open
node controller.js $repo --sync --open
node controller.js $repo --test --open
node controller.js $repo --changes
node controller.js $repo --check 'D:\Downloads\result.patch'
node controller.js $repo --apply 'D:\Downloads\result.patch'
node controller.js $repo --report
```

- Each dashboard is a point-in-time snapshot. Regenerate after Git changes and reload the file. Local commands in the browser provide copyable PowerShell commands. A web page cannot launch them directly.
- Only --sync contacts origin. It fetches without merging, pulling, pushing or changing your branch. Ahead and behind are based on the local tracking reference. Use GitHub Desktop to pull or publish.
- --test runs the target project's npm test with CI=true and a five-minute timeout. Use only on a trusted project with a defined test script. The dashboard records its exit status and flags changes to tracked files and untracked file metadata. Ignored files and external environment changes are outside this check. Running npm test in the controller's own folder instead exercises its isolated Git test suite.
- --changes exports tracked edits relative to HEAD, including staged edits. Untracked files require staging first. Only supported source text paths are accepted. Review all files and patches before sharing.
- --check performs a dry run with git apply. --apply also requires a matching full commit header, a clean working tree and a branch other than main, master, integration or registry-first-delta. It changes working files only. Patches must be simple source diffs under 2 MB, without renames, copies, links or binary data. No ZIP importer or automatic conflict resolution. An applicable patch can still contain unwanted code.
- --report writes Git and test metadata. Reports in the dashboard also export a compact Markdown handoff and task backups. No automatic task sync between browsers.

## Privacy and limits

The generated local folder can contain private source, paths, history and patches. Keep it private. The dashboard includes eligible committed HEAD text up to 100 KB per file and 4 MB total by default. Basic secret filtering is imperfect. Use --metadata on each run to omit all source bodies. Source is excluded from outgoing task prompts until you opt in. Uncommitted edits are never the source for prompts. Paths and instructions are still included.

Tasks are stored in browser local storage for that dashboard path. Browser policies for local HTML files vary. Export a backup from Reports before moving files, clearing data or switching browser. Restore into the same checkout. Use one editing tab per checkout. Task assignment and detection of overlapping files are advisory.

Run `npm test` in the controller directory with Git and Node.js 22.12+ to verify the allocator and disposable repository tests. No package installation is required.

The controller is a standalone utility. Keep it in its own folder and do not merge its branch over the studio or compiler.
