const { spawn } = require("node:child_process");
const path = require("node:path");
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require("electron"), [__filename], {
    env,
    windowsHide: true,
    stdio: "inherit",
  });
  child.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
} else {
  const { app } = require("electron");
  app.setPath("userData", path.resolve(__dirname, "../tmp/ai/live-profile"));
  app
    .whenReady()
    .then(async () => {
      const { fetchAi } = await import("../main/aiNetwork.js");
      globalThis.fetch = fetchAi;
      await import("./ai-smoke.js");
      app.quit();
    })
    .catch((error) => {
      console.error(error.message);
      app.exit(1);
    });
}
