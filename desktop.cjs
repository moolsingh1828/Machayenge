const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { fork } = require("node:child_process");
const path = require("node:path");
const { studioURL, restrict } = require("./desktop-policy.cjs");

app.setName("Machayenge");
let window, backend, closing = false;
function fail() {
  if (closing) return;
  closing = true;
  dialog.showErrorBox("Machayenge", "Studio stopped unexpectedly. Check Node.js 22.12+ and restart with npm run desktop.");
  app.exit(1);
}

async function chooseFolder(field) {
  const result = await dialog.showOpenDialog(window, { properties:["openDirectory"] });
  if (result.canceled || window.isDestroyed()) return;
  // Only native menu actions can send a selected folder to the local page.
  await window.webContents.executeJavaScript(`{
    const input = document.getElementById(${JSON.stringify(field)});
    input.value = ${JSON.stringify(result.filePaths[0])};
    input.dispatchEvent(new Event("input", {bubbles:true}));
    input.focus();
  }`);
}

async function open(port) {
  const home = studioURL(port);
  window = new BrowserWindow({
    title:"Machayenge", width:1120, height:840, minWidth:640, minHeight:480,
    backgroundColor:"#f5f6f9", show:false,
    webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false,
      webSecurity:true, webviewTag:false, partition:"machayenge"}
  });
  restrict(window.webContents, home, url => shell.openExternal(url).catch(() =>
    dialog.showErrorBox("Machayenge", "Could not open GitHub in the default browser.")));
  window.webContents.on("render-process-gone", fail);
  window.on("closed", () => app.quit());
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:"Studio", submenu:[
      {label:"Choose testing folder…", accelerator:"CmdOrCtrl+O", click:() => chooseFolder("testRoot")},
      {label:"Choose GitHub checkout…", click:() => chooseFolder("publishRoot")},
      {type:"separator"}, {role:"quit"}
    ]},
    {role:"editMenu"},
    {label:"View", submenu:[{role:"resetZoom"},{role:"zoomIn"},{role:"zoomOut"},{role:"togglefullscreen"}]}
  ]));
  await window.loadURL(home);
  window.show();
}

function start() {
  const node = app.isPackaged ? path.join(process.resourcesPath,"runtime","node.exe") : process.env.npm_node_execpath;
  if (!node || !path.isAbsolute(node)) throw Error("Missing Node runtime.");
  backend = fork(path.join(__dirname,"desktop-server.js"), [], {execPath:node,execArgv:[],windowsHide:true});
  const timer = setTimeout(fail, 15000);
  backend.once("error", fail);
  backend.once("exit", fail);
  backend.once("message", port => {
    clearTimeout(timer);
    open(port).catch(fail);
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("before-quit", () => {
    closing = true;
    if (backend?.connected) backend.disconnect();
  });
  app.whenReady().then(start).catch(fail);
}
