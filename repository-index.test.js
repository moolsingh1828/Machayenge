import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { indexRepository } from "./repository-index.js";

function fixture(t) {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "index-"));
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, "repo");
  fs.mkdirSync(root);
  function put(name, data = "x") {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return file;
  }
  return { root, sandbox, put };
}

test("portable order, byte sizes, regular files only and no content reads", t => {
  const { root, put } = fixture(t);
  put("z.txt", "");
  put("a/b.js", "é");
  put("a.js");
  put("A folder/子.bin", Buffer.from([0, 1, 2]));
  fs.mkdirSync(path.join(root, "empty"));
  for (const method of ["readFileSync", "readFile", "createReadStream"]) {
    t.mock.method(fs, method, () => assert.fail("unexpected file read"));
  }
  assert.deepEqual(indexRepository(root + path.sep), {
    files: [
      { path: "A folder/子.bin", size: 3 },
      { path: "a.js", size: 1 },
      { path: "a/b.js", size: 2 },
      { path: "z.txt", size: 0 },
    ],
    truncated: false,
  });
});

test("exclusions are case insensitive, apply recursively and consume no file slots", t => {
  const { root, put } = fixture(t);
  for (const name of [
    ".GiT/config", "NODE_MODULES/pkg/index.js", ".env", ".ENV.local",
    ".env.example", ".envrc", "prod.env", ".aws/config", ".ssh/config",
    "id_rsa", "id_ed25519_sk", "tls.KEY", "server.pem.bak", "private-key.json",
    "cert.pfx", "bundle.p12", "client.ppk", "credentials.json", "secret.txt",
    "serviceAccount.json", ".npmrc", "_netrc", ".git-credentials", "token.json",
    "accessToken.txt", "api_key.yaml", "auth.json", ".docker/config.json",
  ]) put("nested/" + name);
  put(".gitignore");
  assert.deepEqual(indexRepository(root, { maxFiles: 1 }), {
    files: [{ path: ".gitignore", size: 1 }], truncated: false,
  });
});

test("POSIX names cannot become Windows traversal, streams or devices", {
  skip: process.platform === "win32",
}, t => {
  const { root, put } = fixture(t);
  for (const name of [
    "..\\outside", "C:\\escape", "\\\\server\\share", "foo:stream",
    "NUL.txt", "Com1", "LPT².log", "trailing.", "space ", ".git /config",
  ]) put(name);
  assert.deepEqual(indexRepository(root), { files: [], truncated: false });
});

test("directory junctions or links cannot escape, loop or act as root", t => {
  const { root, sandbox, put } = fixture(t);
  const outside = path.join(sandbox, "repo-other");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "outside.txt"), "outside");
  const type = process.platform === "win32" ? "junction" : "dir";
  const link = path.join(root, "escape");
  fs.symlinkSync(outside, link, type);
  fs.symlinkSync(root, path.join(root, "loop"), type);
  put("safe");
  assert.throws(() => indexRepository(link), /Root/);
  assert.deepEqual(indexRepository(root), {
    files: [{ path: "safe", size: 1 }], truncated: false,
  });
});

test("file and dangling symlinks are skipped", t => {
  const { root, sandbox } = fixture(t);
  const outside = path.join(sandbox, "other.txt");
  fs.writeFileSync(outside, "outside");
  try {
    fs.symlinkSync(outside, path.join(root, "alias"), "file");
    fs.symlinkSync(outside + ".missing", path.join(root, "broken"), "file");
  } catch (error) {
    if (process.platform === "win32" && error.code === "EPERM") {
      return t.skip("Windows file symlink privilege unavailable");
    }
    throw error;
  }
  assert.deepEqual(indexRepository(root), { files: [], truncated: false });
});

test("empty, exact, over limit and default limits", t => {
  const { root, put } = fixture(t);
  assert.deepEqual(indexRepository(root), { files: [], truncated: false });
  put("b");
  put("a/2");
  put("a/1");
  assert.equal(indexRepository(root, { maxFiles: 3 }).truncated, false);
  assert.deepEqual(indexRepository(root, { maxFiles: 2 }), {
    files: [{ path: "a/1", size: 1 }, { path: "a/2", size: 1 }],
    truncated: true,
  });
  for (let i = 0; i < 498; i++) put("f" + i);
  const result = indexRepository(root);
  assert.equal(result.files.length, 500);
  assert.equal(result.truncated, true);
});

test("depth bound signals incomplete traversal even with no eligible files seen", t => {
  const { root, put } = fixture(t);
  put("d/".repeat(65) + "deep.txt");
  assert.deepEqual(indexRepository(root), { files: [], truncated: true });
});

test("reject invalid roots, options and counts", t => {
  const { root, put } = fixture(t);
  for (const value of [null, 1, "", " ", "a\0b", put("file")]) {
    assert.throws(() => indexRepository(value), TypeError);
  }
  assert.throws(() => indexRepository(path.join(root, "missing")), { code: "ENOENT" });
  for (const options of [null, [], 1, "5", { maxFile: 2 }]) {
    assert.throws(() => indexRepository(root, options), TypeError);
  }
  for (const maxFiles of [0, -1, 1.5, "5", null, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => indexRepository(root, { maxFiles }), RangeError);
  }
});

for (const method of ["opendirSync", "lstatSync"]) {
  test(method + " permission failures propagate without a partial result", t => {
    const { root, put } = fixture(t);
    put("blocked/file");
    const blocked = method === "opendirSync" ? "blocked" : "file";
    const original = fs[method];
    t.mock.method(fs, method, (target, ...args) => {
      if (path.basename(target) === blocked) {
        throw Object.assign(new Error("denied"), { code: "EACCES", path: target });
      }
      return original(target, ...args);
    });
    assert.throws(() => indexRepository(root), error =>
      error.code === "EACCES" && path.basename(error.path) === blocked);
  });
}