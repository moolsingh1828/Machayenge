import { createServer } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generate, parseSprint } from "./runner.js";

const providers = [[11434, "Ollama"], [1234, "Local server"]];
export function studio(root = path.join(os.homedir(), ".machayenge", "reviews"), request = fetch) {
  const nonce = randomUUID();
  const page = fs.readFileSync(new URL("./studio.html", import.meta.url), "utf8").replaceAll("NONCE_VALUE", nonce);
  const active = new Set();
  const catalog = new Map();
  async function discover([port, label]) {
    try {
      const res = await request("http://127.0.0.1:" + port + "/v1/models", {
        redirect: "error", signal: AbortSignal.timeout(5000)
      });
      if (!res.ok) throw Error("HTTP " + res.status);
      const ids = (await res.json()).data.map(m => m.id).filter(id =>
        typeof id === "string" && id.trim() && !/cloud$/i.test(id));
      return ids.map(model => ({ model, label, port, key: JSON.stringify([port, model]) }));
    } catch { return []; }
  }

  async function handle(route, data) {
    if (route === "/models") {
      const models = (await Promise.all(providers.map(discover))).flat();
      catalog.clear();
      for (const m of models) catalog.set(m.key, m);
      return models;
    }
    if (route === "/preview") return parseSprint(data.text);
    const coding = route === "/code";
    if (!coding && route !== "/draft") throw Error("Unknown action");
    const target = catalog.get(data.key);
    if (!target) throw Error("Refresh models and select a local model.");
    const tasks = parseSprint(data.brief);
    if (tasks.length !== 1) throw Error("Select one task");
    const task = tasks[0];
    const { model, port } = target;
    const hash = parts => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
    const planId = hash(["plan-v1", data.key, task.brief]);
    let id = planId;
    if (coding) {
      if (!fs.existsSync(path.join(root, planId + ".json"))) throw Error("Generate a plan with this model first.");
      if (data.approved !== true || typeof data.plan !== "string" || !data.plan.trim())
        throw Error("Review and approve a nonempty plan.");
      if (typeof data.filename !== "string" || !/^[a-zA-Z][a-zA-Z0-9_-]{0,70}\.(?:js|mjs)$/.test(data.filename))
        throw Error("Choose one JavaScript file name, such as validateLogin.js");
      id = hash(["code-v1", planId, data.plan, data.filename]);
    }
    const file = path.join(root, id + ".json");
    if (fs.existsSync(file)) return { ...JSON.parse(fs.readFileSync(file, "utf8")), cached: true };
    if (active.has(port)) throw Error("Server busy. Retry after the current task finishes.");
    active.add(port);
    try {
      const review = { ...task, model, port, status: "needs-review", saved: new Date().toISOString() };
      if (coding) {
        const { plan, filename } = data;
        const prompt = "Write only the requested JavaScript ES module. Use the reviewed plan as the specification. The original brief is background only. Return raw source without Markdown, JSX or explanations. Never embed secrets. You cannot inspect files or run tests.";
        const answer = await generate(JSON.stringify({ filename, plan, background: task.brief }), model, request, port, prompt);
        const source = answer.trim().replace(/^```(?:javascript|js|mjs)?\s*\n([\s\S]*?)\n```$/i, "$1").trim();
        if (!source) throw Error("The model returned no code.");
        const check = spawnSync(process.execPath, ["--input-type=module", "--check"], {
          input: source, encoding: "utf8", timeout: 15000, windowsHide: true
        });
        if (check.status !== 0) throw Error("JavaScript syntax check failed. Refine the plan and retry.");
        Object.assign(review, { plan, filename, source, planId });
      } else {
        review.plan = await generate(task.brief, model, request, port);
      }
      fs.mkdirSync(root, { recursive: true, mode: 0o700 });
      const temp = file + "." + randomUUID();
      fs.writeFileSync(temp, JSON.stringify(review, null, 2), { mode: 0o600, flag: "wx" });
      fs.renameSync(temp, file);
      return review;
    } finally { active.delete(port); }
  }

  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'none'; connect-src 'self'; style-src 'nonce-" + nonce + "'; script-src 'nonce-" + nonce + "'; frame-ancestors 'none'; base-uri 'none'");
    if (req.headers.host !== host) return res.writeHead(403).end();
    if (req.method === "GET" && req.url === "/") {
      return res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"}).end(page);
    }
    if (req.method !== "POST" || req.headers.origin !== "http://" + host || req.headers["x-studio"] !== nonce)
      return res.writeHead(403).end();
    res.setHeader("Content-Type", "application/json");
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 512000) throw Error("Use a smaller sprint export");
      }
      res.end(JSON.stringify(await handle(req.url, JSON.parse(body))));
    } catch (err) { res.writeHead(400).end(JSON.stringify({error:err.message})); }
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = studio();
  app.listen(0, "127.0.0.1", () => {
    const url = "http://127.0.0.1:" + app.address().port;
    console.log("Machayenge running at " + url + "  (Ctrl+C to stop)");
    if (process.platform === "win32") spawn("explorer.exe", [url]).on("error", () => console.log("Open the link above."));
  });
}
