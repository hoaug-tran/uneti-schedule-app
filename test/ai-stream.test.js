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
test("stream suppresses split think tags across chunks and rejects SSE error events", async () => {
  const thinkStream =
    'data: {"choices":[{"delta":{"content":"<thi"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"nk>internal secret"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":" reasoning</th"}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"ink>Kết quả "}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"sạch"},"finish_reason":"stop"}]}\n\n' +
    "data: [DONE]\n\n";
  const deltas = [];
  const text = await readAiStream(response(thinkStream), {
    onDelta: (d) => deltas.push(d),
  });
  assert.equal(text, "Kết quả sạch");
  assert.equal(deltas.join(""), "Kết quả sạch");
  await assert.rejects(
    readAiStream(response('event: error\ndata: {"message":"UPSTREAM_FAIL"}\n\n')),
    (err) => !err.message.includes("UPSTREAM_FAIL")
  );
});
