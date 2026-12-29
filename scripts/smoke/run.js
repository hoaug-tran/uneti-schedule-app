import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, poll } from "./page.js";
import { startUnetiServer } from "./uneti-server.js";

const DEBUG_PORT = 9355;
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const APP = path.join(ROOT, "src-tauri/target/debug/uneti-schedule-widget.exe");
const screenshotDir = process.argv[2];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uneti-smoke-"));
const server = await startUnetiServer(dir);
const app = spawn(APP, {
  env: {
    ...process.env,
    UNETI_TEST_USER_DATA: dir,
    UNETI_TEST_SERVER: `127.0.0.1:${server.port}`,
    UNETI_KEEP_OPEN: "1",
    UNETI_BROWSER_ARGS: [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--host-resolver-rules="MAP *.uneti.edu.vn 127.0.0.1:${server.port}"`,
      "--ignore-certificate-errors",
    ].join(" "),
  },
});
let output = "";
app.stdout.on("data", (chunk) => (output += chunk));
app.stderr.on("data", (chunk) => (output += chunk));

const stored = (file) => path.join(dir, "store", file);
const exited = new Promise((_, reject) =>
  app.once("exit", (code) => reject(new Error(`The app stopped with code ${code}`)))
);
exited.catch(() => {});
let page;

async function step(name, run) {
  await run();
  if (screenshotDir) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    if (app.exitCode === null)
      fs.writeFileSync(path.join(screenshotDir, `${name.replaceAll(" ", "-")}.png`), await page.screenshot());
  }
  console.log(`ok   ${name}`);
}

try {
  page = await Promise.race([connect(DEBUG_PORT, /tauri\.localhost/), exited]);

  await step("asks a new user to sign in", async () => {
    await page.waitFor(`document.getElementById("login-required-toast")`);
    assert.equal(await page.evaluate("scheduleAPI.cookiesExists()"), false);
  });

  await step("signs in and shows this week", async () => {
    await page.evaluate("widgetAPI.login()");
    await page.waitFor(`document.querySelectorAll(".calendar .item, .calendar [class*=event], .calendar [class*=class]").length > 0`);
    assert.equal(await page.evaluate("scheduleAPI.cookiesExists()"), true);
    assert.ok(!fs.readFileSync(stored("cookies.dat"), "utf8").includes("access_token"));
  });

  await step("moves to another week", async () => {
    const week = await page.evaluate("widgetAPI.fetchWeek(1)");
    assert.ok(week.weekStart && !week.stale && Array.isArray(week.data));
  });

  await step("rejects invalid requests", async () => {
    for (const call of [
      "widgetAPI.fetchWeek(9999)",
      `scheduleAPI.load("not a date")`,
      "widgetAPI.resizeHeight(0)",
      `academicAPI.plan("best")`,
      `appAPI.openExternal("file:///C:/Windows")`,
    ])
      assert.equal(await page.evaluate(`${call}.then(() => "accepted", () => "refused")`), "refused", call);
  });

  await step("shows results and gpa plans", async () => {
    await page.click("#btn-gpa");
    await page.waitFor(`document.querySelector(".gpa-panel")`);
    const plan = await page.evaluate(`academicAPI.plan("good")`);
    assert.equal(plan.ok, true);
    const simulated = await page.evaluate("academicAPI.simulate({})");
    assert.equal(simulated.ok, true);
  });

  await step("keeps saved data when the session expires", async () => {
    server.isSessionExpired = true;
    const refreshed = await page.evaluate("widgetAPI.refresh()");
    assert.deepEqual(refreshed, { ok: false, auth: true });
    await page.waitFor(`document.getElementById("login-required-toast")`);
    assert.ok(fs.existsSync(stored("schedules.json")));
    server.isSessionExpired = false;
  });

  await step("erases everything on sign out", async () => {
    await page.evaluate("widgetAPI.logout()");
    assert.deepEqual(fs.readdirSync(path.join(dir, "store")), []);
    assert.equal(await page.evaluate("scheduleAPI.cookiesExists()"), false);
  });

  await step("quits", async () => {
    page.evaluate("widgetAPI.quit()").catch(() => {});
    await poll("the app to exit", () => app.exitCode !== null);
    assert.equal(app.exitCode, 0);
  });
} catch (error) {
  console.error(error);
  console.error(output.slice(-4000));
  process.exitCode = 1;
} finally {
  page?.close();
  server.close();
  if (app.exitCode === null) app.kill();
  await poll("the profile to be released", () => {
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  }).catch(() => {});
}
