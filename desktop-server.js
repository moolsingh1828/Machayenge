import { studio } from "./studio.js";

// Keep process.execPath pointing to Node for syntax checks and approved tests.
if (!process.send) throw Error("Start with npm run desktop.");
const server = studio();
process.once("disconnect", () => {
  server.close();
  server.closeIdleConnections();
  // Let active writes finish before exiting. Model calls have a five-minute limit.
  setTimeout(() => process.exit(1), 310000).unref();
});
server.listen(0, "127.0.0.1", () => {
  if (process.connected) process.send(server.address().port);
  else server.close();
});
