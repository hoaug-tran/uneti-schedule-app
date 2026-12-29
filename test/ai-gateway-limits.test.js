import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

test("gateway caps sockets and expires incomplete request bodies", { timeout: 22000 }, async (t) => {
  let port;
  let output = "";
  const child = spawn(process.execPath, ["scripts/ai-gateway.js"], {
    env: { ...process.env, UNETI_AI_PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  child.stdout.on("data", (chunk) => {
    output += chunk;
    port = Number(output.match(/127\.0\.0\.1:(\d+)/)?.[1]);
  });
  for (let attempt = 0; !port && attempt < 100; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(port, "Gateway must start");
  const requests = [];
  t.after(() => requests.forEach((request) => request.destroy()));
  let closed = 0;
  const openIncompleteRequest = () => {
    const request = http.request({
      host: "127.0.0.1", port, path: "/v1/chat/completions", method: "POST",
      headers: { "Content-Type": "application/json", "Transfer-Encoding": "chunked" },
    });
    request.on("error", () => {});
    request.on("close", () => closed++);
    request.flushHeaders();
    requests.push(request);
    return request;
  };
  const first = openIncompleteRequest();
  const firstClosed = new Promise((resolve) => first.once("close", resolve));
  await new Promise((resolve) => first.once("socket", (socket) => {
    if (socket.connecting) socket.once("connect", resolve);
    else resolve();
  }));
  for (let index = 1; index < 80; index++) openIncompleteRequest();
  for (let attempt = 0; closed < 16 && attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(closed >= 16, `Excess sockets must be refused, observed closed=${closed}`);
  await Promise.race([
    firstClosed,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error("Incomplete request body did not expire")), 18000);
      timer.unref();
    }),
  ]);
});
