import { test } from "node:test";
import assert from "node:assert/strict";
import { createAiClient, defaultAiSettings } from "../main/aiClient.js";

test("default AI is a direct HTTPS server API, not a local tunnel", () => {
  assert.equal(new URL(defaultAiSettings.endpoint).protocol, "https:");
});

test("compatible APIs can return fenced JSON and reject response_format", async () => {
  let count = 0;
  const client = createAiClient(
    {
      provider: "openai",
      endpoint: "http://localhost:20128",
      model: "ag/gemini-3.8-flash-high",
    },
    async (url, options) => {
      assert.equal(url, "http://localhost:20128/v1/chat/completions");
      count++;
      if (count === 1) return new Response("", { status: 400 });
      assert.equal(JSON.parse(options.body).response_format, undefined);
      return Response.json({
        choices: [
          { message: { content: '```json\n{"intent":"schedule"}\n```' } },
        ],
      });
    }
  );
  const reply = await client.chat(
    [{ role: "user", content: "Lịch ngày mai" }],
    { schema: { type: "object" } }
  );
  assert.deepEqual(JSON.parse(reply), { intent: "schedule" });
  assert.equal(count, 2);
});
test("9router uses OpenAI routes, bearer key and provider model IDs", async () => {
  const calls = [];
  const client = createAiClient(
    {
      provider: "openai",
      endpoint: "http://localhost:20128/v1",
      model: "ag/gemini-3.8-flash-high",
      apiKey: "test-only-key",
    },
    async (url, options) => {
      calls.push({ url, options });
      return Response.json(
        url.endsWith("/models")
          ? { data: [{ id: "ag/gemini-3.8-flash-high" }] }
          : {
              choices: [
                {
                  message: { content: "Kết nối thành công." },
                  finish_reason: "stop",
                },
              ],
            }
      );
    }
  );
  await client.health();
  assert.equal(
    await client.chat([{ role: "user", content: "Xin chào" }]),
    "Kết nối thành công."
  );
  assert.equal(calls[0].url, "http://localhost:20128/v1/models");
  assert.equal(calls[1].url, "http://localhost:20128/v1/chat/completions");
  assert.equal(calls[1].options.headers.Authorization, "Bearer test-only-key");
  assert.equal(
    JSON.parse(calls[1].options.body).max_tokens,
    undefined,
    "Do not starve reasoning models with the small Ollama output budget"
  );
});

test("default read-only inference retries a reset before headers without duplicating displayed text", async () => {
  let attempts = 0;
  const deltas = [];
  const client = createAiClient(defaultAiSettings, async () => {
    if (++attempts === 1) throw new Error("net::ERR_CONNECTION_RESET");
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: "Đã nhận dữ liệu." } }],
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  });
  assert.equal(
    await client.chat([{ role: "user", content: "test" }], {
      onDelta: (text) => deltas.push(text),
    }),
    "Đã nhận dữ liệu."
  );
  assert.equal(attempts, 2);
  assert.deepEqual(deltas, ["Đã nhận dữ liệu."]);
});
