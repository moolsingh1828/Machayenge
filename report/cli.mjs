import { readFileSync } from "node:fs";
import { summarizeSprint } from "./summary.mjs";

try {
  const statuses = JSON.parse(readFileSync(0, "utf8"));
  const report = summarizeSprint(statuses);
  process.stdout.write(JSON.stringify(report) + "\n");
} catch {
  process.stderr.write("Invalid input\n");
  process.exitCode = 1;
}
