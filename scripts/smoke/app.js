import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const EXECUTABLE = fileURLToPath(
  new URL("../../target/debug/uneti-schedule-widget.exe", import.meta.url)
);
const AUTOMATION = fileURLToPath(new URL("./automation.ps1", import.meta.url));
const POLL_MS = 80;
const TIMEOUT_MS = 15000;
const FOCUS_MS = 300;

export const KEYS = { TAB: 0x09, ENTER: 0x0d, ESCAPE: 0x1b, DOWN: 0x28 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function poll(description, probe) {
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await Promise.resolve()
      .then(probe)
      .catch(() => null);
    if (value) return value;
    await sleep(POLL_MS);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

function openChannel(child, isAnswer = () => true) {
  const waiting = [];
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    if (isAnswer(line)) waiting.shift()?.(line);
  });
  return (request) =>
    new Promise((resolve) => {
      waiting.push(resolve);
      child.stdin.write(`${request}\n`);
    });
}

export function startApp(env) {
  const app = spawn(EXECUTABLE, { env: { ...process.env, ...env } });
  let output = "";
  for (const stream of [app.stdout, app.stderr])
    stream.on("data", (chunk) => (output += chunk));
  const askApp = openChannel(app, (line) => !line.startsWith("["));
  const helper = spawn("pwsh", ["-NoProfile", "-File", AUTOMATION, String(app.pid)], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const askHelper = openChannel(helper);

  const request = async (action, details = {}) => {
    const { result, error } = JSON.parse(await askHelper(JSON.stringify({ action, ...details })));
    if (error) throw new Error(error);
    return result;
  };
  const isRunning = () => app.exitCode === null;
  const exists = (id) => request("exists", { id });
  const key = (code) => request("key", { key: code });
  const waitFor = (id) => poll(id, () => exists(id));
  const use = async (action, id, details) => {
    const done = await poll(`${id} to allow "${action}"`, async () => ({
      result: await request(action, { id, ...details }),
    }));
    return done.result;
  };

  return {
    exists,
    key,
    waitFor,
    isRunning,
    isVisible: () => request("isVisible"),
    box: (id) => use("box", id),
    press: (id) => use("press", id),
    value: (id) => use("value", id),
    fill: (id, text) => use("fill", id, { text }),
    text: () => request("texts"),
    waitForText: (text) =>
      poll(`"${text}"`, async () => (await request("texts")).includes(text)),
    type: async (id, text) => {
      await use("focus", id);
      await sleep(FOCUS_MS);
      await request("type", { text });
    },
    screenshot: (file) => askApp(path.resolve(file)),
    openAgain: (...args) =>
      new Promise((resolve) =>
        spawn(EXECUTABLE, args, { env: { ...process.env, ...env } }).once("exit", resolve)
      ),
    exitCode: () => app.exitCode,
    output: () => output,
    stop: () => {
      helper.kill();
      if (isRunning()) app.kill();
    },
  };
}
