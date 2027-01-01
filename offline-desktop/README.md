# Machayenge R13 · Windows desktop workspace

Extract the full ZIP to a short writable path such as C:\Machayenge13. Launch **Machayenge.cmd**. Keep the console open while using the window. The desktop uses Python 3.10 or newer with Tkinter and Node.js 22 or 24 on PATH. No pip packages, npm packages, local web server or hosted site are required.

## First launch

The included example is read-only and uses scripted answers. Select a row under Tasks & review to inspect the example. You can do this without Ollama. Open **Check.cmd** to run the offline tests.

For a real project, open your existing Ollama app with qwen2.5-coder:1.5b and qwen2.5-coder:3b installed. Click **Check models**. The only service the app contacts is the existing loopback Ollama endpoint on port 11434. It does not start Ollama or download models.

1. Click **New project**, replace the example with your own goal and click **Use goal**. Click **Run / resume** to start. The larger model plans two to five tasks and the models alternate writing and reviewing proposals. They run sequentially. The activity tab shows progress. Each call can take up to five minutes.
2. Select a task in **Tasks & review**. Check its proposed files and reviewer feedback. **Request revision** collects your feedback and asks both models for a new draft and review. Up to three revision rounds are supported. **Accept draft** requires a note and saves your decision. Accept in dependency order. A new upstream approval can cause pending tasks to regenerate. Accepted tasks are locked.
3. After accepting all tasks, choose **Build & repair** and **Assemble**. Confirm the file list to create a new source folder. Static checks run automatically. **Open folder** opens the active version. Running the generated project remains a separate human decision.
4. Click **Validate** to recheck files. **Propose fixes** requests local model suggestions for supported issues. Review the complete before and after text in the window. **Apply proposal** requires your confirmation and creates a new version. Switching projects clears the pending button. Generate a fresh proposal if needed. **Rollback** changes the active version without deleting older folders.
5. Use the dropdown to switch projects. A goal becomes a saved project once a plan is written. Reusing the exact same goal resumes its folder. Goals entered in the desktop do not replace goal.txt, which remains the default text and input for the older command-line tools.

## Data and limits

For an existing R12 workspace, close all launchers and copy the original projects subfolders into this extraction's projects directory. Preserve your backup and do not run multiple coordinators against the same folder. Use only trusted local files. No dashboard data is pushed to GitHub or a hosted site. The two local models have fixed roles per task. The dashboard checks their availability but cannot install or replace models.

This is a source-based desktop application, not a packaged Windows executable. Model output is untrusted text. Checks cover manifest integrity, JavaScript syntax, JSON and relative static ES module imports. Other formats receive integrity checks only. No generated code is executed. A build can contain errors. Always review it manually. See Validation-guide.md, Assembly-guide.md, Coordinator.md and Revision-guide.md for additional details on file limits and the older standalone tools.

## Troubleshooting

- No window opens: read the launcher message. Run python -m tkinter and node -v to confirm both prerequisites. Python's Windows distribution needs Tcl/Tk enabled.
- Ollama unavailable: open Ollama, check ollama list for both required models and retry Check models.
- A locked project: wait until any running operation finishes. See Coordinator.md before touching any lock file.
- If an operation fails, review Agents & activity, then reload the selected project or resume. Keep the app open until the current step completes.
