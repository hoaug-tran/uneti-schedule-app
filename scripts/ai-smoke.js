import assert from "node:assert/strict";
import { createAiClient, defaultAiSettings } from "../main/aiClient.js";
import { createStudyAssistant } from "../main/aiAssistant.js";
import { simulateGpa, planGpa } from "../app/utils/gpa.js";
import { vietnamNow, formatYMDLocal } from "../app/utils/date.js";
const client = createAiClient({
  ...defaultAiSettings,
  ...(process.env.AI_ENDPOINT
    ? {
        endpoint: process.env.AI_ENDPOINT,
        provider: process.env.AI_PROVIDER || "auto",
      }
    : {}),
  ...(process.env.AI_MODEL ? { model: process.env.AI_MODEL } : {}),
  ...(process.env.AI_API_KEY ? { apiKey: process.env.AI_API_KEY } : {}),
});
const health = await client.health();
console.log("LIVE_MODEL", { model: health.model, listed: health.listed });
const subjects = [
  {
    courseId: "demo-db",
    subjectName: "Cơ sở dữ liệu",
    credits: 3,
    finalScore: 5.5,
    letter: "C",
  },
  {
    courseId: "demo-web",
    subjectName: "Lập trình web",
    credits: 3,
    finalScore: 8.5,
    letter: "A",
  },
];
const tomorrow = vietnamNow();
tomorrow.setDate(tomorrow.getDate() + 1);
const today = vietnamNow();
const assistant = createStudyAssistant({
  client,
  loadAcademic: async () => ({ subjects, updated_at: Date.now() }),
  loadSchedule: async () => ({
    updated_at: Date.now(),
    data: [today, tomorrow].map((day) => ({
      day: formatYMDLocal(day),
      subject: "Lập trình web",
      periods: [1, 2],
      room: "DEMO-A101",
    })),
  }),
  runGpa: async (operation, ...args) =>
    ({ simulate: simulateGpa, plan: planGpa })[operation](...args),
});
for (const [message, intent] of [
  ["Môn Cơ sở dữ liệu lên B+ thì GPA bao nhiêu?", "simulate"],
  ["Ngày mai tôi học gì?", "schedule"],
  ["Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?", "policy"],
  ["Hôm nay thế nào", "conversation"],
]) {
  const start = Date.now();
  let firstTextMs = null;
  const phases = [];
  const result = await assistant.answer(
    { message, shareData: true },
    {
      onProgress: (phase) => phases.push(phase),
      onDelta: () => {
        firstTextMs ??= Date.now() - start;
      },
    }
  );
  assert.equal(result.intent, intent);

  assert.ok(
    result.verified ||
      intent === "policy" ||
      result.model ||
      /Diễn giải AI/.test(result.warning || ""),
    result.warning || "Model did not answer"
  );
  if (intent === "simulate") assert.match(result.facts.join(" "), /3.75/);
  if (intent === "policy") assert.equal(result.sources[0].id, "degree-rank");
  if (intent === "conversation") assert.match(result.text, /Lập trình web/i);
  console.log(
    JSON.stringify(
      {
        message,
        text: result.text,
        facts: result.facts,
        warning: result.warning,
        elapsedMs: result.elapsedMs,
        firstTextMs,
        phases,
      },
      null,
      2
    )
  );
}
console.log("AI_LIVE_SMOKE_PASS (synthetic data)");
