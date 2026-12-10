import { pathToFileURL } from "node:url";
import { createApp, startServer } from "./app.js";

const app = createApp();

export function bootServer() {
  const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
  if (import.meta.url === entryHref) {
    process.on("unhandledRejection", (reason) => {
      console.error("[Server] Unhandled promise rejection:", reason);
    });
    startServer(app);
  }
  return app;
}

bootServer();

export default app;
