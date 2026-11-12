import {
  AI_INTENT_SCHEMA,
  AI_INTENT_PROMPT,
  AI_LIMITS,
} from "../app/constants.js";

export async function inferStudyIntent(
  client,
  question,
  previous,
  signal,
  onProgress
) {
  onProgress?.("understanding");
  try {
    const result = JSON.parse(
      await client.chat(
        [
          { role: "system", content: AI_INTENT_PROMPT },
          {
            role: "user",
            content: JSON.stringify({
              question,
              previous: previous
                ? {
                    intent: previous.intent,
                    scope: previous.scope,
                    score: previous.score,
                  }
                : null,
            }),
          },
        ],
        { schema: AI_INTENT_SCHEMA, maxTokens: AI_LIMITS.OUTPUT_TOKENS, signal }
      )
    );
    const keys = Object.keys(AI_INTENT_SCHEMA.properties);
    if (
      !result ||
      Array.isArray(result) ||
      Object.keys(result).some((key) => !keys.includes(key)) ||
      !keys.every((key) => Object.hasOwn(result, key))
    )
      return { intent: "clarify" };
    if (
      !AI_INTENT_SCHEMA.properties.intent.enum.includes(result.intent) ||
      !AI_INTENT_SCHEMA.properties.scope.enum.includes(result.scope)
    )
      return { intent: "clarify" };
    if (
      result.score !== null &&
      (typeof result.score !== "number" ||
        !Number.isFinite(result.score) ||
        result.score < 0 ||
        result.score > 10)
    )
      return { intent: "clarify" };
    if (
      result.target !== null &&
      (typeof result.target !== "number" ||
        !Number.isFinite(result.target) ||
        result.target < 0 ||
        result.target > 4)
    )
      return { intent: "clarify" };
    if (
      result.subject !== null &&
      (typeof result.subject !== "string" ||
        !result.subject.trim() ||
        result.subject.length > AI_LIMITS.QUESTION_CHARS)
    )
      return { intent: "clarify" };
    if (
      result.dayOffset !== null &&
      (!Number.isInteger(result.dayOffset) ||
        result.dayOffset < -2 ||
        result.dayOffset > 14)
    )
      return { intent: "clarify" };
    if (
      result.intent === "schedule" &&
      (result.score !== null || result.target !== null)
    )
      return { intent: "clarify" };
    if (result.intent === "schedule" && result.dayOffset === null)
      return { intent: "clarify" };
    return {
      ...result,
      topic: result.intent === "conversation" ? "none" : result.intent,
    };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      intent: "clarify",
      ...(error instanceof SyntaxError ? {} : { error: error.message }),
    };
  }
}
