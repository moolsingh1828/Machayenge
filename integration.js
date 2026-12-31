import path from "node:path";

// This is an advisory scan of proposed text only. Never load modules or read
// existing project contents to resolve a model-provided import.
export function reviewLinks(files) {
  const owners = new Map(files.map(file => [file.path, file.owner]));
  const folded = new Map(files.map(file => [file.path.toLowerCase(), file.path]));
  const links = [];
  for (const file of files) {
    if (!/\.(?:[cm]?[jt]sx?)$/i.test(file.path)) continue;
    const seen = new Set();
    const imports = /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)["'](\.{1,2}\/[^"'\r\n]{1,400})["']/g;
    for (const match of file.content.matchAll(imports)) {
      const spec = match[1];
      if (seen.has(spec)) continue;
      seen.add(spec);
      if (links.length === 500) return {links, truncated:true};
      const target = path.posix.join(path.posix.dirname(file.path), spec);
      const exact = owners.get(target);
      const alias = folded.get(target.toLowerCase());
      const issue = target === ".." || target.startsWith("../") ? "Outside the project"
        : exact ? "" : alias ? "Filename case differs from " + alias
        : "No exact match in batch. Check existing files or module resolution.";
      links.push({from:file.path, spec, target, owner:exact ?? null, issue});
    }
  }
  return {links, truncated:false};
}

export function integrationManifest(report, id) {
  if (report.aborted || !report.tasks.length || report.tasks.some(t => t.status !== "succeeded")) return null;
  const members = report.tasks.map(({id:owner,proposal}) => ({
    owner, proposalId:proposal.proposalId, fingerprint:proposal.proposalFingerprint
  }));
  const files = report.tasks.flatMap(t => t.proposal.files.map(f => ({...f,owner:t.id})));
  return {id, members, ...reviewLinks(files)};
}
