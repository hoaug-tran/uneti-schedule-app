import { normalizeQuery } from "./aiKnowledge.js";
import { scheduleRange } from "./aiAssistant.js";
import { simulationScore, isSemesterScope } from "./aiSimulation.js";
import { vietnamNow } from "../app/utils/date.js";

const SPLIT_REGEX =
  /(?:^|[\s,;?])(?:và|va|đồng thời|dong thoi|tiện thể|tien the|kèm theo|kem theo|and)(?:[\s,;?]|$)|[;?]+/i;

export function detectMultiIntent(message) {
  const text = normalizeQuery(message);

  const isPurePolicyQuery =
    (/^(?:what are the\s+)?(?:rules?|regulations?|quy che|quy dinh|luat)\b/i.test(
      text
    ) ||
      /(?:quy che|quy dinh|rules?|regulations?)\s+(?:ve|cho|for)\b/i.test(
        text
      )) &&
    !/\b(lich|hom nay|ngay mai|tuan nay|tuan sau|tomorrow|today|next week|bang diem|diem cua toi|gpa cua toi|my gpa|neu|gia su|mo phong)\b/i.test(
      text
    );

  if (isPurePolicyQuery) {
    return { isMulti: false, intents: [], parts: [] };
  }

  const hasConjunction =
    /(?:^|[\s,;?])(?:và|va|đồng thời|dong thoi|tiện thể|tien the|kèm theo|kem theo|and|also)(?:[\s,;?]|$)/i.test(
      message
    ) ||
    /\b(va|dong thoi|tien the|kem theo|and|also)\b/i.test(text) ||
    /(\?.*[a-z0-9đ].*\?)/i.test(message);

  if (!hasConjunction) {
    return { isMulti: false, intents: [], parts: [] };
  }

  const parts = message
    .split(SPLIT_REGEX)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length < 2) {
    return { isMulti: false, intents: [], parts: [] };
  }

  const checkPart = (rawPart) => {
    const p = normalizeQuery(rawPart);
    const isExam =
      /(?:lich thi|khi nao thi|phong thi|ngay thi|gio thi)/i.test(rawPart) ||
      (/\bthi\b/i.test(rawPart) &&
        !/\bthì\b/i.test(rawPart) &&
        !/\bthí\b/i.test(rawPart) &&
        !/\bthị\b/i.test(rawPart));

    if (
      isExam ||
      (/\b(lich|mai|nay|tuan|ngay kia|hom kia|hom qua|thu [2-7]|chu nhat)\b/.test(
        p
      ) &&
        /hoc|thi|ranh|trong|lich/.test(p)) ||
      /lich thi|khi nao thi|xem lich|lich hoc/.test(p)
    ) {
      return "schedule";
    }
    if (
      /quy che|quy dinh|ha bac|ha hang|canh bao|thoi hoc|dieu kien|hoc bong|tot nghiep|truot|rot/.test(
        p
      ) &&
      /quy|luat|dieu|ha bac|tot nghiep|canh bao/.test(p)
    ) {
      return "policy";
    }
    if (
      /neu|gia su|mo phong|\blen\b|\bthanh\b/.test(p) &&
      /mon|gpa|diem/.test(p)
    ) {
      return "simulate";
    }
    if (
      /cai thien|nang diem|nang gpa|tang gpa|muc tieu|(?:can|bao nhieu|may)\s+mon|may\s+mon\s+(?:duoc\s+)?a\b|(?:can|bao nhieu)\s+mon\s+a\b|(?:de|lam sao|co the|muon)\s+(?:dat|duoc|len|thanh)\s*(?:gpa\s*)?[234]\b|(?:dat|duoc).*(?:gioi|kha|xuat sac)/.test(
        p
      )
    ) {
      return "plan";
    }
    if (
      /bang diem|ket qua|mon no|cho diem|tin chi|gpa|xem diem|tom tat/.test(
        p
      ) &&
      !/quy che|quy dinh|dieu kien|tot nghiep|ha bac/.test(p)
    ) {
      return "academic";
    }
    return null;
  };

  const detectedIntents = new Set();
  for (const part of parts) {
    const intent = checkPart(part);
    if (intent) detectedIntents.add(intent);
  }

  const intents = [...detectedIntents];
  return {
    isMulti: intents.length >= 2,
    intents,
    parts,
  };
}

export async function planExecution(
  client,
  message,
  toolsRegistry,
  previous = null,
  signal = null,
  now = vietnamNow
) {
  const multi = detectMultiIntent(message);
  if (!multi.isMulti) {
    return null;
  }

  const plannedCalls = [];
  const parts =
    multi.parts?.length > 0
      ? multi.parts
      : message.split(SPLIT_REGEX).map((p) => p.trim()).filter(Boolean);

  for (const rawPart of parts) {
    const p = normalizeQuery(rawPart);

    const isExam =
      /(?:lich thi|khi nao thi|phong thi|ngay thi|gio thi)/i.test(rawPart) ||
      (/\bthi\b/i.test(rawPart) &&
        !/\bthì\b/i.test(rawPart) &&
        !/\bthí\b/i.test(rawPart) &&
        !/\bthị\b/i.test(rawPart));

    if (
      /quy che|quy dinh|ha bac|ha hang|canh bao|thoi hoc|dieu kien|hoc bong|tot nghiep|truot|rot/.test(
        p
      ) &&
      /quy|luat|dieu|ha bac|tot nghiep|canh bao/.test(p)
    ) {
      plannedCalls.push({
        name: "search_regulations",
        args: { query: rawPart },
      });
      continue;
    }

    if (
      /neu|gia su|mo phong|\blen\b|\bthanh\b/.test(p) &&
      /mon|gpa|diem/.test(p)
    ) {
      const score =
        simulationScore(rawPart) ??
        (previous?.score ? Number(previous.score) : null);
      if (score != null) {
        const coursePart = rawPart
          .replace(
            /\b(?:neu|gia su|mo phong|mon|len|thanh|duoc|thi|gpa|bao nhieu|diem)\b/gi,
            ""
          )
          .trim();
        const courseQuery =
          coursePart.length > 2
            ? coursePart
            : previous?.subject || previous?.courseKey || null;
        const scope = isSemesterScope(rawPart) ? "currentSemester" : "course";
        plannedCalls.push({
          name: "simulate_gpa",
          args: { score, ...(courseQuery ? { courseQuery } : {}), scope },
        });
      } else {
        plannedCalls.push({ name: "get_academic_summary", args: {} });
      }
      continue;
    }

    if (
      /cai thien|nang diem|nang gpa|tang gpa|muc tieu|(?:can|bao nhieu|may)\s+mon|may\s+mon\s+(?:duoc\s+)?a\b|(?:can|bao nhieu)\s+mon\s+a\b|(?:de|lam sao|co the|muon)\s+(?:dat|duoc|len|thanh)\s*(?:gpa\s*)?[234]\b|(?:dat|duoc).*(?:gioi|kha|xuat sac)/.test(
        p
      )
    ) {
      const target = /xuat sac/.test(p)
        ? 3.6
        : /gioi/.test(p)
          ? 3.2
          : /kha/.test(p)
            ? 2.5
            : rawPart.match(/(?:gpa|muc tieu|dat|duoc|len|thanh|can)\s*(\d[.,]\d{1,2})/)?.[1]?.replace(",", ".")
              ? Number(rawPart.match(/(?:gpa|muc tieu|dat|duoc|len|thanh|can)\s*(\d[.,]\d{1,2})/)[1].replace(",", "."))
              : rawPart.match(/\b([23][.,]\d{1,2}|4(?:\.0)?)\b/)
                ? Number(rawPart.match(/\b([23][.,]\d{1,2}|4(?:\.0)?)\b/)[1].replace(",", "."))
                : (previous?.target != null ? Number(previous.target) : 3.2);
      if (target != null) {
        plannedCalls.push({ name: "plan_gpa", args: { target } });
      } else {
        plannedCalls.push({ name: "get_academic_summary", args: {} });
      }
      continue;
    }

    if (
      isExam ||
      (/\b(lich|mai|nay|tuan|ngay kia|hom kia|hom qua|thu [2-7]|chu nhat)\b/.test(
        p
      ) &&
        /hoc|thi|ranh|trong|lich/.test(p)) ||
      /lich thi|khi nao thi|xem lich|lich hoc/.test(p)
    ) {
      if (isExam) {
        const coursePart = rawPart
          .replace(
            /\b(?:khi nao thi|lich thi|ngay thi|phong thi|mon|thi|o dau|khi nao)\b/gi,
            ""
          )
          .trim();
        plannedCalls.push({
          name: "search_exams",
          args: coursePart.length > 2 ? { courseQuery: coursePart } : {},
        });
      } else {
        let rangeArgs = {};
        try {
          const range = scheduleRange(
            rawPart,
            typeof now === "function" ? now() : now
          );
          rangeArgs = {
            from: range.from,
            to: range.to,
            type: range.examOnly ? "exam" : "class",
          };
        } catch {}
        const coursePart = rawPart
          .replace(
            /\b(?:hom nay|ngay mai|tuan nay|tuan sau|hoc|o dau|luc nao|mon|lich)\b/gi,
            ""
          )
          .trim();
        if (coursePart.length > 2) rangeArgs.courseQuery = coursePart;
        plannedCalls.push({ name: "get_schedule", args: rangeArgs });
      }
      continue;
    }

    if (
      /bang diem|ket qua|mon no|cho diem|tin chi|gpa|xem diem|tom tat/.test(
        p
      ) &&
      !/quy che|quy dinh|dieu kien|tot nghiep|ha bac/.test(p)
    ) {
      if (/mon no|no mon|\bno\b|rot|truot|cho diem/.test(p)) {
        plannedCalls.push({
          name: "get_failed_or_pending_courses",
          args: {},
        });
      } else {
        plannedCalls.push({ name: "get_academic_summary", args: {} });
      }
      continue;
    }
  }

  const unique = [];
  const seen = new Set();
  for (const call of plannedCalls) {
    const key = `${call.name}:${JSON.stringify(call.args)}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(call);
    }
  }

  return unique.length > 0 ? unique : null;
}
