import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generate } from "./runner.js";

const email = "user@example.com", password = "abcdefgh";
const cases = [
  ["validateEmail", [email], true],
  ["validateEmail", ["a@b.co"], true],
  ["validateEmail", ["a@b"], false],
  ["validateEmail", ["abc def@b.co"], false],
  ["validateEmail", ["a@b\\.co"], false],
  ["validateEmail", ["a@@b.co"], false],
  ["validatePassword", [password], true],
  ["validatePassword", ["abcdefg"], false],
  ["validatePassword", [], false],
  ["validatePassword", [null], false],
  ["validatePassword", ["        "], false],
  ["validateLogin", [email, password], true],
  ["validateLogin", [email, password + "1"], true],
  ["validateLogin", [email, ""], false],
  ["validateLogin", [email], false],
  ["validateLogin", ["", password], false],
  ["validateLogin", [], false],
];

export function checkReviewed(source) {
  // Only for reviewed, trusted, self-contained modules. A child process is not a sandbox.
  const harness = `
    const mod = await import("data:text/javascript;base64," + Buffer.from(
      (await import("node:fs")).readFileSync(0)
    ).toString("base64"));
    const failures = [];
    for (const [name, args, expected] of ${JSON.stringify(cases)}) {
      let actual;
      try {
        actual = mod[name](...args);
        if (typeof actual !== "boolean") actual = "non-boolean";
      } catch { actual = "exception"; }
      if (actual !== expected) failures.push({name, args, expected, actual});
    }
    process.stdout.write(JSON.stringify(failures));
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", harness], {
    input: source, encoding: "utf8", timeout: 10000, windowsHide: true, env: {},
  });
  if (child.status !== 0) throw Error("Module failed to load or timed out. Use a standalone ES module.");
  let failures;
  try { failures = JSON.parse(child.stdout); } catch { throw Error("Remove console output from the module."); }
  if (!Array.isArray(failures)) throw Error("Invalid test output.");
  return { passed: cases.length - failures.length, total: cases.length, failures };
}

export async function runCheck(args, worker = generate, log = console.log) {
  const [flag, file, repair, model] = args;
  if (flag !== "--reviewed" || !file || !(args.length === 2 ||
      (args.length === 4 && repair === "--repair" && model.trim()))) {
    throw Error("Only run trusted files. Usage: node check-login.js --reviewed FILE [--repair MODEL]");
  }
  const source = fs.readFileSync(file, "utf8");
  const report = checkReviewed(source);
  log(report.passed + "/" + report.total + " passed");
  for (const f of report.failures) log(JSON.stringify(f));
  if (!report.failures.length) return true;
  if (model) {
    const output = file + ".fixed.mjs";
    if (fs.existsSync(output)) throw Error("Review the existing draft first: " + output);
    const prompt = "Repair this standalone JavaScript ES module. Return only raw code with named exports validateEmail, validatePassword and validateLogin. Return booleans, reject missing fields, reject blank passwords, require 8 or more characters. Preserve valid behavior. No imports, side effects or test code.";
    const answer = await worker(JSON.stringify({source, failures:report.failures}), model, fetch, 11434, prompt);
    const draft = answer.trim().replace(/^```(?:js|javascript|mjs)?\s*\n([\s\S]*?)\n```$/i, "$1").trim();
    const syntax = spawnSync(process.execPath, ["--input-type=module", "--check"], {
      input:draft, encoding:"utf8", timeout:15000, windowsHide:true,
    });
    if (!draft || syntax.status !== 0) throw Error("Invalid repair. Original unchanged.");
    fs.writeFileSync(output, draft + "\n", {flag:"wx", mode:0o600});
    log("Review before retesting: " + output);
  }
  return false;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCheck(process.argv.slice(2)).then(ok => { process.exitCode = ok ? 0 : 1; })
    .catch(err => { console.error(err.message); process.exitCode = 2; });
}
