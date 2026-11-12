import { test } from "node:test";
import assert from "node:assert/strict";
import { readAiStream } from "../main/aiStream.js";
function response(text) {
  const bytes = new TextEncoder().encode(text);
  return new Response(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    })
  );
}
test("stream preserves split Vietnamese, genuine status and hides reasoning/tool calls", async () => {
  const text =
    ': alive\n\nevent: status\ndata: {"phase":"queued"}\n\ndata: {"choices":[{"delta":{"reasoning_content":"private","tool_calls":[{}]}}]}\n\ndata: {"choices":[{"delta":{"content":"Hôm nay "}}]}\n\ndata: {"choices":[{"delta":{"content":"học nhé"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
  const phases = [],
    deltas = [];
  assert.equal(
    await readAiStream(response(text), {
      onProgress: (p) => phases.push(p),
      onDelta: (d) => deltas.push(d),
    }),
    "Hôm nay học nhé"
  );
  assert.deepEqual(phases, ["queued", "generating"]);
  assert.equal(deltas.join(""), "Hôm nay học nhé");
});
test("native stream accepts final line without newline and rejects incomplete/errors/oversize", async () => {
  assert.equal(
    await readAiStream(
      response('{"message":{"content":"Điểm"}}\n{"done":true}'),
      { native: true }
    ),
    "Điểm"
  );
  await assert.rejects(
    readAiStream(
      response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')
    ),
    /kết thúc/
  );
  await assert.rejects(
    readAiStream(response('data: {"error":{"message":"PRIVATE"}}\n\n')),
    (e) => !e.message.includes("PRIVATE")
  );
  await assert.rejects(
    readAiStream(
      response(
        "data: " +
          JSON.stringify({
            choices: [{ delta: { content: "x".repeat(12001) } }],
          }) +
          "\n\n"
      )
    ),
    /giới hạn/
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    readAiStream(response("data: [DONE]\n\n"), { signal: controller.signal })
  );
});
