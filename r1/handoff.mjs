import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const steps = [
  ["01-request.json", "A", "B", "request", ["requirement","contract","proposedSplit"]],
  ["02-response.json", "B", "A", "response", ["feedback","acceptedSplit"]],
  ["03-ack.json", "A", "B", "ack", ["agreement"]]
];

// Match the Git blob ID of the exact message, including whitespace.
export function blobId(bytes) {
  return createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
}

export function inspectHandoff(read) {
  let previous;
  let missing = null;
  const events = [];
  for (const [file,from,to,type,required] of steps) {
    const bytes = read(file);
    if (!bytes) {
      missing ??= {file,from};
      continue;
    }
    if (missing) throw Error("Out-of-order event after missing " + missing.file);
    if (bytes.length > 16384) throw Error("Oversized event " + file);
    const event = JSON.parse(bytes.toString("utf8"));
    if (event?.run !== "r1" || event.from !== from || event.to !== to || event.type !== type)
      throw Error("Wrong run, sender, recipient or type in " + file);
    if (event.replyTo !== previous) throw Error("Stale or unrelated reply in " + file);
    for (const key of required) {
      const value = event[key];
      if (!(typeof value === "string" ? value.trim() :
        value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length))
        throw Error("Missing " + key + " in " + file);
    }
    previous = blobId(bytes);
    events.push({file,from,to,type,blob:previous});
  }
  return {run:"r1", status:missing ? "waiting" : "acknowledged", next:missing, events};
}

export function localMessage(file) {
  try { return readFileSync(new URL("../.agents/r1/" + file, import.meta.url)); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = inspectHandoff(localMessage);
  console.log(JSON.stringify(state,null,2));
  if (state.next && process.argv.includes("--require-complete")) process.exitCode = 1;
}
