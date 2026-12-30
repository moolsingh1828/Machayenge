import fs from "node:fs";
import path from "node:path";

const ENTRY_LIMIT = 20_000;
const DIRECTORY_LIMIT = 2_000;
const DEPTH_LIMIT = 64;

function fileLimit(options) {
  if (options === null || typeof options !== "object" ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(options)) ||
      Reflect.ownKeys(options).some(key => key !== "maxFiles")) {
    throw new TypeError("Expected an options object with only maxFiles");
  }
  const value = Object.getOwnPropertyDescriptor(options, "maxFiles");
  if (value && !("value" in value)) throw new TypeError("Expected a maxFiles value");
  const limit = value?.value === undefined ? 500 : value.value;
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError("maxFiles must be a positive safe integer");
  }
  return limit;
}

function excluded(name) {
  // Apply the same component policy on every OS, including NTFS streams,
  // DOS devices, ambiguous trailing characters and lossy UTF-8 decoding.
  return !name || /[<>:"/\\|?*\x00-\x1f\ufffd]|[. ]$/u.test(name) ||
    /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(name) ||
    /^(?:\.git|node_modules|\.ssh|\.aws|\.gnupg|\.azure|\.kube|\.docker|gcloud)$/i.test(name) ||
    /^\.env|\.env(?:[._-]|$)/i.test(name) ||
    /credential|secret|private[._-]?key|api[._-]?key|service[._-]?account|password|(?:access|refresh|bearer|auth|session)[._-]?token/i.test(name) ||
    /(?:^|[._-])(?:tokens?|auth|oauth2?|passwd|htpasswd|kubeconfig|keyfile)(?:[._-]|$)/i.test(name) ||
    /^(?:\.npmrc|\.yarnrc|\.pypirc|[._]netrc|\.gitconfig|\.git-credentials|\.boto|\.pgpass|\.my\.cnf|\.mongoshrc|\.vault-token|\.tfvars|\.authinfo)(?:\.|$)/i.test(name) ||
    /^(?:id_(?:rsa|dsa|ecdsa|ed25519|ed448|xmss)|ssh_host_.*_key)/i.test(name) ||
    /\.(?:pem|key|p12|pfx|ppk|jks|keystore|pkcs8|pkcs12|der|kdbx|gpg|tfvars)(?:\.|$)/i.test(name);
}

function compare(a, b) {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

// Synchronous metadata snapshot of a trusted, stable local directory.
// I/O failures propagate with their original code and path. No partial
// result is returned for permission errors or disappearing entries.
export function indexRepository(root, options = {}) {
  const limit = fileLimit(options);
  if (typeof root !== "string" || !root.trim() || root.includes("\0")) {
    throw new TypeError("Expected a nonempty local directory path");
  }
  const absolute = path.resolve(root);
  if (process.platform === "win32" && !/^[a-z]:\\/i.test(absolute)) {
    throw new TypeError("Expected a local drive path");
  }
  const info = fs.lstatSync(absolute);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new TypeError("Root must be a directory, not a link or junction");
  }
  const base = fs.realpathSync.native(absolute);
  const files = [];
  let entries = 0;
  let directories = 0;
  let truncated = false;

  function visit(directory, prefix, depth) {
    if (depth > DEPTH_LIMIT || directories >= DIRECTORY_LIMIT) {
      truncated = true;
      return;
    }
    directories++;
    const children = [];
    const handle = fs.opendirSync(directory, { bufferSize: 16 });
    try {
      for (;;) {
        const item = handle.readSync();
        if (!item) break;
        if (entries === ENTRY_LIMIT) {
          truncated = true;
          break;
        }
        entries++;
        if (item.isSymbolicLink() || excluded(item.name)) continue;
        const target = path.join(directory, item.name);
        const stat = fs.lstatSync(target);
        if (stat.isSymbolicLink() || !(stat.isFile() || stat.isDirectory())) continue;
        // Each component is a single portable basename. Reject redirection
        // even when it resolves to a different location within the tree.
        if (fs.realpathSync.native(target) !== target) {
          throw new Error("Unexpected path redirection at " + target);
        }
        const relative = prefix + item.name;
        if (stat.isDirectory()) {
          children.push({ path: relative + "/", directory: target });
        } else {
          children.push({ path: relative, size: stat.size });
        }
      }
    } finally {
      handle.closeSync();
    }

    // Include the slash in the comparison so "a.js" precedes "a/b".
    for (const child of children.sort(compare)) {
      if (child.directory) {
        if (entries === ENTRY_LIMIT) {
          truncated = true;
          continue;
        }
        if (visit(child.directory, child.path, depth + 1)) return true;
      } else if (files.length === limit) {
        truncated = true;
        return true;
      } else {
        files.push(child);
      }
    }
    return false;
  }

  visit(base, "", 0);
  return { files, truncated };
}