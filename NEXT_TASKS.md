# Next tasks

## Verify the implemented local studio

- [x] Run `node --test studio.test.js repository-index.test.js` after reviewing the current test fixture changes.
- [x] Run `npm test` for the full existing and focused suite.
- [ ] Complete real-model end-to-end QA with a trusted localhost model, including valid and malformed proposal JSON.
- [ ] In a disposable project, verify proposal review, target confirmation, and preservation of existing files.
- [ ] Request inventory on a stable directory and confirm it shows only filtered relative paths and byte sizes.
- [ ] Review mapped-drive behavior and the documented junction race and partial-write handling before using valuable projects.

## Future implementation

- [x] Connect the standalone `orchestration.js` scheduler to the studio or runner.
- [ ] Design a test-and-repair flow with a hard maximum of three attempts.
- [ ] Add execution history with clear review and privacy boundaries.
- [ ] Establish trustworthy sandboxing before considering generated-code execution.

## Hosted board boundary

The hosted v3 board remains a manual `localStorage` checklist. It is not an AI service or an execution surface.
