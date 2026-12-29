import http from "node:http";
import { setTimeout as delay } from "node:timers/promises";

export const API_KEY = "smoke-test-key";
export const ANSWER = "Bạn còn môn cần học lại, hãy ưu tiên đăng ký sớm.";
const INVENTED_ANSWER = "GPA tích lũy của bạn là 9.87.";
const MODEL = "smoke-model";
const PLAN = JSON.stringify({
  action: "call_tools",
  tools: [{ name: "get_academic_summary" }],
});

function replyWith(res, content) {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
}

async function stream(res, content, wordDelay) {
  res.setHeader("Content-Type", "text/event-stream");
  for (const word of content.split(/(?<= )/)) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: word } }] })}\n\n`);
    if (wordDelay) await delay(wordDelay);
  }
  res.end("data: [DONE]\n\n");
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks));
}

export async function startAiServer() {
  const server = {
    isSilent: false,
    plan: PLAN,
    streamed: INVENTED_ANSWER,
    wordDelay: 0,
    waiting: 0,
    chats: 0,
  };
  const listener = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${API_KEY}`) return res.writeHead(401).end();
    if (req.url === "/v1/models")
      return res.end(JSON.stringify({ data: [{ id: MODEL }] }));
    server.chats++;
    const request = await readJson(req);
    if (server.isSilent) return void server.waiting++;
    if (request.stream) return stream(res, server.streamed, server.wordDelay);
    replyWith(res, request.response_format ? server.plan : ANSWER);
  });
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  server.connection = {
    mode: "custom",
    provider: "openai",
    endpoint: `http://127.0.0.1:${listener.address().port}/v1`,
    model: MODEL,
    apiKey: API_KEY,
  };
  server.close = () => {
    listener.closeAllConnections();
    listener.close();
  };
  return server;
}
