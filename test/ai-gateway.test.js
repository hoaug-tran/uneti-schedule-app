import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AI_CONFIG } from "../app/config.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readAiStream } from "../main/aiStream.js";
test("gateway isolates inference routes, validates input and streams only content", async (t) => {
  let requests = 0,
    received,
    cancelled = false;
  const upstream = http.createServer(async (req, res) => {
    requests++;
    let body = "";
    for await (const chunk of req) body += chunk;
    received = JSON.parse(body);
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.write(
      JSON.stringify({
        message: { thinking: "PRIVATE REASONING", content: "Hôm nay " },
      }) + "\n"
    );
    const timer = setTimeout(
      () =>
        res.end(
          JSON.stringify({ message: { content: "học nhé" }, done: true })
        ),
      received.messages[0].content === "wait" ? 3000 : 20
    );
    res.on("close", () => {
      clearTimeout(timer);
      if (!res.writableEnded) cancelled = true;
    });
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  let port = null;
  const child = spawn(process.execPath, ["scripts/ai-gateway.js"], {
    env: {
      ...process.env,
      UNETI_AI_PORT: "0",
      OLLAMA_URL: `http://127.0.0.1:${upstream.address().port}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => {
    child.kill();
    upstream.closeAllConnections();
    upstream.close();
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("gateway startup timeout")),
      10000
    );
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`gateway exited prematurely with code ${code}`));
    });
    child.stdout.on("data", (chunk) => {
      const match = chunk.toString().match(/127\.0\.0\.1:(\d+)/);
      if (match) {
        port = Number(match[1]);
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const post = (body, signal) =>
    fetch(base + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  const payload = {
    model: AI_CONFIG.MODEL,
    messages: [{ role: "user", content: "Hôm nay thế nào" }],
    stream: true,
  };
  assert.equal(
    (await fetch(base + "/api/pull", { method: "POST" })).status,
    404
  );
  assert.equal(
    (
      await fetch(base + "/v1/models", {
        headers: { Origin: "https://evil.example" },
      })
    ).status,
    403
  );
  assert.equal(
    (await post({ ...payload, tools: [{ name: "exec" }] })).status,
    400
  );
  assert.equal((await post({ ...payload, model: "other" })).status, 404);
  assert.equal(
    (
      await post({
        ...payload,
        response_format: {
          type: "json_schema",
          json_schema: { schema: { $ref: "http://evil" } },
        },
      })
    ).status,
    400
  );
  assert.equal(requests, 0);
  const phases = [];
  const text = await readAiStream(await post(payload), {
    onProgress: (p) => phases.push(p),
  });
  assert.equal(text, "Hôm nay học nhé");
  assert.ok(phases.includes("processing"));
  assert.ok(phases.includes("generating"));
  assert.equal(received.stream, true);
  assert.equal(received.options.num_ctx, 4096);
  assert.equal(requests, 1);
  const controller = new AbortController();
  await assert.rejects(
    readAiStream(
      await post(
        { ...payload, messages: [{ role: "user", content: "wait" }] },
        controller.signal
      ),
      { signal: controller.signal, onDelta: () => controller.abort() }
    )
  );
  for (let i = 0; i < 30 && !cancelled; i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(cancelled, true, "Disconnect must cancel upstream generation");
  assert.equal(
    await readAiStream(await post(payload)),
    "Hôm nay học nhé",
    "The cancelled request must release its slot"
  );
  for (let i = 0; i < 9; i++) await post({ ...payload, model: "other" });
  assert.equal((await post(payload)).status, 429);
});
