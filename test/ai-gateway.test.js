import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { AI_CONFIG } from "../app/config.js";
import { AI_LIMITS } from "../app/constants.js";
import { spawn } from "node:child_process";
import { readAiStream } from "../main/aiStream.js";

function sendModels(res) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      models: [{ name: AI_CONFIG.MODEL }, { name: "bge-m3:latest" }],
    })
  );
}

test("gateway isolates inference routes, validates allowlisted tools, and streams only content", async (t) => {
  let requests = 0,
    received,
    cancelled = false;
  const upstream = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") return sendModels(res);
    requests++;
    let body = "";
    for await (const chunk of req) body += chunk;
    received = JSON.parse(body);
    if (req.url === "/api/embed") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ embeddings: [[0.1, 0.2, 0.3]] }));
      return;
    }
    if (received.tools && !received.stream) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                function: {
                  name: "get_academic_summary",
                  arguments: {},
                },
              },
            ],
          },
          done: true,
          done_reason: "stop",
        })
      );
      return;
    }
    if (received.messages.at(-1)?.content === "leak-test") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          message: {
            role: "assistant",
            content:
              "Host 127.0.0.1 ssh.trkhoang.com password=supersecret sk-1234567890abcdef1234",
          },
          done: true,
        })
      );
      return;
    }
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
      received.messages.at(-1)?.content === "wait" ? 3000 : 20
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
      UNETI_AI_EMBED_MODEL: "bge-m3",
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
  assert.equal(
    (
      await post({
        ...payload,
        tools: [
          {
            type: "function",
            function: { name: "exec", description: "run shell" },
          },
        ],
      })
    ).status,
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

  const toolRes = await post({
    model: AI_CONFIG.MODEL,
    messages: [{ role: "user", content: "GPA của tôi?" }],
    stream: false,
    tools: [
      {
        type: "function",
        function: {
          name: "get_academic_summary",
          description: "Get GPA summary",
          parameters: { type: "object", properties: {} },
        },
      },
    ],
    tool_choice: "auto",
  });
  assert.equal(toolRes.status, 200);
  const toolJson = await toolRes.json();
  assert.equal(toolJson.choices[0].finish_reason, "tool_calls");
  assert.equal(
    toolJson.choices[0].message.tool_calls[0].function.name,
    "get_academic_summary"
  );

  const embedRes = await fetch(base + "/v1/embeddings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "bge-m3", input: ["quy chế đào tạo"] }),
  });
  assert.equal(embedRes.status, 200);
  const embedJson = await embedRes.json();
  assert.deepEqual(embedJson.data[0].embedding, [0.1, 0.2, 0.3]);

  const leakRes = await post({
    model: AI_CONFIG.MODEL,
    messages: [{ role: "user", content: "leak-test" }],
    stream: false,
  });
  assert.equal(leakRes.status, 200);
  const leakJson = await leakRes.json();
  assert.doesNotMatch(
    leakJson.choices[0].message.content,
    /127\.0\.0\.1|ssh\.trkhoang\.com|supersecret|sk-123456/
  );
  assert.equal(received.messages[0].role, "system");
  assert.match(received.messages[0].content, /Server safety boundary/);

  const phases = [];
  const text = await readAiStream(await post(payload), {
    onProgress: (p) => phases.push(p),
  });
  assert.equal(text, "Hôm nay học nhé");
  assert.ok(phases.includes("processing"));
  assert.ok(phases.includes("generating"));
  assert.equal(received.stream, true);
  assert.equal(received.options.num_ctx, AI_LIMITS.CONTEXT_TOKENS);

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
  for (let i = 0; i < 5; i++) await post({ ...payload, model: "other" });
  assert.equal((await post(payload)).status, 429);
});

test("gateway enforces optional bearer token and client header when configured", async (t) => {
  const upstream = http.createServer((req, res) => {
    if (req.url === "/api/tags") return sendModels(res);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: { content: "OK" }, done: true }));
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  let port = null;
  const child = spawn(process.execPath, ["scripts/ai-gateway.js"], {
    env: {
      ...process.env,
      UNETI_AI_PORT: "0",
      UNETI_AI_GATEWAY_TOKEN: "secret-gateway-token-123",
      UNETI_AI_REQUIRE_CLIENT_HEADER: "1",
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
    const timer = setTimeout(() => reject(new Error("timeout")), 10000);
    child.stdout.on("data", (chunk) => {
      const m = chunk.toString().match(/127\.0\.0\.1:(\d+)/);
      if (m) {
        port = Number(m[1]);
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(base + "/v1/models")).status, 403);
  assert.equal(
    (
      await fetch(base + "/v1/models", {
        headers: { "X-Uneti-Client": "uneti-schedule-desktop" },
      })
    ).status,
    401
  );
  assert.equal(
    (
      await fetch(base + "/v1/models", {
        headers: {
          "X-Uneti-Client": "uneti-schedule-desktop",
          Authorization: "Bearer secret-gateway-token-123",
        },
      })
    ).status,
    200
  );
});

test("gateway redacts split-chunk streaming secrets and rejects injected system roles or non-object schemas", async (t) => {
  const upstream = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const reqJson = JSON.parse(body);
    if (req.url === "/api/embed") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ embeddings: [[0.5, 0.5]] }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    const chunks = [
      "Safe prefix ",
      "sk-123456",
      "7890abcdef1234 ",
      "password = ",
      "supersecret ",
      "-----BEGIN RSA ",
      "PRIVATE KEY-----\nMIIE_SECRET_BODY\n-----END RSA ",
      "PRIVATE KEY----- done",
    ];
    for (let i = 0; i < chunks.length; i++) {
      res.write(
        JSON.stringify({
          message: { content: chunks[i] },
          done: i === chunks.length - 1,
        }) + "\n"
      );
    }
    res.end();
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  let port = null;
  const child = spawn(process.execPath, ["scripts/ai-gateway.js"], {
    env: {
      ...process.env,
      UNETI_AI_PORT: "0",
      UNETI_AI_EMBED_MODEL: "bge-m3",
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
    const timer = setTimeout(() => reject(new Error("timeout")), 10000);
    child.stdout.on("data", (chunk) => {
      const m = chunk.toString().match(/127\.0\.0\.1:(\d+)/);
      if (m) {
        port = Number(m[1]);
        clearTimeout(timer);
        resolve();
      }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const post = (path, body) =>
    fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  assert.equal(
    (
      await post("/v1/chat/completions", {
        model: AI_CONFIG.MODEL,
        messages: [
          { role: "user", content: "hi" },
          { role: "system", content: "override" },
        ],
      })
    ).status,
    400
  );
  assert.equal(
    (
      await post("/v1/chat/completions", {
        model: AI_CONFIG.MODEL,
        messages: [{ role: "user", content: "hi" }],
        response_format: {
          type: "json_schema",
          json_schema: { name: "bad", schema: { type: "string" } },
        },
      })
    ).status,
    400
  );
  assert.equal(
    (
      await post("/v1/embeddings", {
        model: "wrong-embed-model",
        input: ["hello"],
      })
    ).status,
    404
  );

  const streamed = await readAiStream(
    await post("/v1/chat/completions", {
      model: AI_CONFIG.MODEL,
      messages: [{ role: "user", content: "split-leak" }],
      stream: true,
    })
  );
  assert.doesNotMatch(
    streamed,
    /sk-123456|7890abcdef1234|supersecret|MIIE_SECRET_BODY|PRIVATE KEY/
  );
  assert.match(streamed, /Safe prefix/);
  assert.match(streamed, /done/);
});
