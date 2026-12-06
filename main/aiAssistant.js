import { i18nInstance as i18n } from "../app/utils/i18n.js";
import { AI_LIMITS } from "../app/constants.js";
import { fold, searchKnowledge, normalizeQuery } from "./aiKnowledge.js";
import { courseKeyOf } from "../app/utils/format.js";
import { vietnamNow, formatYMDLocal, weekKey } from "../app/utils/date.js";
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

export function scheduleRange(message, now = vietnamNow()) {
  const text = normalizeQuery(message),
    day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const explicit = message.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const dmy = message.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  let single = false;
  if (explicit || dmy) {
    const ymd =
      explicit?.[1] ??
      `${dmy[3] ?? day.getFullYear()}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    const parsed = new Date(`${ymd}T00:00:00`);
    if (!Number.isFinite(parsed.getTime()) || formatYMDLocal(parsed) !== ymd)
      throw new Error(i18n.t("aiInvalidDate"));
    day.setTime(parsed.getTime());
    single = true;
  } else if (/ngay kia/.test(text)) {
    day.setDate(day.getDate() + 2);
    single = true;
  } else if (/hom kia/.test(text)) {
    day.setDate(day.getDate() - 2);
    single = true;
  } else if (/hom qua/.test(text)) {
    day.setDate(day.getDate() - 1);
    single = true;
  } else if (/\bmai\b/.test(text)) {
    day.setDate(day.getDate() + 1);
    single = true;
  } else if (/hom nay/.test(text)) single = true;
  else {
    const weekday = text.match(/thu\s*([2-7])\b/);
    const offset = /tuan sau|tuan toi/.test(text)
      ? 7
      : /tuan truoc/.test(text)
        ? -7
        : 0;
    const monday = new Date(`${weekKey(day)}T00:00:00`);
    monday.setDate(
      monday.getDate() +
        offset +
        (weekday ? Number(weekday[1]) - 2 : /chu nhat/.test(text) ? 6 : 0)
    );
    day.setTime(monday.getTime());
    single = Boolean(weekday || /chu nhat/.test(text));
  }
  const end = new Date(day);
  if (!single) end.setDate(end.getDate() + 6);
  return {
    from: formatYMDLocal(day),
    to: formatYMDLocal(end),
    key: weekKey(day),
    examOnly: /\bthi\b/.test(text),
    free: /ranh|trong|nghi/.test(text),
  };
}

export function resolveCourse(subjects, message, suggested = "") {
  const query = fold(message),
    hint = fold(suggested).trim();
  const words = query.split(/[^a-z0-9_-]+/);
  const exactCodes = new Map(
    subjects
      .filter((row) => {
        const code = fold(row.courseId).trim();
        return code.length > 1 && words.includes(code);
      })
      .map((row) => [courseKeyOf(row), row])
  );
  if (exactCodes.size) return [...exactCodes.values()];

  const directMatches = new Map();
  for (const row of subjects) {
    const key = courseKeyOf(row),
      name = fold(row.subjectName).trim(),
      code = fold(row.courseId).trim();
    if (
      key &&
      ((name.length > 2 && query.includes(name)) ||
        (code.length > 1 && query.split(/\s+/).includes(code)))
    ) {
      directMatches.set(key, row);
    }
  }
  if (directMatches.size) return [...directMatches.values()];

  if (hint) {
    const hintMatches = new Map();
    for (const row of subjects) {
      const key = courseKeyOf(row),
        name = fold(row.subjectName).trim(),
        code = fold(row.courseId).trim();
      if (key && (name.includes(hint) || code === hint)) {
        hintMatches.set(key, row);
      }
    }
    if (hintMatches.size) return [...hintMatches.values()];
  }

  return [];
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
