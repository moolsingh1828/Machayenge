# Machayenge v3 project plan

## Implemented local studio

- The existing localhost model flow can produce a multi-file proposal from a requirement and reviewed plan.
- The studio previews every proposed path and complete content. Apply requires an inspected proposal fingerprint, the same selected project directory, and explicit browser confirmation.
- A separate button requests a metadata-only inventory through `repository-index.js`. It shows filtered relative paths and byte sizes, capped at 200 entries. Inventory is not included in model requests or sent to the hosted site.
- Existing-file, protected-path, traversal, device-name, duplicate, and symlink checks are in place. Generated content is previewed as text and is never run by this flow.

## Existing independent work

- `orchestration.js` is a standalone, low-level dependency-aware callback scheduler. It is not connected to the studio or runner and does not provide a sandbox.
- The hosted v3 board is a manual checklist backed by browser `localStorage`. It is not an AI service and does not execute tasks or model responses.

## Future work

- Integrate the standalone scheduler with the studio or runner.
- Add a test-and-repair workflow capped at three attempts.
- Add durable execution history.
- Define and verify trustworthy sandboxing before any generated-code execution feature.
- Complete real-model end-to-end QA with trusted localhost models.

## Limitations and validation status

- Inventory assumes a stable directory. Permission failures or entries disappearing during traversal are reported without a partial inventory.
- UNC and Windows device-namespace roots are refused. A drive letter may still be mapped to a network share, and backing drive type is not verified.
- Portable Node path checks cannot atomically pin every parent directory through file creation. A concurrent junction or directory replacement can race the check and redirect a new file. Avoid applying while another process changes the target tree.
- If a filesystem error occurs after creation begins, the studio reports paths created so far and leaves them for manual review and cleanup. It does not attempt path-based rollback.
- A reviewer previously reported six focused tests passing and one failing because a proposal fixture exceeded the 20-file cap. The fixture was split. Post-fix npm test: 96 passed, 0 failed, 2 skipped (98 total).
- Static board deployed through existing Worker from main commit 212e6d3 after preview verification. Local studio and scheduler remain local-only; they are not hosted.
