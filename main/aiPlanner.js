import { AI_AGENT_PLAN_SCHEMA, AI_LIMITS } from "../app/constants.js";
import { TOOL_DEFINITIONS } from "./aiTools.js";
import { formatYMDLocal, vietnamNow } from "../app/utils/date.js";

function parsePlanJson(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  try {
    return JSON.parse(fenced ? fenced[1].trim() : trimmed);
  } catch {
    return null;
  }
}

export async function planExecution(
  client,
  message,
  toolsRegistry = null,
  previous = null,
  signal = null,
  now = vietnamNow
) {
  if (
    !client ||
    (typeof client.chatTurn !== "function" && typeof client.chat !== "function")
  ) {
    return [];
  }
  const today = formatYMDLocal(typeof now === "function" ? now() : now);
  const catalog = TOOL_DEFINITIONS.map(
    (t) => `- ${t.name}: ${t.description}`
  ).join("\n");
  const systemPrompt = [
    "You are an academic tool planner for UNETI Study Assistant.",
    `Today is ${today}.`,
    "Choose all read-only tools needed to answer the user's question accurately.",
    catalog,
    "Return ONLY valid JSON matching the schema.",
  ].join("\n");
  const messages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: JSON.stringify({
        question: message,
        previous: previous || null,
      }),
    },
  ];
  const raw =
    typeof client.chatTurn === "function"
      ? (
          await client.chatTurn(messages, {
            schema: AI_AGENT_PLAN_SCHEMA,
            maxTokens: AI_LIMITS.TOOL_PLAN_TOKENS,
            temperature: 0,
            signal,
          })
        ).content
      : await client.chat(messages, {
          schema: AI_AGENT_PLAN_SCHEMA,
          maxTokens: AI_LIMITS.TOOL_PLAN_TOKENS,
          signal,
        });
  const plan = parsePlanJson(raw);
  const rawTools = Array.isArray(plan?.tools)
    ? plan.tools
    : Array.isArray(plan?.tool_calls)
      ? plan.tool_calls
      : [];
  const calls = [];
  for (const tc of rawTools.slice(0, AI_LIMITS.TOOL_CALLS_PER_STEP)) {
    if (!tc?.name || (toolsRegistry && !toolsRegistry.isAllowed(tc.name)))
      continue;
    let args = {};
    if (typeof tc.arguments_json === "string") {
      try {
        args = tc.arguments_json ? JSON.parse(tc.arguments_json) : {};
      } catch {
        args = {};
      }
    } else {
      for (const [k, v] of Object.entries(tc)) {
        if (k !== "name" && v !== null && v !== undefined && v !== "") {
          args[k] = v;
        }
      }
    }
    calls.push({ name: tc.name, args });
  }
  return calls;
}
