function studioURL(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid Studio port");
  return "http://127.0.0.1:" + port + "/";
}

function githubLink(value) {
  return /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/(?:tree\/(?:feature|sprint|fix)\/[a-z0-9_-]+|pull\/[1-9]\d*)$/.test(value)
    && new URL(value).href === value;
}

function restrict(contents, home, external) {
  contents.session.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
  contents.session.setPermissionCheckHandler(() => false);
  contents.setWindowOpenHandler(() => ({action:"deny"}));
  contents.on("will-attach-webview", event => event.preventDefault());
  contents.on("will-redirect", event => event.preventDefault());
  contents.on("will-navigate", (event) => {
    const {url} = event;
    if (url === home || url.startsWith(home + "#")) return;
    event.preventDefault();
    if (githubLink(url)) external(url);
  });
}

module.exports = { studioURL, githubLink, restrict };
