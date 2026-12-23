// Read-only GitHub client and task rules. No private requests, credentials or background writes.
globalThis.WinWinSync = (() => {
  const repo = "moolsingh1828/WinWin",
    web = "https://github.com/" + repo;
  const initial = {
    main: {
      sha: "26176936f434a5b3901ef54398e166393027759a",
      files: {
        "README.md": "4c4fcdece976c02293e29981d54fd2b56b6880b0",
        "ReelDesk.html": "4842bc9a04742dee50105e2c8fb77bbb81f180a5",
        "StartReelDesk.py": "f2a1bd7f6136c55428c6fcdef3c7ae23a88ad25c",
        "test_editor.cjs": "b87241af2f363f6904c52aa156ff52aa26f0aa43",
        "test_studio.py": "7c230ee7c296625866f37e9b174011fada377880",
        "locations.py": "65c295bd113675335aa246a5c1a04f52d768da7b",
      },
    },
    "registry-first-delta": {
      sha: "81bcb4ad9833ee6cdcb5e49b67513af75d6ea3f6",
      files: {
        "package.json": "fa5d5276678b0e807667be989f7c26fdb92a6ebb",
        "public/registry.json": "ab5edc6c68aff56581f621cdf500d611f1ef1f5a",
        "src/App.jsx": "f818f8207f58cc90e369682e2f933e6289fd1da8",
        "src/components/AudioPlanner.jsx": "61f95bfa1208632ce985389c68fa9b893afd894e",
        "src/components/ManifestImporter.jsx": "833e72e94887b19bd0940dddb9da446fec3a88fa",
        "src/resolver.js": "a29557a6213056ed41acb4e8050f15d792c6cb3a",
        "scripts/build_episode.js": "83332cc77b717d8939e88414491c104967e0a606",
      },
    },
  };
  const compiler = "registry-first-delta",
    studio = "main",
    branches = [compiler, studio];
  const hex = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
  const rules = [
    [
      "library",
      compiler,
      "Add the character library",
      1,
      0,
      9,
      ["src/App.jsx", "public/registry.json"],
      ["src/components/CharacterLibrary.jsx", "src/App.jsx"],
      "Add a Characters tab beside Manifest and Audio plan. Keep the registry arrays compatible. Store original character metadata and editable aliases locally by stable ID. Test persistence after reload and ensure existing imports still work.",
    ],
    [
      "cache",
      compiler,
      "Reuse unchanged scene renders",
      7,
      0,
      9,
      ["scripts/build_episode.js", "package.json"],
      ["scripts/rendering/cache.js", "tests/cache.test.js"],
      "Build a Node-only cache helper compatible with the worker scene props. Include input versions, settings and asset content in cache keys. Reject missing or incomplete outputs. Test a repeat build and a single changed scene. Describe worker integration separately.",
    ],
    [
      "camera",
      studio,
      "Define portrait camera presets",
      4,
      1,
      9,
      ["README.md", "ReelDesk.html"],
      ["camera-presets.json"],
      "Design a JSON library of original 9:16 camera presets for one actor, two actors and a reaction. Match ReelDesk's actual camera fields and limits. Include framing and subtitle clearance checks in your report. No renders.",
    ],
    [
      "windows",
      compiler,
      "Check the Windows toolchain",
      5,
      2,
      8,
      ["package.json", "scripts/build_episode.js"],
      ["scripts/diagnostics/doctor.js"],
      "Build a read-only Node diagnostic for installed Node, Git, FFmpeg, FFprobe, registry and asset folders. Test a Windows path with spaces. Report unverified tools. Do not install anything or modify package.json.",
    ],
    [
      "resolver",
      compiler,
      "Test approval edge cases",
      6,
      0,
      7,
      ["src/resolver.js", "public/registry.json"],
      ["tests/requests.test.js"],
      "Use node:test to exercise resolveManifest with zero, two and three asset requests, spoofed approvals, rejected references and unknown IDs. Supply tests only. Report reproducible failures separately.",
    ],
    [
      "preview",
      compiler,
      "Connect cached previews",
      1,
      0,
      8,
      ["scripts/rendering/cache.js", "src/App.jsx"],
      ["src/components/ScenePreview.jsx", "src/App.jsx"],
      "Add a read-only scene timeline and preview using cached media when present. Handle missing files and verify 30 fps offsets.",
    ],
    [
      "rendercheck",
      compiler,
      "Verify silent output",
      5,
      2,
      8,
      ["scripts/rendering/cache.js", "scripts/diagnostics/doctor.js"],
      ["tests/silent.test.js"],
      "Exercise the local worker with small synthetic clips. Verify dimensions, frame count and 30 fps with ffprobe. Identify missing steps without claiming a final render.",
    ],
  ].map(([code, branch, title, skill, tool, minimum, refs, files, goal]) => ({
    code,
    branch,
    title,
    skill,
    tool,
    minimum,
    refs,
    files,
    goal,
  }));
  const rule = (code) => rules.find((r) => r.code === code);
  const validLink = (t) => t.sync === undefined || (!!rule(t.sync) && hex(t.commit));
  function valid(data) {
    return (
      data &&
      branches.every(
        (name) =>
          hex(data.heads?.[name]?.sha) &&
          data.heads[name].files &&
          Object.values(data.heads[name].files).every(hex),
      ) &&
      Array.isArray(data.activity) &&
      data.activity.every(
        (x) =>
          Number.isSafeInteger(x.n) && typeof x.title === "string" && ["open", "closed"].includes(x.state),
      ) &&
      Number.isSafeInteger(data.at)
    );
  }
  const bundled = () => ({ heads: initial, at: 0, activity: [], partial: true });
  function assess(data, r) {
    const files = data.heads[r.branch].files;
    const missing = r.refs.filter((f) => !Object.hasOwn(files, f));
    if (missing.length) return "Requires " + missing.join(", ");
    if (Object.hasOwn(files, r.files[0])) return "Target exists · review " + r.files[0];
    return "";
  }
  function status(data, t) {
    const r = rule(t.sync);
    if (!r || t.status === 3) return "";
    if (t.commit !== data.heads[r.branch].sha) return "Commit changed · review";
    return assess(data, r);
  }
  function pin(data, t, r) {
    return { ...t, sync: r.code, commit: data.heads[r.branch].sha };
  }
  function draft(data, tasks, entry) {
    if (assess(data, entry)) throw Error("Check branch prerequisites.");
    const template = WinWinPlanner.backlog("")[rules.indexOf(entry)];
    // Replace only untouched initial placeholders. Existing assignments need explicit linking.
    const old = tasks.find((t) => t.id === template.id);
    if (tasks.some((t) => t.sync === entry.code)) return tasks;
    const reusable =
      old &&
      !old.sync &&
      old.status === 0 &&
      old.owner === -1 &&
      JSON.stringify(old) === JSON.stringify(template);
    const id = reusable ? old.id : Math.max(0, ...tasks.map((t) => t.id)) + 1;
    const { title, skill, tool, minimum, files, goal } = entry;
    const task = pin(
      data,
      WinWinPlanner.upgrade({
        title,
        skill,
        tool,
        minimum,
        goal,
        files: [...files],
        id,
        base: "",
        owner: -1,
        status: 0,
        sprint: template.sprint,
        deps: reusable ? old.deps : [],
      }),
      entry,
    );
    const result = reusable ? tasks.map((t) => (t === old ? task : t)) : [...tasks, task];
    if (!WinWinPlanner.validTasks(result)) throw Error("Task limit reached. Back up your board.");
    return result;
  }
  function describe(t) {
    const r = rule(t.sync);
    return r
      ? [
          "Repository: " + web,
          "Branch: " + r.branch,
          "WinWin-Base: " + t.commit,
          "Read these exact revisions:",
          ...r.refs.map((f) => web + "/blob/" + t.commit + "/" + f),
          "Only edit the listed scope. Use existing project conventions, no paid services. Keep the studio and compiler branches separate. Return tests run, remaining blockers and a patch.",
        ]
      : null;
  }
  async function get(path, fetcher = fetch) {
    const response = await fetcher("https://api.github.com/repos/" + repo + path, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok)
      throw Error(
        [403, 429].includes(response.status)
          ? "GitHub access or rate limit. Retry later."
          : "GitHub returned " + response.status + ".",
      );
    return response.json();
  }
  async function sync(previous, fetcher = fetch) {
    const heads = {};
    for (const name of branches) {
      const { commit } = await get("/branches/" + name, fetcher);
      if (!hex(commit?.sha) || !hex(commit?.commit?.tree?.sha)) throw Error("Incomplete branch response.");
      if (previous.at && previous.heads[name].sha === commit.sha) {
        heads[name] = previous.heads[name];
        continue;
      }
      const tree = await get("/git/trees/" + commit.commit.tree.sha + "?recursive=1", fetcher);
      if (tree.truncated || !Array.isArray(tree.tree))
        throw Error("Incomplete file tree. Previous snapshot retained.");
      const watch = new Set(rules.filter((r) => r.branch === name).flatMap((r) => [...r.refs, ...r.files]));
      const files = Object.fromEntries(
        tree.tree.filter((f) => f.type === "blob" && watch.has(f.path)).map((f) => [f.path, f.sha]),
      );
      heads[name] = { sha: commit.sha, files };
    }
    let partial = false,
      activity = [];
    try {
      const issues = await get("/issues?state=all&sort=updated&per_page=50", fetcher);
      activity = issues.map((x) => ({
        n: x.number,
        title: x.title.slice(0, 150),
        state: x.state,
        pr: !!x.pull_request,
      }));
    } catch {
      partial = true;
    }
    const data = { heads, activity, at: Date.now(), partial };
    if (!valid(data)) throw Error("Invalid GitHub response.");
    return data;
  }
  async function context(data, t, fetcher = fetch) {
    const r = rule(t.sync);
    if (!r || status(data, t) || data.heads[r.branch].sha !== t.commit)
      throw Error("Refresh and review task first.");
    const texts = [];
    for (const name of r.refs) {
      const sha = data.heads[r.branch].files[name];
      if (!hex(sha)) throw Error("Missing source.");
      const blob = await get("/git/blobs/" + sha, fetcher);
      if (blob.sha !== sha || blob.encoding !== "base64" || blob.size > 120000)
        throw Error("Source differs or exceeds 120 KB.");
      const raw = new TextDecoder().decode(Uint8Array.from(atob(blob.content), (c) => c.charCodeAt(0)));
      const clip = raw.length > 10000;
      const body = clip
        ? raw
            .split("\n")
            .filter((line) => /camera|lens|fov|framing|position/i.test(line))
            .map((line) => line.slice(0, 600))
            .join("\n")
            .slice(0, 4600)
        : raw;
      texts.push("--- " + name + (clip ? " (excerpt only, see linked file)" : "") + " ---\n" + body);
    }
    return texts.join("\n\n");
  }
  return {
    repo,
    web,
    branches,
    rules,
    rule,
    valid,
    validLink,
    bundled,
    assess,
    status,
    pin,
    draft,
    describe,
    sync,
    context,
  };
})();
