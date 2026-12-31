// Run separately from node --test on a machine with a desktop session.
const {app} = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {setTimeout:delay} = require("node:timers/promises");
app.setPath("userData",fs.mkdtempSync(path.join(os.tmpdir(),"machayenge-smoke-")));
const timer = setTimeout(() => app.exit(1), 30000);
app.once("browser-window-created", (_event, window) => {
  window.webContents.once("did-finish-load", async () => {
    try {
      const run = script => window.webContents.executeJavaScript(script);
      for (let i=0; i<150 && await run("document.querySelector('#preview').matches(':disabled')"); i++) await delay(50);
      assert.equal(await run("typeof require + ':' + typeof process"), "undefined:undefined");
      assert.equal(await run("window.open('about:blank') === null"), true);
      await run("document.querySelector('#idea').value='Desktop check'; document.querySelector('#preview').click()");
      for (let i=0; i<100; i++) {
        if (await run("!!document.querySelector('#tasks article')")) break;
        await delay(50);
      }
      assert.match(await run("document.querySelector('#tasks').innerText"), /WW-001 · Desktop check/);
      console.log("Desktop isolation and Studio task preview passed.");
      clearTimeout(timer);
      window.close();
    } catch (error) {
      console.error(error);
      console.error(await window.webContents.executeJavaScript("document.querySelector('#notice').innerText"));
      app.exit(1);
    }
  });
});
require("./desktop.cjs");
