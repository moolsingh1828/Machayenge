import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = fileURLToPath(new URL("../",import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
const payload = [
  "desktop.cjs","desktop-policy.cjs","desktop-server.js","studio.js","studio.html",
  "publish.js","testing.js","runner.js","integration.js","code-batch.js","project-memory.js",
  "shared-code.js","repository-index.js","sprint.js","orchestration.js"
];

export function stageApp(target) {
  fs.mkdirSync(target);
  for (const file of payload) {
    const source = path.join(root,file);
    if (!fs.lstatSync(source).isFile()) throw Error("Invalid application file: " + file);
    fs.copyFileSync(source,path.join(target,file),fs.constants.COPYFILE_EXCL);
  }
  const manifest = {name:"machayenge",productName:"Machayenge",version:pkg.version,type:"module",main:"desktop.cjs"};
  fs.writeFileSync(path.join(target,"package.json"),JSON.stringify(manifest),{flag:"wx"});
}

function build() {
  if (process.platform !== "win32" || process.arch !== "x64")
    throw Error("Build on Windows with x64 Node.js.");
  const compiler = path.join(process.env["ProgramFiles(x86)"],"Inno Setup 6","ISCC.exe");
  if (!fs.existsSync(compiler)) throw Error("Install Inno Setup 6 in its default directory.");
  const electron = createRequire(import.meta.url)("electron");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"machayenge-build-"));
  const output = path.join(root,"dist");
  const name = "Machayenge-" + pkg.version + "-windows-x64";
  try {
    const bundle = path.join(dir,"bundle");
    fs.cpSync(path.dirname(electron),bundle,{recursive:true});
    fs.renameSync(path.join(bundle,"electron.exe"),path.join(bundle,"Machayenge.exe"));
    const resources = path.join(bundle,"resources");
    fs.rmSync(path.join(resources,"default_app.asar"),{force:true});
    stageApp(path.join(resources,"app"));
    const runtime = path.join(resources,"runtime");
    fs.mkdirSync(runtime);
    fs.copyFileSync(process.execPath,path.join(runtime,"node.exe"));
    fs.copyFileSync(path.join(path.dirname(process.execPath),"LICENSE"),path.join(runtime,"LICENSE"));
    fs.mkdirSync(output,{recursive:true});
    execFileSync(compiler,["/DSourceDirPath="+bundle,"/DReleaseVersion="+pkg.version,
      "/O"+output,"/F"+name,path.join(root,"installer","windows.iss")],{stdio:"inherit"});
    const file = path.join(output,name+".exe");
    const hash = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    fs.writeFileSync(file+".sha256",hash+"  "+path.basename(file)+"\n");
    console.log("Built",file,hash);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) build();
