# Machayenge R9 — local revision loop

Extract the whole ZIP to a writable folder. Keep the files together.

## Windows quick start

1. Open Demo.html to see a scripted example without installing or starting anything. Expand **Compare with the previous draft**. This demonstration uses canned output.
2. For a real run, have Node 22+ available and Ollama already running with both qwen2.5-coder:1.5b and qwen2.5-coder:3b installed. Double-click Try-example.cmd to run the saved example through both models. A CPU run can take several minutes.
3. For your own work, open Machayenge-R9.html and choose an author and reviewer JSON pair from R7, or start from a saved R8 decision. Choose **Request revision**, give a reason and save the decision. Drag that single downloaded JSON file onto Revise.cmd.
4. Windows should open the new Review.html. If it does not, open the folder printed in the console under results. Compare the original, revised draft and review. Save a new decision to continue. Up to three rounds per chain are allowed. Each round requires another explicit request. Restarting from an earlier request creates a separate branch of work.

## Operation

The small coder proposes a revision and unloads. The larger coder reviews the saved draft against the original prompt and human note. The reviewer receives no previous AI review. Model text is treated as data. No generated code runs or goes into your project. Acceptance only records a decision. There is no upload, hosted server, model download, deployment or Git operation.

Each run creates a new folder with the request, author and reviewer records, checks and a self-contained review page. A failed run may retain partial work. Retry the original request for a fresh attempt. Reports and decisions include source text. Keep these local files private. The supported Ollama endpoint is the existing loopback service at 127.0.0.1 on port 11434. R9 does not start it. Missing models, invalid decisions, oversized context, truncated output and timeouts stop processing. Model calls time out after five minutes each.

The consistency checks compare records and detect a limited set of exact lowercase counting conflicts. They cannot verify arbitrary code, authenticate a decision, or ensure that a model followed your instructions. Manually review proposals before using them.

## Command line

Run from the extracted folder. The demo requires no Ollama. The example JSON command uses real inference.

```sh
node revise.mjs --demo
node revise.mjs example/revision.json
node --test check.test.mjs revise.test.mjs
node build.mjs
```

The build command regenerates the starting review desk and sample request. The demo report is an example output from the demo command.
