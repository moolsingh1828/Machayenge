# Next tasks

## Verify the implemented local studio

- [x] Run `node --test studio.test.js repository-index.test.js` after reviewing the current test fixture changes.
- [x] Run `npm test` for the full existing and focused suite.
- [ ] Complete real-model end-to-end QA with a trusted localhost model, including valid and malformed proposal JSON.
- [ ] In a disposable project, verify proposal review, target confirmation, and preservation of existing files.
- [ ] Request inventory on a stable directory and confirm it shows only filtered relative paths and byte sizes.
- [ ] Review mapped-drive behavior and the documented junction race and partial-write handling before using valuable projects.

## Future implementation
- [x] Launch Studio in Electron with native folder selection, isolated rendering and managed backend shutdown.
- [ ] Verify Desktop.cmd, menus, file dialogs, tests, GitHub links and shutdown on native Windows.
- [x] Sprint 9 — staging preflight, approved deployment, verification and rollback.
- [ ] Verify live upload and rollback in an authorized Cloudflare staging account.
- [x] Sprint 10 — build a Windows x64 installer and automate lifecycle verification.
- [ ] Sign the production installer and verify interactive setup and upgrades on Windows 10 and 11 before distribution.

- [x] Preview a staged Git snapshot and separately approve GitHub branch publication and draft PR creation.
- [ ] Verify the GitHub CLI workflow on Windows with a trusted repository.

- [x] Connect the standalone `orchestration.js` scheduler to the studio or runner.
- [x] Implement an approval-gated Node test and Ollama repair flow with a hard maximum of three attempts.
- [x] Add execution history with clear review and privacy boundaries.
- [ ] Establish trustworthy sandboxing before running untrusted tests or generated code.
- [ ] Verify Sprint 6 on Windows with a local CPU model, including malformed output, locked files, restart, retest and rollback.

## Hosted board boundary

The hosted v3 board remains a manual `localStorage` checklist. It is not an AI service or an execution surface.
