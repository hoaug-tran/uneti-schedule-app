import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ANSWER, API_KEY, startAiServer } from "./ai-server.js";
import { KEYS, poll, startApp } from "./app.js";
import { startUnetiServer } from "./uneti-server.js";

const SLEEP_DELAY_MS = 1500;
const OPINION_QUESTION = "Nhận xét kết quả học tập của tao";
const DRAFT = "câu đang gõ dở";
const screenshotDir = process.argv[2];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uneti-smoke-"));
const server = await startUnetiServer(dir);
const aiServer = await startAiServer();
const app = startApp({
  UNETI_TEST_USER_DATA: dir,
  UNETI_TEST_SERVER: `127.0.0.1:${server.port}`,
  UNETI_UNATTENDED: "1",
  UNETI_SLEEP_DELAY_MS: String(SLEEP_DELAY_MS),
  UNETI_BROWSER_ARGS: [
    `--host-resolver-rules="MAP *.uneti.edu.vn 127.0.0.1:${server.port}"`,
    "--ignore-certificate-errors",
  ].join(" "),
});

const stored = (file) => path.join(dir, "store", file);
const readStored = (file) => fs.readFileSync(stored(file), "utf8");

async function step(name, run) {
  const start = Date.now();
  await run();
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  if (screenshotDir && app.isRunning()) {
    fs.mkdirSync(screenshotDir, { recursive: true });
    const file = path.join(screenshotDir, `${name.replaceAll(" ", "-")}.png`);
    assert.equal(await app.screenshot(file), "saved");
  }
  console.log(`ok   ${name} (${seconds}s)`);
}

async function shownWeek() {
  const lines = (await app.text()).split("\n");
  return lines.find((line) => line.startsWith("Tuần:"));
}

async function ask(question) {
  await app.fill("chat-question", question);
  await app.press("chat-send");
}

try {
  await step("asks a new user to sign in", async () => {
    await app.waitForText("Đăng nhập");
    assert.equal(await app.exists("refresh"), false);
    assert.equal(await app.exists("login-toast"), false);
  });

  await step("signs in and shows this week", async () => {
    await app.press("account");
    await app.waitFor("refresh");
    await app.waitForText("Cấu trúc dữ liệu");
    assert.ok(!readStored("cookies.dat").includes("access_token"));
  });

  await step("moves between weeks", async () => {
    const thisWeek = await shownWeek();
    await app.press("next-week");
    await poll("the next week", async () => (await shownWeek()) !== thisWeek);
    await app.press("current-week");
    await poll("this week", async () => (await shownWeek()) === thisWeek);
  });

  await step("speaks english and back", async () => {
    await app.press("language");
    await app.waitForText("Logout");
    await app.press("language");
    await app.waitForText("Đăng xuất");
  });

  await step("shows results and simulates a score", async () => {
    await app.press("grades");
    await app.waitFor("grades-target");
    const [name, score] = [await app.box("course-001999"), await app.box("score-001203")];
    assert.ok(name.right <= score.left, "A long course name covers the other columns");
    await app.fill("score-001203", "9,2");
    await app.type("score-001203", "");
    await app.key(KEYS.ENTER);
    await app.waitFor("grades-reset");
    await app.press("course-001203");
    await app.waitFor("course-back");
    await app.key(KEYS.ESCAPE);
    await app.waitFor("grades-target");
  });

  await step("connects to a custom model", async () => {
    const { endpoint, model, apiKey } = aiServer.connection;
    await app.press("assistant");
    await app.press("chat-settings-toggle");
    await app.press("chat-mode");
    await app.key(KEYS.DOWN);
    await app.key(KEYS.ENTER);
    await app.waitFor("chat-endpoint");
    await app.fill("chat-endpoint", endpoint);
    await app.fill("chat-model", model);
    await app.type("chat-key", apiKey);
    await app.press("chat-test");
    await app.waitForText("Kết nối thành công");
    await app.press("chat-save");
    await app.waitFor("chat-question");
    assert.ok(!fs.readFileSync(path.join(dir, "config.json"), "utf8").includes(API_KEY));
  });

  await step("answers from saved data without a model", async () => {
    aiServer.chats = 0;
    await ask("GPA của mình bao nhiêu?");
    await app.waitForText("GPA tích lũy của bạn là");
    assert.equal(aiServer.chats, 0);
  });

  await step("corrects a model that invents numbers", async () => {
    await ask(OPINION_QUESTION);
    await app.waitForText(ANSWER);
    assert.ok(!readStored("ai-chats.json").includes("Bạn"));
  });

  await step("stops an answer", async () => {
    aiServer.isSilent = true;
    await ask(OPINION_QUESTION);
    await poll("the model to be asked", () => aiServer.waiting);
    await app.press("chat-stop");
    await app.waitFor("chat-send");
    aiServer.isSilent = false;
  });

  await step("wakes up as it was left", async () => {
    await app.fill("chat-question", DRAFT);
    await app.press("minimize");
    await poll("the window to hide", async () => !(await app.isVisible()));
    await new Promise((resolve) => setTimeout(resolve, SLEEP_DELAY_MS * 2));
    assert.equal(await app.openAgain(), 0);
    await app.waitFor("chat-question");
    assert.equal(await app.value("chat-question"), DRAFT);
    await app.waitForText(ANSWER);
  });

  await step("keeps saved data when the session expires", async () => {
    await app.key(KEYS.ESCAPE);
    server.isSessionExpired = true;
    await app.press("refresh");
    await app.waitFor("login-toast");
    await poll("a single message", async () => !(await app.exists("action-toast")));
    assert.ok(fs.existsSync(stored("schedules.json")));
    server.isSessionExpired = false;
    await app.press("login-toast");
    await poll("the new session", async () => !(await app.exists("login-toast")));
  });

  await step("erases everything on sign out", async () => {
    await app.press("account");
    await poll("the sign out", async () => !(await app.exists("refresh")));
    assert.deepEqual(fs.readdirSync(path.join(dir, "store")), []);
    assert.ok(!fs.readFileSync(path.join(dir, "config.json"), "utf8").includes("encrypted"));
  });

  await step("quits when the installer asks", async () => {
    assert.equal(await app.openAgain("--quit"), 0);
    await poll("the app to exit", () => !app.isRunning());
    assert.equal(app.exitCode(), 0);
  });
} catch (error) {
  console.error(error);
  console.error(await app.text().catch(() => "The window is hidden"));
  console.error(app.output().slice(-4000));
  process.exitCode = 1;
} finally {
  app.stop();
  server.close();
  aiServer.close();
  await poll("the profile to be released", () => {
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  }).catch(() => {});
}
