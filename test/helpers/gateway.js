import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { AI_LIMITS, AI_ALLOWED_TOOLS } from "../../app/constants.js";
import { AI_CONFIG } from "../../app/config.js";

export async function gatewayFixture(t, { handle, limits = {}, env = {}, models = [AI_CONFIG.MODEL] } = {}) {
  let active = 0;
  const openResponses = new Set();
  const stats = { calls: 0, modelChecks: 0, maxActive: 0, received: [], cancelled: 0, overlaps: [] };
  const upstream = http.createServer(async (req, res) => {
    if (req.url === "/api/tags") {
      stats.modelChecks++;
      res.writeHead(models ? 200 : 503, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ models: (models || []).map(name => ({ name })) }));
    }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    stats.calls++;
    stats.received.push(body);
    if (active) stats.overlaps.push([...openResponses]);
    const state = { ended: false, closed: false };
    openResponses.add(state);
    active++;
    stats.maxActive = Math.max(active, stats.maxActive);
    res.on("close", () => { state.ended = res.writableEnded; state.closed = true; openResponses.delete(state); active--; if (!res.writableEnded) stats.cancelled++; });
    if (handle) return handle(body, req, res, stats);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ message: { content: "OK" }, done: true }));
  });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  const dir = await mkdtemp(path.join(tmpdir(), "uneti-gateway-test-"));
  await mkdir(path.join(dir, "app"));
  await mkdir(path.join(dir, "scripts"));
  await writeFile(path.join(dir, "package.json"), '{"type":"module"}');
  await writeFile(path.join(dir, "app/config.js"), `export const AI_CONFIG=${JSON.stringify(AI_CONFIG)};`);
  await writeFile(path.join(dir, "app/constants.js"), `export const AI_LIMITS=${JSON.stringify({ ...AI_LIMITS, ...limits })}; export const AI_ALLOWED_TOOLS=${JSON.stringify(AI_ALLOWED_TOOLS)};`);
  await writeFile(path.join(dir, "scripts/ai-gateway.js"), await readFile(new URL("../../scripts/ai-gateway.js", import.meta.url)));
  const child = spawn(process.execPath, [path.join(dir, "scripts/ai-gateway.js")], {
    env: { ...process.env, UNETI_AI_GATEWAY_TOKEN: "", UNETI_AI_REQUIRE_CLIENT_HEADER: "0", UNETI_AI_TRUST_CF_HEADER: "0", ...env,
      UNETI_AI_PORT: "0", OLLAMA_URL: `http://127.0.0.1:${upstream.address().port}` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let peakRssBytes = 0;
  let memorySample;
  if (process.platform === "linux") {
    memorySample = setInterval(async () => {
      try {
        const status = await readFile(`/proc/${child.pid}/status`, "utf8");
        peakRssBytes = Math.max(peakRssBytes, Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] || 0) * 1024);
      } catch {}
    }, 50);
    memorySample.unref();
  }
  let stderr = "";
  child.stderr.on("data", data => { stderr = (stderr + data).slice(-4000); });
  t.after(async () => {
    const stopped = new Promise(resolve => { if (child.exitCode !== null) resolve(); else child.once("exit", resolve); });
    clearInterval(memorySample);
    child.kill();
    upstream.closeAllConnections();
    upstream.close();
    await stopped;
    await rm(dir, { recursive: true, force: true });
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Gateway startup timed out")), 5000);
    child.once("error", reject);
    child.once("exit", code => { clearTimeout(timer); reject(Error(`Gateway exited ${code}: ${stderr}`)); });
    child.stdout.on("data", data => {
      const match = data.toString().match(/127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const post = (body = {}, { headers, signal, route = "/v1/chat/completions" } = {}) => fetch(base + route, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ model: AI_CONFIG.MODEL, messages: [{ role: "user", content: "test" }], stream: false, ...body }), signal,
  });
  return { base, port, child, stats, post, peakRssBytes: () => peakRssBytes, stderr: () => stderr };
}

export const until = async (predicate, timeout = 1500) => {
  const end = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() >= end) throw Error("Condition timed out");
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};
