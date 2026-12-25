import { i18nInstance as i18n } from "../app/utils/i18n.js";
import { AI_LIMITS } from "../app/constants.js";
import { searchKnowledge } from "./aiKnowledge.js";
import { vietnamNow } from "../app/utils/date.js";
import { runEnterpriseAgent } from "./aiAgent.js";

export const cleanAiText = (str) =>
  String(str ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/[\u2022\u00B7]/g, "-")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/>=/g, "\u2265")
    .replace(/<=/g, "\u2264")
    .replace(
      /\b(?:Bearer\s+[A-Za-z0-9._-]{12,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,})\b/g,
      "[REDACTED]"
    )
    .replace(
      /\b(?:password|passwd|api[_-]?key|access[_-]?token)\s*[:=]\s*\S+/gi,
      "[REDACTED]"
    );

export function sanitizeAiOutput(ans) {
  if (!ans || typeof ans !== "object") return ans;
  if (typeof ans.text === "string") {
    ans.text = cleanAiText(ans.text);
  }
  if (Array.isArray(ans.facts)) {
    ans.facts = ans.facts.map((f) =>
      typeof f === "string" ? cleanAiText(f) : f
    );
  }
  return ans;
}

export function validateAiQuestion(request) {
  if (
    !request ||
    typeof request !== "object" ||
    Array.isArray(request) ||
    Object.keys(request).some(
      (k) => !["message", "shareData", "requestId", "view"].includes(k)
    ) ||
    (request.view !== undefined &&
      !["schedule", "academic"].includes(request.view)) ||
    (request.requestId !== undefined &&
      (!Number.isSafeInteger(request.requestId) || request.requestId < 1)) ||
    typeof request.message !== "string" ||
    !request.message.trim() ||
    request.message.length > AI_LIMITS.QUESTION_CHARS ||
    typeof request.shareData !== "boolean"
  )
    throw new Error(i18n.t("aiInvalidQuestion"));
  if (
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|(?:\bBearer\s+[a-zA-Z0-9._-]{12,}|\bsk-[a-zA-Z0-9_-]{16,}|\bghp_[a-zA-Z0-9]{20,}|\bAIza[0-9A-Za-z_-]{20,}|(?:password|passwd|api[_ -]?key|access[_ -]?token|secret[_ -]?key)\s*[:=]\s*\S{6,})/i.test(
      request.message
    )
  )
    throw new Error(i18n.t("aiCredentialsInQuestion"));
  return {
    message: request.message.trim(),
    shareData: request.shareData,
    view: request.view || "schedule",
  };
}

export function createStudyAssistant({
  client,
  loadAcademic,
  loadSchedule,
  loadAllSchedules = null,
  runGpa,
  now = vietnamNow,
}) {
  return {
    async answer(request, options = {}) {
      const { message, shareData, view } = validateAiQuestion(request);
      if (!shareData) {
        const localSources = searchKnowledge(message);
        const text = localSources.length
          ? `${localSources[0].text}\n\n(${i18n.t("aiShareRequired")})`
          : i18n.t("aiShareRequired");
        return sanitizeAiOutput({
          question: message,
          text,
          facts: localSources.length
            ? localSources.map((s) => `${s.title}: ${s.text}`)
            : [],
          sources: localSources,
          model: null,
          updatedAt: null,
          warning: null,
          intent: localSources.length ? "policy" : "consent",
        });
      }
      const safeDelta = options?.onDelta
        ? (delta) => options.onDelta(cleanAiText(delta))
        : undefined;
      const result = await runEnterpriseAgent({
        client,
        message,
        view,
        history: options.history || [],
        previous: options.previous || null,
        loadAcademic,
        loadSchedule,
        loadAllSchedules,
        runGpa,
        now,
        signal: options.signal,
        onEvidence: options.onEvidence,
        onProgress: options.onProgress,
        onDelta: safeDelta,
      });
      return sanitizeAiOutput(result);
    },
  };
}
