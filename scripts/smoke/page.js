const POLL_MS = 80;
const TIMEOUT_MS = 15000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function poll(description, probe) {
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await Promise.resolve(probe()).catch(() => null);
    if (value) return value;
    await sleep(POLL_MS);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

export async function connect(port, urlPattern) {
  const target = await poll(`page ${urlPattern}`, async () => {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    return targets.find(({ type, url }) => type === "page" && urlPattern.test(url));
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
  const evaluate = async (expression) => {
    const { result } = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result?.exceptionDetails)
      throw new Error(result.exceptionDetails.exception?.description ?? "Script failed");
    return result?.result?.value;
  };
  return {
    evaluate,
    waitFor: (expression) => poll(expression, () => evaluate(expression)),
    click: (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`),
    screenshot: async () => {
      const { result } = await send("Page.captureScreenshot", { format: "png" });
      return Buffer.from(result.data, "base64");
    },
    close: () => socket.close(),
  };
}

export { poll, sleep };
