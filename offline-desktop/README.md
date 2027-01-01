# Machayenge R10 · Local project coordinator

Extract the complete ZIP to a writable Windows folder. Node 22 or newer is required to run the coordinator. No npm installation is needed.

## Try the scripted demo

Open projects/demo-522f95f8afc554ce/Board.html to inspect the included three-task example. Or double-click Demo.cmd to reload it from disk. This example uses scripted answers and never calls Ollama. It cannot be used to trigger a real revision.

## Run your own project

1. Put one small coding goal in goal.txt and save it as UTF-8 (700 characters maximum). The included example is ready to run.
2. Open Ollama with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed. Start.cmd contacts only the existing local Ollama service on port 11434. It cannot install models or start a server.
3. Double-click Start.cmd. The 3B model splits the goal into two to five tasks. The coordinator checks the plan and alternates authors. The other model reviews each proposal. Models run one at a time to limit memory use.
4. Open the printed Board.html path or wait for the program to open it on Windows. Refresh the local file to check progress. Open each draft to inspect the proposal and review. No generated code runs, merges or changes your target project.
5. Double-click Start.cmd again with the same goal to reuse saved work and retry incomplete stages. Changing the goal selects a new project folder.

## Decisions and revisions

Reviewed means a proposal can inform dependent tasks. Human acceptance is separate. A request for changes or a failed review blocks downstream work while independent tasks can continue.

For a revision, save a Request revision decision with a reason and drag it onto Revise.cmd. Review the new report. A chain allows three rounds. To use a corrected proposal, choose Accept draft for further testing, add a reason and drag that saved JSON onto Accept.cmd. Keep goal.txt unchanged. Accepted output becomes the input to pending dependent work. A conflicting acceptance or a stale dependent draft will stop reuse for that task. To restart from scratch, move the project folder aside while the coordinator is stopped. A saved rejection alone does not change the board.

## Shared memory and limits

Each projects subfolder holds the plan, draft and review JSON files, decisions, task pages, status.json and Board.html. Keep these files private. The coordinator checks local consistency but cannot authenticate manually edited files. Use only trusted local folders. The project lock prevents simultaneous runs. After a forced shutdown, confirm the recorded process has ended before removing a leftover .running file.

Use short tasks. The local model receives the goal, its assignment and up to two prerequisite drafts. Large prompts, long responses and malformed reviews stop that task. Model calls time out after five minutes each. Error states require checking the console and board. A model review is not a correctness guarantee. The additional R8 checks cover a narrow set of lowercase counting examples. Review the actual code before using it.

## Command line

Run from this folder.

```sh
node start.mjs --demo
node start.mjs
node start.mjs --accept decision.json
node --test check.test.mjs revise.test.mjs project.test.mjs
```

The original R9 review desk and revision examples are included. See Revision-guide.md for their usage.
