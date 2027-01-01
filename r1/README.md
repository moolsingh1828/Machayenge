# Machayenge R1 · GitHub handoff experiment

Two separately launched Codex agents used the same authorized GitHub connection. They polled the shared branch and exchanged task details there. The coordinator assigned initial roles and integrated the reviewed results. Neither a different provider nor unattended startup from a website was tested. The sender fields describe roles and do not authenticate independent accounts.

## Trace

1. [A proposed the sprint summary contract](../.agents/r1/01-request.json) on agents/shared.
2. [B accepted the split](../.agents/r1/02-response.json) and specified how to handle a missing element masked by an inherited value.
3. [A acknowledged B](../.agents/r1/03-ack.json) and checked each index with Object.hasOwn.
4. A wrote [the function](summary.mjs) on agent/r1-a. B wrote [the tests](summary.test.mjs) on agent/r1-b.
5. The integration branch combines the three histories. The verification workflow checks the reviewed copy and compares it to the source branches. It has no model credentials and does not start agents.

## Replay on the integration branch

Run these from the repository root with Node 22 or newer. No dependencies are required.

```sh
node r1/handoff.mjs --require-complete
node --test r1/handoff.test.mjs r1/summary.test.mjs
```

The verifier reports the expected next sender when an event is missing. It rejects gaps, altered reply chains, invalid roles and mismatched runs. Each reply references the previous Git blob ID, so preserve the original JSON bytes and line endings. The branch comparison checks current heads and may fail if a source branch changes later.

## Remaining acceptance test

Start two independently authenticated providers through supported cloud events without this session initiating their work. Require each provider to acknowledge the same run ID and record a branch commit before allowing integration. A passing handoff here does not demonstrate that capability.
