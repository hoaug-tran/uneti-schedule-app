import { fold, regulationChecks } from "./aiKnowledge.js";
import { formatToolResultToFacts } from "./aiTools.js";

const LISTING =
  /\b(?:(?:may|bao nhieu|nhung|cac) mon|mon nao|liet ke|danh sach|tin chi nao)\b/;
const NEEDS_REASONING =
  /\b(?:nhat|so sanh|vi sao|tai sao|nen|neu|trung binh|the nao|lam sao)\b/;
const DEGREE_DROP = /\bha (?:bac|bang|hang)\b/;
const BACKGROUND_TOOLS = new Set([
  "get_academic_summary",
  "get_curriculum_progress",
  "get_failed_or_pending_courses",
  "find_courses",
]);

const asList = ([heading, ...rows]) =>
  [heading, ...rows.map((row) => `- ${row}`)].join("\n");

function degreeDropAnswer(limit) {
  if (!limit) return null;
  const now = limit.overLimit
    ? `Bạn đã học lại ${limit.retakenCredits} tín chỉ, vượt mốc ${limit.limitCredits} tín chỉ, nên hạng Giỏi hoặc Xuất sắc sẽ bị hạ một bậc.`
    : `Hiện bạn chưa bị hạ: đã học lại ${limit.retakenCredits} tín chỉ, mốc là ${limit.limitCredits} tín chỉ.`;
  const next =
    !limit.overLimit && limit.creditsIfThoseAreRetaken
      ? limit.overLimitIfThoseAreRetaken
        ? `Nhưng nếu học lại ${limit.failedNotYetRetaken.join(", ")} thì tổng là ${limit.creditsIfThoseAreRetaken} tín chỉ, vượt mốc: hạng Giỏi hoặc Xuất sắc sẽ bị hạ một bậc.`
        : `Học lại ${limit.failedNotYetRetaken.join(", ")} thì tổng là ${limit.creditsIfThoseAreRetaken} tín chỉ, vẫn chưa vượt mốc.`
      : "";
  return [
    now,
    next,
    "Hạng Khá trở xuống không bị hạ. Học cải thiện môn đã đạt không tính vào mốc này.",
  ]
    .filter(Boolean)
    .join("\n");
}

function compareSemesters([a, b]) {
  if (!(Number(a?.gpa) >= 0) || !(Number(b?.gpa) >= 0)) return null;
  const gap = Number(a.gpa) - Number(b.gpa);
  const partial = [a, b].filter((row) => row.inProgress);
  return [
    `GPA kỳ ${a.semester} là ${a.gpa}, kỳ ${b.semester} là ${b.gpa}.`,
    gap
      ? `Kỳ ${(gap > 0 ? a : b).semester} cao hơn ${Math.abs(gap).toFixed(2)}.`
      : "Hai kỳ bằng nhau.",
    ...partial.map((row) => `Kỳ ${row.semester} chưa đủ điểm.`),
  ].join(" ");
}

// Answers that follow entirely from tool results. Small models misread these,
// so they are written here and never reach the model.
export function directAnswer(message, tools) {
  const q = fold(message);
  const done = tools.filter((tool) => tool.result);
  const named = (name) => done.filter((tool) => tool.name === name);

  const summary = named("get_academic_summary")[0]?.result;
  if (DEGREE_DROP.test(q) && summary?.retakeLimit)
    return degreeDropAnswer(summary.retakeLimit);

  const compared = named("get_learning_trend")[0]?.result?.askedSemesters;
  if (/\bso sanh\b|\b(?:hon|kem)\b/.test(q) && compared?.length === 2)
    return compareSemesters(compared);

  const simulations = named("simulate_gpa");
  if (
    simulations.length === 1 &&
    !simulations[0].result.error &&
    done.every(
      ({ name }) => name === "simulate_gpa" || BACKGROUND_TOOLS.has(name)
    ) &&
    !/\b(?:nen|vi sao|tai sao|hoc bong)\b/.test(q)
  )
    return formatToolResultToFacts(simulations[0].result).join("\n");

  if (
    done.length === 1 &&
    done[0].name === "find_courses" &&
    done[0].result.totalFound > 5 &&
    LISTING.test(q) &&
    !NEEDS_REASONING.test(q)
  )
    return asList(formatToolResultToFacts(done[0].result));

  const sources = done.flatMap((tool) => tool.result.sources || []);
  const checks = regulationChecks(
    message,
    sources.map((source) => source.id),
    { thresholdsOnly: true }
  );
  return checks.length ? checks.at(-1) : null;
}
