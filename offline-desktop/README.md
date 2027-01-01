# Machayenge R11 · Assemble approved files

Extract the full ZIP into a new, short Windows path such as C:\Machayenge11. Keep R10 intact. Node 22 or newer is required. Ollama is needed for new proposals and revisions only. No web server, GitHub sync, dependency installation or deployment is included.

## Quick check without AI

Double-click Check.cmd to run the offline tests. These use disposable sample folders and simulated models. Demo.cmd opens the R10 scripted handoff example. That example cannot authorize a build.

## Make a project

1. Save a small goal in goal.txt. Open Ollama with qwen2.5-coder:1.5b and qwen2.5-coder:3b already installed. Double-click Start.cmd.
2. On Board.html, review each draft in dependency order. Inspect filenames, contents and comments. Save **Accept draft for further testing** with a reason and drag the downloaded JSON onto Accept.cmd. Repeat for each task. AI review alone never authorizes assembly.
3. If a path conflicts, request a revision on the unaccepted task. Specify the new path and update any related imports. Drag the request onto Revise.cmd. Check the new report, accept it and use Accept.cmd. Changed upstream text triggers fresh drafts for unaccepted dependents. Previously accepted work is locked. To change it, use a fresh project copy.
4. Run Assemble.cmd. Review the task, filename and byte count list. Enter BUILD to create a new version or press Enter to cancel. Open-project.cmd opens the active source folder.
5. To return to the preceding version, launch Rollback.cmd and type UNDO. Undoing the first build leaves no active version. All folders stay on disk, including manual changes. To recover an inactive file, look in the corresponding versions folder.

## What gets written

The active version is the last entry in projects/project-…/active.json. Each successful assembly creates versions/version-…/source and a manifest alongside it. New builds start from approved records. Manual edits in older versions stay there. Keep the whole projects folder when making backups. A failed assembly can leave an inactive partial folder. Only a verified write changes the active pointer. Rollback switches folders and does not repair files edited inside a previous version.

Each task can return 1–4 short text files in a JSON files array containing path and content. Allowed extensions are js, mjs, jsx, ts, tsx, css, html, json, txt, md and py. The tool rejects ambiguous or duplicate names, traversal, reserved Windows names, hidden paths and selected sensitive names including package.json. Even identical duplicate files require a single owner. Integration checks cover file ownership and source records, not program behavior, imports or missing dependencies. The coordinator never runs generated code. Review source before running it or opening generated HTML.

Only work in trusted local folders. File checks detect accidental changes but do not authenticate decision files. Do not edit project records during a run. Old R10 prose drafts cannot be converted into source files reliably. Start a new R11 project using the same goal to regenerate structured drafts. See Coordinator.md and Revision-guide.md for the inherited workflow.

## CLI

Run from the extracted folder.

```sh
node start.mjs
node start.mjs --accept decision.json
node manage.mjs assemble
node manage.mjs open
node manage.mjs rollback
node --test check.test.mjs revise.test.mjs project.test.mjs release.test.mjs
```
