# Machayenge R12 · Local project validation and repair

Extract the complete ZIP to a short, writable Windows path. Use Node 22 or 24. No npm installation, hosted service or deployment is required. Open R12-example.html for a self-contained example with two real static findings and scripted AI replies. Check.cmd runs the offline tests.

## Quick start

1. For a new project, follow Assembly-guide.md. Enter a goal, run Start.cmd, review each proposal and drag each saved acceptance onto Accept.cmd. Run Assemble.cmd and confirm BUILD. The active version now gets a static report automatically. A build with errors stays available for inspection. It is not marked safe to run.
2. For an existing R11 project, copy goal.txt and your projects folder into a fresh extraction with the coordinator stopped. Preserve the original R11 folder. Run Validate.cmd to inspect the active version. Each check creates a check-* folder beside source with Report.html and findings.json.
3. Read the findings. Resolve any untracked, changed, linked or missing files manually first. Preserve your edits outside source before assembling again. Repair.cmd only handles intact versions with supported errors. It never sends untracked files to a model.
4. For eligible errors, have your existing Ollama application running locally with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed. Run Repair.cmd. The smaller model proposes edits and the larger one checks each change. The inputs include the project goal, relevant file, project filenames and diagnostics. Use only non-sensitive project material. No models are downloaded or servers started. Each command makes one attempt per affected file, up to five files, with a five-minute limit per call.
5. Open Review.html in the printed repair-* folder. Compare the old and new files. If eligible, drag the proposal.json from that folder onto Apply-repair.cmd. Review Confirm.html in the new confirm-* folder and type APPLY to create a new version. Press Enter to cancel. A changed source, changed confirmation, reviewer rejection, new notice or remaining error blocks activation. Apply only proposals you generated and reviewed yourself.
6. Open-project.cmd opens the active version. Rollback.cmd and UNDO restore the previous selection. A repair leaves the original source and task approvals unchanged. Running Assemble.cmd again rebuilds from original approved tasks, so keep your repaired version.

## Scope

The checker compares files with the build manifest, parses JSON and JavaScript (.js and .mjs) and checks exact relative static ES module import and re-export paths. The Node VM module parser only parses text. It never links, evaluates, imports or executes generated code. A .js file may parse as a script or a module. Imports using package resolution, bundler aliases, extension inference, URL parameters, dynamic import, require, exported symbol correctness and runtime behavior are outside these checks. Other formats, including Python, TypeScript and HTML, get integrity checks only. A clean report is not proof of correctness or safety.

Repairs can only replace files associated with supported errors. They cannot add dependencies or create missing modules. An unresolved error may need a new task or manual review. Keep all local records trusted and do not edit them during validation or approval. Fingerprints detect ordinary changes, not forged records. No project is published.

## Commands

Run from the extracted folder.

```sh
node quality.mjs validate
node quality.mjs repair
node quality.mjs apply "path/to/proposal.json"
node --test check.test.mjs revise.test.mjs project.test.mjs release.test.mjs quality.test.mjs
```

Exit code 2 indicates validation errors or a blocked proposal. Exit code 1 indicates a command failure. Inspect the printed paths for the created reports.
