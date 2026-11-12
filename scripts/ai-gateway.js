import { AI_CONFIG } from "../app/config.js";
import { AI_LIMITS } from "../app/constants.js";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
const model = process.env.UNETI_AI_MODEL || AI_CONFIG.MODEL;
const port = Number(process.env.UNETI_AI_PORT || AI_CONFIG.GATEWAY_PORT);
const upstream = new URL(process.env.OLLAMA_URL || AI_CONFIG.OLLAMA_URL);
if (
  upstream.protocol !== "http:" ||
  !["127.0.0.1", "[::1]"].includes(upstream.hostname) ||
  upstream.username ||
  upstream.password ||
  upstream.search ||
  upstream.hash ||
  upstream.pathname !== "/"
)
  throw new Error("Only a loopback Ollama upstream is allowed");
const visitors = new Map(),
  globalWindow = [];
let active = 0;
const waiting = [];
const headers = {
  "Cache-Control": "no-store, no-transform",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'",
  "Referrer-Policy": "no-referrer",
};
const json = (res, status, body) => {
  if (!res.destroyed && !res.headersSent)
    res
      .writeHead(status, {
        ...headers,
        "Content-Type": "application/json; charset=utf-8",
      })
      .end(JSON.stringify(body));
};
async function slot(signal) {
  signal.throwIfAborted();
  if (active < AI_LIMITS.CONCURRENT_REQUESTS) {
    active++;
    return;
  }
  if (waiting.length >= AI_LIMITS.QUEUE_SIZE)
    throw Object.assign(new Error("Busy"), { status: 503 });
  await new Promise((resolve, reject) => {
    const entry = {
      resolve: () => {
        cleanup();
        resolve();
      },
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      const index = waiting.indexOf(entry);
      if (index >= 0) waiting.splice(index, 1);
      cleanup();
      reject(Object.assign(new Error("Cancelled"), { status: 503 }));
    };
    const timer = setTimeout(abort, AI_LIMITS.QUEUE_TIMEOUT_MS);
    signal.addEventListener("abort", abort, { once: true });
    waiting.push(entry);
    if (signal.aborted) abort();
  });
}
function release() {
  const next = waiting.shift();
  if (next) next.resolve();
  else active--;
}
function checkSchema(value, depth = 0, budget = { nodes: 0 }) {
  if (++budget.nodes > AI_LIMITS.SCHEMA_NODES || depth > AI_LIMITS.SCHEMA_DEPTH)
    throw Object.assign(new Error("Schema too complex"), { status: 400 });
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  )
    return;
  if (Array.isArray(value)) {
    if (value.length > AI_LIMITS.SCHEMA_ITEMS)
      throw Object.assign(new Error("Schema too large"), { status: 400 });
    for (const child of value) checkSchema(child, depth + 1, budget);
    return;
  }
  if (
    typeof value !== "object" ||
    Object.keys(value).some((key) =>
      [
        "$ref",
        "$dynamicRef",
        "pattern",
        "patternProperties",
        "__proto__",
        "constructor",
        "prototype",
      ].includes(key)
    )
  )
    throw Object.assign(new Error("Invalid schema"), { status: 400 });
  for (const child of Object.values(value))
    checkSchema(child, depth + 1, budget);
}
function rateLimit(req) {
  const now = Date.now();
  for (const [key, entry] of visitors)
    if (now - entry.since > AI_LIMITS.MINUTE_MS) visitors.delete(key);
  while (globalWindow.length && now - globalWindow[0] > AI_LIMITS.HOUR_MS)
    globalWindow.shift();
  const forwarded = String(req.headers["cf-connecting-ip"] || "");
  const ip = isIP(forwarded) ? forwarded : req.socket.remoteAddress;
  const visitor = visitors.get(ip) || { since: now, count: 0 };
  if (
    visitors.size > AI_LIMITS.VISITORS ||
    visitor.count >= AI_LIMITS.REQUESTS_PER_MINUTE ||
    globalWindow.length >= AI_LIMITS.REQUESTS_PER_HOUR
  )
    return false;
  visitor.count++;
  visitors.set(ip, visitor);
  globalWindow.push(now);
  return true;
}
const server = http.createServer(
  { maxHeaderSize: AI_LIMITS.HEADER_BYTES },
  async (req, res) => {
    let route;
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.origin !== "http://localhost" || url.search) throw new Error();
      route = url.pathname;
    } catch {
      return json(res, 400, { error: { message: "Invalid route" } });
    }
    if (req.headers.origin)
      return json(res, 403, {
        error: { message: "Browser origins are not supported" },
      });
    if (req.method === "GET" && route === "/v1/models")
      return json(res, 200, {
        object: "list",
        data: [{ id: model, object: "model", owned_by: "uneti-widget" }],
      });
    if (req.method !== "POST" || route !== "/v1/chat/completions")
      return json(res, 404, { error: { message: "Not found" } });
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
      return json(res, 415, { error: { message: "JSON required" } });
    if (Number(req.headers["content-length"] || 0) > AI_LIMITS.REQUEST_BYTES)
      return json(res, 413, { error: { message: "Request too large" } });
    if (!rateLimit(req))
      return json(res, 429, { error: { message: "Rate limited" } });
    const controller = new AbortController();
    req.on("aborted", () => controller.abort());
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const timeout = setTimeout(
      () => controller.abort(),
      AI_LIMITS.GATEWAY_TIMEOUT_MS
    );
    let held = false,
      heartbeat,
      streaming = false;
    const sse = (body, event) => {
      if (!res.destroyed && !res.writableEnded)
        res.write(
          `${event ? `event: ${event}\n` : ""}data: ${typeof body === "string" ? body : JSON.stringify(body)}\n\n`
        );
    };
    try {
      let body = "",
        bytes = 0;
      const decoder = new TextDecoder();
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > AI_LIMITS.REQUEST_BYTES)
          throw Object.assign(new Error("Request too large"), { status: 413 });
        body += decoder.decode(chunk, { stream: true });
      }
      const input = JSON.parse(body + decoder.decode());
      if (
        !input ||
        Array.isArray(input) ||
        Object.keys(input).some(
          (key) =>
            ![
              "model",
              "messages",
              "stream",
              "max_tokens",
              "response_format",
            ].includes(key)
        )
      )
        throw Object.assign(new Error("Unsupported request"), { status: 400 });
      if (input.model !== model)
        throw Object.assign(new Error("Unknown model"), { status: 404 });
      if (input.stream !== undefined && typeof input.stream !== "boolean")
        throw Object.assign(new Error("Invalid stream"), { status: 400 });
      if (
        input.max_tokens !== undefined &&
        (!Number.isInteger(input.max_tokens) || input.max_tokens < 1)
      )
        throw Object.assign(new Error("Invalid token budget"), { status: 400 });
      if (
        !Array.isArray(input.messages) ||
        !input.messages.length ||
        input.messages.length > AI_LIMITS.REQUEST_MESSAGES ||
        input.messages.some(
          (message) =>
            !message ||
            Object.keys(message).some(
              (key) => !["role", "content"].includes(key)
            ) ||
            !["system", "user", "assistant"].includes(message.role) ||
            typeof message.content !== "string" ||
            message.content.length > AI_LIMITS.RESPONSE_CHARS
        )
      )
        throw Object.assign(new Error("Invalid messages"), { status: 400 });
      if (
        input.messages.reduce(
          (sum, row) => sum + Buffer.byteLength(row.content),
          0
        ) > AI_LIMITS.CONTEXT_BYTES
      )
        throw Object.assign(new Error("Context too large"), { status: 413 });
      let format;
      if (input.response_format) {
        if (input.response_format.type === "json_object") format = "json";
        else if (
          input.response_format.type === "json_schema" &&
          input.response_format.json_schema?.schema
        ) {
          format = input.response_format.json_schema.schema;
          if (JSON.stringify(format).length > AI_LIMITS.SCHEMA_CHARS)
            throw Object.assign(new Error("Schema too large"), { status: 400 });
          checkSchema(format);
        } else
          throw Object.assign(new Error("Unsupported response format"), {
            status: 400,
          });
      }
      if (active && waiting.length >= AI_LIMITS.QUEUE_SIZE)
        throw Object.assign(new Error("Busy"), { status: 503 });
      streaming = input.stream === true;
      if (streaming) {
        res.writeHead(200, {
          ...headers,
          "Content-Type": "text/event-stream; charset=utf-8",
          "X-Accel-Buffering": "no",
        });
        res.flushHeaders();
        sse({ phase: active ? "queued" : "processing" }, "status");
        heartbeat = setInterval(() => {
          if (!res.destroyed) res.write(": alive\n\n");
        }, AI_LIMITS.HEARTBEAT_MS);
      }
      await slot(controller.signal);
      held = true;
      controller.signal.throwIfAborted();
      if (streaming) sse({ phase: "processing" }, "status");
      const response = await fetch(new URL("/api/chat", upstream), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        redirect: "error",
        body: JSON.stringify({
          model,
          messages: input.messages,
          stream: streaming,
          keep_alive: AI_CONFIG.KEEP_ALIVE,
          options: {
            temperature: 0,
            num_ctx: AI_LIMITS.CONTEXT_TOKENS,
            num_predict: Math.max(
              AI_LIMITS.MIN_OUTPUT_TOKENS,
              Math.min(
                input.max_tokens || AI_LIMITS.OUTPUT_TOKENS,
                AI_LIMITS.MAX_OUTPUT_TOKENS
              )
            ),
          },
          ...(format ? { format } : {}),
        }),
      });
      if (!response.ok)
        throw Object.assign(new Error("Model unavailable"), { status: 502 });
      const id = `chatcmpl-${randomUUID()}`,
        created = Math.floor(Date.now() / 1000);
      if (!streaming) {
        const output = await response.json();
        json(res, 200, {
          id,
          object: "chat.completion",
          created,
          model,
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: String(output.message?.content || "").slice(
                  0,
                  AI_LIMITS.RESPONSE_CHARS
                ),
              },
              finish_reason:
                output.done_reason === "length" ? "length" : "stop",
            },
          ],
          usage: {
            prompt_tokens: output.prompt_eval_count || 0,
            completion_tokens: output.eval_count || 0,
          },
        });
      } else {
        let buffer = "",
          total = 0,
          chars = 0,
          finished = false;
        const decode = new TextDecoder();
        const emitLine = (line) => {
          if (!line.trim()) return;
          const output = JSON.parse(line);
          if (output.error) throw new Error("Inference failed");
          const content =
            typeof output.message?.content === "string"
              ? output.message.content
              : "";
          chars += content.length;
          if (chars > AI_LIMITS.RESPONSE_CHARS)
            throw new Error("Output too large");
          if (content)
            sse({
              id,
              object: "chat.completion.chunk",
              created,
              model,
              choices: [{ index: 0, delta: { content }, finish_reason: null }],
            });
          if (output.done) {
            finished = true;
            sse({
              id,
              object: "chat.completion.chunk",
              created,
              model,
              choices: [
                {
                  index: 0,
                  delta: {},
                  finish_reason:
                    output.done_reason === "length" ? "length" : "stop",
                },
              ],
            });
          }
        };
        for await (const chunk of response.body) {
          controller.signal.throwIfAborted();
          total += chunk.length;
          if (total > AI_LIMITS.RESPONSE_BYTES)
            throw new Error("Upstream too large");
          buffer += decode.decode(chunk, { stream: true });
          let split;
          while ((split = buffer.indexOf("\n")) >= 0) {
            emitLine(buffer.slice(0, split));
            buffer = buffer.slice(split + 1);
          }
        }
        buffer += decode.decode();
        if (buffer.trim()) emitLine(buffer);
        if (!finished) throw new Error("Incomplete inference");
        sse("[DONE]");
        res.end();
      }
    } catch (error) {
      if (streaming && res.headersSent) {
        sse({
          error: {
            message: controller.signal.aborted
              ? "Request timed out"
              : "Inference request failed",
          },
        });
        res.end();
      } else
        json(
          res,
          controller.signal.aborted
            ? 504
            : error.status || (error instanceof SyntaxError ? 400 : 502),
          {
            error: {
              message: controller.signal.aborted
                ? "Request timed out"
                : "Inference request failed",
            },
          }
        );
    } finally {
      clearTimeout(timeout);
      clearInterval(heartbeat);
      if (held) release();
    }
  }
);
server.requestTimeout = AI_LIMITS.QUEUE_TIMEOUT_MS;
server.headersTimeout = AI_LIMITS.HEADERS_TIMEOUT_MS;
server.maxRequestsPerSocket = AI_LIMITS.SOCKET_REQUESTS;
server.listen(port, "127.0.0.1", () =>
  console.log(`UNETI AI gateway listening on 127.0.0.1:${server.address().port}`)
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => server.close(() => process.exit(0)));
