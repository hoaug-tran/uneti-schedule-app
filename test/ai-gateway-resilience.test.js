import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_CONFIG } from "../app/config.js";
import net from "node:net";
import { gatewayFixture, until } from "./helpers/gateway.js";

const ok = res => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ message: { content: "OK" }, done: true })); };

// Raise output limits only in this fixture so OS buffers fill before the byte cap.
test("a client that stops reading cannot retain inference capacity", { timeout: 20000 }, async t => {
  let chunks = 0;
  const f = await gatewayFixture(t, {
    limits: { RESPONSE_BYTES: 32 * 1024 * 1024, RESPONSE_CHARS: 32 * 1024 * 1024, STREAM_DRAIN_TIMEOUT_MS: 150, GATEWAY_TIMEOUT_MS: 15000 },
    handle: (body, req, res, stats) => {
      if (stats.calls > 1) return ok(res);
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      const line = JSON.stringify({ message: { content: "safe ".repeat(6000) }, done: false }) + "\n";
      const send = () => {
        if (res.destroyed) return;
        chunks++;
        if (chunks > 1000) return res.end(JSON.stringify({ done: true }) + "\n");
        if (res.write(line)) timer = setTimeout(send, 1);
        else res.once("drain", send);
      };
      let timer;
      res.once("close", () => clearTimeout(timer));
      send();
    },
  });
  const payload = JSON.stringify({ model: AI_CONFIG.MODEL, messages: [{ role: "user", content: "test" }], stream: true });
  const socket = net.connect(f.port, "127.0.0.1");
  t.after(() => socket.destroy());
  socket.on("error", () => {});
  socket.pause();
  await new Promise(resolve => socket.once("connect", resolve));
  socket.write(`POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(payload)}\r\n\r\n${payload}`);
  await until(() => f.stats.calls === 1, 5000);
  await until(() => f.stats.cancelled === 1, 10000);
  assert.ok(chunks < 1000, "Cancellation must precede upstream completion");
  assert.equal((await f.post()).status, 200);
  assert.equal(f.stats.maxActive, 1, JSON.stringify(f.stats.overlaps));
  assert.equal(f.stderr(), "");
  console.log("SLOW_READER", JSON.stringify({ upstreamChunksBeforeCancel: chunks, upstreamBytesBeforeCancel: chunks * 30000 }));
});

test("repeated upstream failures release every slot and do not leak request admissions", async t => {
  const f = await gatewayFixture(t, {
    env: { UNETI_AI_TRUST_CF_HEADER: "1" },
    limits: { REQUESTS_PER_MINUTE: 100, REQUESTS_PER_IP_HOUR: 100 },
    handle: (body, req, res, stats) => {
      if (stats.calls % 3 === 1) return res.destroy();
      if (stats.calls % 3 === 2) { res.writeHead(200); return res.end('{"error":"PRIVATE_FAILURE"}'); }
      ok(res);
    },
  });
  for (let index = 0; index < 30; index++) {
    const response = await f.post();
    assert.equal(response.status, index % 3 === 2 ? 200 : 502);
    assert.doesNotMatch(await response.text(), /PRIVATE_FAILURE/);
  }
  assert.equal(f.stats.calls, 30);
  // A canceled TCP response may close after the next request arrives on another socket.
  assert.ok(f.stats.overlaps.every(group => group.every(previous => previous.closed && !previous.ended)),
    "Any overlapping predecessor must have been canceled, never completed concurrently");
  assert.equal(f.child.exitCode, null);
  assert.equal(f.stderr(), "");
});

test("deterministic malformed input corpus cannot reach the inference service", async t => {
  const f = await gatewayFixture(t, { limits: { REQUESTS_PER_MINUTE: 1000, INGRESS_REQUESTS_PER_MINUTE: 1000 } });
  const atoms = [null, false, 7, "text", [], {}, { content: "x" }, { role: "system", content: "x" }];
  let count = 0;
  for (const messages of atoms) {
    for (const extra of [{}, { max_tokens: -1 }, { stream: "true" }, { temperature: {} }, { tools: {} }, { response_format: { type: "json_schema", json_schema: { schema: { type: "array" } } } }]) {
      const response = await f.post({ messages, ...extra });
      assert.equal(response.status, 400, JSON.stringify({ messages, ...extra }));
      await response.text();
      count++;
    }
  }
  for (let depth of [9, 50, 500]) {
    const nested = "[".repeat(depth) + "0" + "]".repeat(depth);
    const response = await fetch(f.base + "/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"model":${JSON.stringify(AI_CONFIG.MODEL)},"messages":${nested}}` });
    assert.equal(response.status, 400); await response.text(); count++;
  }
  assert.equal(f.stats.calls, 0);
  assert.equal(f.child.exitCode, null);
  assert.equal((await f.post()).status, 200);
  console.log("MALFORMED_CORPUS", count);
});

test("browser origins and unsupported HTTP methods cannot start inference", async t => {
  const f = await gatewayFixture(t);
  for (const origin of ["null", "https://attacker.invalid", "file://"]) {
    const response = await f.post({}, { headers: { Origin: origin } });
    assert.equal(response.status, 403); await response.text();
  }
  for (const method of ["OPTIONS", "PUT", "PATCH", "DELETE", "HEAD"]) {
    const response = await fetch(f.base + "/v1/chat/completions", { method });
    assert.equal(response.status, 404); await response.text();
  }
  assert.equal(f.stats.calls, 0);
});

test("HTTP framing rejects conflicting lengths, malformed chunks and control characters", async t => {
  const f = await gatewayFixture(t);
  const raw = value => new Promise((resolve, reject) => {
    let output = "";
    const socket = net.connect(f.port, "127.0.0.1", () => socket.end(value));
    const timer = setTimeout(() => { socket.destroy(); reject(Error("HTTP framing timeout")); }, 3000);
    socket.on("data", chunk => output += chunk);
    socket.on("error", reject);
    socket.on("close", () => { clearTimeout(timer); resolve(output); });
  });
  const requests = [
    "POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\nContent-Length: 1\r\n\r\nx",
    "POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\nZZ\r\n{}\r\n0\r\n\r\n",
    "GET /v1/models HTTP/1.1\r\nHost: localhost\r\nX-Test: x\u0000y\r\n\r\n",
  ];
  for (const request of requests) assert.match(await raw(request), /HTTP\/1\.1 400/);
  assert.equal(f.stats.calls, 0);
  assert.equal((await fetch(f.base + "/v1/models")).status, 200);
});

test("mixed sustained traffic remains bounded and recovers after repeated cancellation", { timeout: 180000 }, async t => {
  const f = await gatewayFixture(t, {
    env: { UNETI_AI_TRUST_CF_HEADER: "1" },
    limits: { REQUESTS_PER_HOUR: 1000, REQUESTS_PER_IP_HOUR: 1000, INGRESS_REQUESTS_PER_MINUTE: 1000, REQUESTS_PER_MINUTE: 1000 },
    handle: (body, req, res) => {
      const timer = setTimeout(() => { if (!res.destroyed) ok(res); }, 15);
      res.once("close", () => clearTimeout(timer));
    },
  });
  const statuses = {};
  for (let round = 0; round < 120; round++) {
    await Promise.all(Array.from({ length: 24 }, async (_, index) => {
      const headers = { "CF-Connecting-IP": `198.18.${round}.${index + 1}` };
      if (index % 4 === 0) {
        const r = await fetch(f.base + "/v1/models", { headers }); await r.text();
        assert.equal(r.status, 200);
        return;
      }
      const abort = new AbortController();
      const timer = index % 4 === 1 ? setTimeout(() => abort.abort(), 5) : undefined;
      try {
        const r = await f.post({}, { headers, signal: abort.signal });
        statuses[r.status] = (statuses[r.status] || 0) + 1;
        assert.ok([200, 503].includes(r.status)); await r.text();
      } catch (error) {
        assert.ok(abort.signal.aborted, error.message);
      } finally { clearTimeout(timer); }
    }));
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal((await f.post({}, { headers: { "CF-Connecting-IP": "203.0.113.99" } })).status, 200);
  // A canceled TCP response may close after the next request arrives on another socket.
  assert.ok(f.stats.overlaps.every(group => group.every(previous => previous.closed && !previous.ended)),
    "Any overlapping predecessor must have been canceled, never completed concurrently");
  assert.equal(f.child.exitCode, null);
  assert.equal(f.stderr(), "");
  if (process.platform === "linux") {
    const { readdir } = await import("node:fs/promises");
    const openFiles = (await readdir(`/proc/${f.child.pid}/fd`)).length;
    assert.ok(openFiles < 100, `Open file descriptors: ${openFiles}`);
    assert.ok(f.peakRssBytes() < 192 * 1024 * 1024);
    console.log("MIXED_SOAK", JSON.stringify({ requests: 2880, statuses, openFiles, peakRssBytes: f.peakRssBytes(), cancelledUpstream: f.stats.cancelled, peakOpenUpstreamResponses: f.stats.maxActive, cancellationOverlaps: f.stats.overlaps.length }));
  }
});

test("pipelined requests cannot bypass the per-socket request budget", async t => {
  const f = await gatewayFixture(t, { limits: { SOCKET_REQUESTS: 5 } });
  const output = await new Promise((resolve, reject) => {
    let data = "";
    const socket = net.connect(f.port, "127.0.0.1", () => socket.write("GET /v1/models HTTP/1.1\r\nHost: localhost\r\n\r\n".repeat(40)));
    const timer = setTimeout(() => { socket.destroy(); reject(Error("Pipeline timeout")); }, 3000);
    socket.on("data", chunk => { data += chunk; if (data.split("HTTP/1.1 ").length > 40) socket.destroy(); });
    socket.on("error", reject);
    socket.on("close", () => { clearTimeout(timer); resolve(data); });
  });
  assert.equal((output.match(/HTTP\/1\.1 200 /g) || []).length, 5);
  assert.equal((output.match(/HTTP\/1\.1 503 /g) || []).length, 35);
  assert.equal(f.stats.calls, 0);
  assert.equal((await fetch(f.base + "/v1/models")).status, 200);
});

test("trickling a body cannot extend its absolute upload deadline", { timeout: 10000 }, async t => {
  const f = await gatewayFixture(t, { limits: { QUEUE_TIMEOUT_MS: 1000, HEADERS_TIMEOUT_MS: 1000 } });
  const result = await new Promise((resolve, reject) => {
    let output = "", sent = 0;
    const socket = net.connect(f.port, "127.0.0.1", () => socket.write("POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n"));
    const drip = setInterval(() => { if (!socket.destroyed) { socket.write(" "); sent++; } }, 40);
    const timer = setTimeout(() => { socket.destroy(); reject(Error("Upload deadline failed")); }, 5000);
    socket.on("data", chunk => output += chunk);
    socket.on("error", () => {});
    socket.on("close", () => { clearInterval(drip); clearTimeout(timer); resolve({ output, sent }); });
  });
  assert.match(result.output, /HTTP\/1\.1 408/);
  assert.ok(result.sent > 5);
  assert.equal(f.stats.calls, 0);
  assert.equal((await f.post()).status, 200);
});

test("unsafe upstream configurations fail closed before the gateway starts", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  for (const url of ["https://127.0.0.1:11434", "http://example.invalid", "http://127.0.0.1:11434/api/chat", "http://user:pass@127.0.0.1:11434", "http://127.0.0.1:11434/?x=1", "http://127.0.0.1:11434/#fragment", "file:///etc/passwd"]) {
    await assert.rejects(run(process.execPath, ["scripts/ai-gateway.js"], { env: { ...process.env, OLLAMA_URL: url, UNETI_AI_PORT: "0" }, timeout: 3000 }), error => error.code === 1 && /Only a loopback Ollama upstream is allowed/.test(error.stderr));
  }
});

test("adversarial whitespace in model output cannot block the gateway event loop", { timeout: 8000 }, async t => {
  const variants = ["password" + " ".repeat(200000) + "x y", "a".repeat(200000) + " "];
  let variant = 0;
  const f = await gatewayFixture(t, { handle: (body, req, res) => {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.end(JSON.stringify({ message: { content: variants[variant++] }, done: true }) + "\n");
  } });
  const abort = new AbortController();
  t.after(() => abort.abort());
  for (let index = 0; index < variants.length; index++) {
    const response = await f.post({ stream: true }, { signal: abort.signal });
    const consumed = response.text().catch(() => "");
    await until(() => f.stats.calls === index + 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    const health = await fetch(f.base + "/v1/models", { signal: AbortSignal.timeout(1500) });
    assert.equal(health.status, 200);
    assert.match(await consumed, /Inference request failed/);
    assert.equal(f.child.exitCode, null);
  }
});

test("model list reflects what Ollama has installed and shares one probe", async t => {
  const f = await gatewayFixture(t, { env: { UNETI_AI_MODEL_ALIASES: "missing-model" } });
  const lists = await Promise.all(Array.from({ length: 5 }, () => fetch(f.base + "/v1/models").then(r => r.json())));
  for (const list of lists) assert.deepEqual(list.data.map(row => row.id), [AI_CONFIG.MODEL]);
  assert.equal(f.stats.modelChecks, 1);
});

test("model list fails when Ollama cannot answer", async t => {
  const f = await gatewayFixture(t, { models: null });
  assert.equal((await fetch(f.base + "/v1/models")).status, 503);
});
