// Pure validation shared by the browser preview and the local model gateway.
const maxBytes = 32768;
const extensions = /\.(?:[cm]?js|jsx|tsx?|css|html|py|java|go|rs|sql|md)$/i;
const sensitive = /(?:^|[._-])(?:env|secrets?|credentials?|passwords?|tokens?|private|keys?)(?:[._-]|$)/i;
const marker = /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_-]?key|password|access[_-]?token|secret)\s*["']?\s*[:=]\s*["'][^"']+["']|(?:ghp_|github_pat_|sk-)[a-z0-9_-]{16,}/i;

export function validateSource(files) {
  if (!Array.isArray(files) || files.length > 8) throw Error("Select up to eight source files.");
  const seen = new Set();
  let bytes = 0;
  return files.map(file => {
    const {name, content} = file ?? {};
    if (typeof name !== "string" || !/^[a-z0-9_][a-z0-9_. -]{0,119}$/i.test(name) ||
        !extensions.test(name) || sensitive.test(name))
      throw Error("Choose supported source files without sensitive names or directory paths.");
    if (seen.has(name.toLowerCase())) throw Error("Each file needs a distinct name.");
    seen.add(name.toLowerCase());
    if (typeof content !== "string" || !content.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(content))
      throw Error("Select nonempty UTF-8 text files.");
    if (marker.test(content)) throw Error("Possible secret in " + name + ". Remove it before sharing.");
    bytes += new TextEncoder().encode(content).length;
    if (bytes > maxBytes) throw Error("Select at most 32 KiB in total.");
    return {name, content};
  });
}

export async function readSelection(selection) {
  const files = Array.from(selection);
  if (files.length > 8 || files.reduce((sum, file) => sum + file.size, 0) > maxBytes)
    throw Error("Select up to eight files totaling at most 32 KiB.");
  const decoder = new TextDecoder("utf-8", {fatal:true});
  return validateSource(await Promise.all(files.map(async file => ({
    name:file.name, content:decoder.decode(await file.arrayBuffer())
  }))));
}
