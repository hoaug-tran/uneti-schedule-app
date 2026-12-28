function extractNumberTokens(text) {
  return (String(text).match(/\d+(?:[.,]\d+)?/g) ?? []).map((raw) => ({
    raw,
    value: Number(raw.replace(",", ".")),
  }));
}

function normalizeNumKey(n) {
  if (!Number.isFinite(n)) return "";
  return String(Number(n.toFixed(2)));
}

function buildDerivedNumbers(baseNums) {
  const derived = new Set();
  const capped = baseNums
    .filter((n) => Number.isFinite(n) && Math.abs(n) <= 500)
    .slice(0, 48);
  for (let i = 0; i < capped.length; i++) {
    const a = capped[i];
    derived.add(normalizeNumKey(a));
    derived.add(normalizeNumKey(Math.round(a)));
    derived.add(normalizeNumKey(a * 0.05));
    for (let j = i + 1; j < capped.length; j++) {
      const b = capped[j];
      derived.add(normalizeNumKey(Math.abs(a - b)));
      derived.add(normalizeNumKey(a + b));
      if (Math.abs(a * b) <= 1000) derived.add(normalizeNumKey(a * b));
      if (Math.abs(b) >= 0.5) derived.add(normalizeNumKey(a / b));
      if (Math.abs(a) >= 0.5) derived.add(normalizeNumKey(b / a));
    }
  }
  return derived;
}

const MONEY = /\d[\d.,]*\s*(?:đồng|vnđ|vnd|nghìn|triệu|k\b)/giu;

// An amount of money must appear digit for digit in the evidence.
function unsupportedMoney(text, evidence) {
  const known = new Set(
    (evidence.match(/\d[\d.,]*/g) ?? []).map((raw) => raw.replace(/\D/g, ""))
  );
  return (text.match(MONEY) ?? [])
    .map((raw) => raw.replace(/\D/g, ""))
    .filter((digits) => !known.has(digits));
}

const LECTURER =
  /(?:[Tt]hầy|[Cc]ô|[Gg]iảng viên|GV)(?: giáo)?:? ((?:\p{Lu}\p{Ll}*)(?: \p{Lu}\p{Ll}*)+)/gu;
const OFFICE = /(?:Phòng|Trung tâm|Viện) \p{Lu}[\p{L}&]*(?: \p{L}+)?/gu;

// Names of people and offices must be in the evidence, never made up.
function unsupportedNames(text, evidence) {
  const known = evidence.toLowerCase();
  return [
    ...[...text.matchAll(LECTURER)].map((match) => match[1]),
    ...(text.match(OFFICE) ?? []).filter((name) => !/^Phòng Đào/.test(name)),
  ].filter((name) => !known.includes(name.toLowerCase()));
}

const WEEKDAY_NAMES = [
  /chủ nhật|sunday/i,
  /thứ (?:2|hai)|monday/i,
  /thứ (?:3|ba)|tuesday/i,
  /thứ (?:4|tư)|wednesday/i,
  /thứ (?:5|năm)|thursday/i,
  /thứ (?:6|sáu)|friday/i,
  /thứ (?:7|bảy)|saturday/i,
];
const DATED_WEEKDAY = new RegExp(
  `(${WEEKDAY_NAMES.map((name) => name.source).join("|")})[^\\d\\n]{0,12}(\\d{4})-(\\d{2})-(\\d{2})`,
  "gi"
);

// "Friday 2027-01-21" is wrong when that day is a Thursday.
const wrongWeekdays = (text) =>
  [...text.matchAll(DATED_WEEKDAY)]
    .filter(
      ([, name, year, month, day]) =>
        !WEEKDAY_NAMES[
          new Date(Number(year), Number(month) - 1, Number(day)).getDay()
        ].test(name)
    )
    .map(([raw]) => raw);

const RANK_THRESHOLDS = new Set([1, 2, 2.2, 2.5, 3.2, 3.6, 4]);

export function verifyAcademicNumbers(answerText, context = {}) {
  const evidenceParts = [
    context?.question || "",
    context?.previousQuestion || "",
    context?.today || "",
    context?.studentSnapshot || "",
    ...(context?.historyText || []),
    ...(context?.facts || []),
    ...(context?.toolResultsText || []),
    ...(context?.sources || []).map(
      (s) => `${s.title || ""} ${s.text || ""} ${s.page || ""}`
    ),
  ];
  const evidenceText = evidenceParts.join(" ");
  let rawTokens = extractNumberTokens(evidenceText);
  if (!rawTokens.length) {
    rawTokens = extractNumberTokens(JSON.stringify(context || {}));
  }
  const baseValues = rawTokens.map((t) => t.value);
  const exactEvidence = new Set(baseValues.map(normalizeNumKey));
  const derivedEvidence = buildDerivedNumbers(baseValues);

  const money = unsupportedMoney(String(answerText), evidenceText);
  if (money.length) return { ok: false, unsupportedNumbers: money };

  const names = unsupportedNames(String(answerText), evidenceText);
  if (names.length) return { ok: false, unsupportedNumbers: names };

  const weekdays = wrongWeekdays(String(answerText));
  if (weekdays.length) return { ok: false, unsupportedNumbers: weekdays };

  const textTokens = extractNumberTokens(answerText);
  if (!textTokens.length) return { ok: true };

  const isSafeToken = ({ raw, value: n }, text) => {
    const key = normalizeNumKey(n);
    if (!key) return false;
    const escapedRaw = raw.replace(/[.,]/g, "[.,]");
    const escapedKey = key.replace(".", "[.,]");

    const gpaAssertion = new RegExp(
      `(?:gpa|cpa|điểm trung bình|tích lũy|tbc)[^0-9\\n\\r]{0,35}?(?:${escapedRaw}|${escapedKey}0?)(?![0-9]|[.,][0-9])`,
      "i"
    );
    if (gpaAssertion.test(text)) {
      if (exactEvidence.has(key)) return true;
      const deltaContext = new RegExp(
        `(?:tăng|giảm|chênh|thiếu|thêm|cách|diff|increase|decrease|need)[^0-9\\n\\r]{0,20}?(?:${escapedRaw}|${escapedKey})`,
        "i"
      );
      if (deltaContext.test(text) && derivedEvidence.has(key)) return true;
      if (RANK_THRESHOLDS.has(n)) {
        const thresholdContext = new RegExp(
          `(?:ngưỡng|mức|loại|thang|hệ|tối đa|xuất sắc|giỏi|khá|trung bình|scale|đạt)[^0-9\\n\\r]{0,25}?(?:${escapedRaw}|${escapedKey}0?)`,
          "i"
        );
        if (thresholdContext.test(text)) return true;
      }
      return false;
    }

    if (exactEvidence.has(key)) return true;
    if (derivedEvidence.has(key)) return true;

    if (RANK_THRESHOLDS.has(n)) {
      const rankWords =
        "(?:ngưỡng|xếp loại|loại|xuất sắc|giỏi|khá|trung bình|thang|hệ|mốc)";
      const numPat = `(?:${escapedRaw}|${escapedKey}0?)`;
      const rankBefore = new RegExp(
        `${rankWords}[^0-9\\n\\r]{0,25}?${numPat}`,
        "i"
      );
      const rankAfter = new RegExp(
        `${numPat}[^0-9\\n\\r]{0,25}?${rankWords}`,
        "i"
      );
      if (rankBefore.test(text) || rankAfter.test(text)) return true;
    }

    if (n === 832 || (Number.isInteger(n) && n >= 2015 && n <= 2040)) {
      return true;
    }

    const safePatterns = [
      new RegExp(`(?:^|[\\n\\r])\\s*${escapedRaw}\\s*[.)]`, "i"),
      new RegExp(
        `(?:Điều|Khoản|QĐ|Nghị định|Trang|Article|Page)\\s*${escapedRaw}`,
        "i"
      ),
      new RegExp(`(?:hệ|thang|thang điểm|scale)\\s*${escapedRaw}`, "i"),
      new RegExp(
        `(?:lúc|vào|tiết|ca|ngày|năm|tháng|thứ)\\s*${escapedRaw}`,
        "i"
      ),
      new RegExp(`\\b${escapedRaw}\\s*(?:h|giờ|phút|bước|lý do)`, "i"),
    ];
    if (safePatterns.some((pattern) => pattern.test(text))) {
      return true;
    }

    if ([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 10].includes(n)) {
      return true;
    }

    return false;
  };

  const extraNumbers = [];
  for (const token of textTokens) {
    if (!isSafeToken(token, answerText)) {
      extraNumbers.push(normalizeNumKey(token.value));
    }
  }

  if (extraNumbers.length > 0) {
    return { ok: false, unsupportedNumbers: [...new Set(extraNumbers)] };
  }
  return { ok: true };
}
