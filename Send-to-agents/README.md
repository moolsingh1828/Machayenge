# Send a task to the agents

Use Node.js 22 or later and Git for Windows with an account that can push to the shared branch. Keep Send.cmd and send.mjs together in an extracted folder. No npm install, GitHub CLI or local server is needed.

1. In [Machayenge](https://machayenge.moolsinghmsimsi.workers.dev/), choose New task → Prepare AI task → Continue → Download task.
2. Drag the downloaded JSON file onto Send.cmd. Double-clicking Send.cmd instead selects the most recent Machayenge task in your Windows Downloads folder.
3. Check the displayed ID and full description. Type SEND and press Enter to publish publicly, or press Enter alone to cancel. Complete Git sign-in if prompted.
4. Choose Check for my task on the board, or return later and select GitHub → Refresh. A queued task still needs the GitHub Actions workflow to finish.

The helper uses a temporary Git repository and changes only .agents/r7/queue.json on agents/shared. It uses the commit author Machayenge Desktop and your Git account for authentication. It never runs generated code. Only the ID and prompt are added to the public queue. Your personal card stays in this browser.

If another update wins the race, check the board and retry the same file. The helper skips an identical task already in the queue. The queue holds five tasks. Do not reuse old downloads for archived tasks.

On another platform, run `node send.mjs "/path/to/task.json"` from this directory. To run the offline tests, use `node --test send.test.mjs`.
