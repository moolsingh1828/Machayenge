import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function decode(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 8192) throw Error("Invalid message size");
  return JSON.parse(bytes.toString("utf8"));
}
export function verify(requestBytes, responseBytes) {
  const req = decode(requestBytes);
  if (req.run !== "r2" || req.type !== "request" || req.from !== "coordinator" ||
      req.to !== "chatgpt" || typeof req.challenge !== "string" || !/^[a-f0-9]{16}$/.test(req.challenge))
    throw Error("Invalid request");
  const blob = createHash("sha1").update("blob " + requestBytes.length + "\0").update(requestBytes).digest("hex");
  if (responseBytes === undefined) return "WAITING_FOR_CHATGPT";
  const res = decode(responseBytes);
  if (res.run !== req.run || res.type !== "response" || res.from !== req.to || res.to !== req.from ||
      res.replyTo !== blob || res.challenge !== req.challenge || typeof res.feedback !== "string" ||
      !res.feedback.trim() || res.feedback.length > 1000) throw Error("Unrelated or invalid response");
  return "MATCHED_RESPONSE";
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = name => readFileSync(new URL("../.agents/r2/" + name + ".json", import.meta.url));
  let response;
  try { response = read("02-response"); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  console.log(verify(read("01-request"), response));
}
