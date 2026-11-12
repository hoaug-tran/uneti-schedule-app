export function verifyAcademicNumbers(answerText, context = {}) {
  const numbers = (text) =>
    (String(text).match(/\d+(?:[.,]\d+)?/g) ?? []).map((number) =>
      String(Number(number.replace(",", ".")))
    );

  const evidenceText = [
    context?.question || "",
    context?.previousQuestion || "",
    ...(context?.facts || []),
    ...(context?.sources || []).map((s) => `${s.title || ""} ${s.text || ""}`),
  ].join(" ");
  const rawEvidenceNumbers = numbers(evidenceText);
  const evidenceNumbers = new Set(
    rawEvidenceNumbers.length
      ? rawEvidenceNumbers
      : numbers(JSON.stringify(context || {}))
  );

  const textNumbers = numbers(answerText);
  if (!textNumbers.length) return { ok: true };

  const isSafeContextNumber = (numStr, text) => {
    const n = Number(numStr);
    if (!Number.isFinite(n)) return false;

    const gpaPattern = new RegExp(
      `(?:gpa|cpa|điểm trung bình|tích lũy|tbc)[^0-9\\n\\r]{0,35}?${numStr.replace(".", "[.,]")}`,
      "i"
    );
    if (gpaPattern.test(text)) {
      return evidenceNumbers.has(numStr);
    }

    if ([832, 2021, 2022, 2023, 2024, 2025, 2026, 2027].includes(n)) {
      return true;
    }

    const safePatterns = [
      new RegExp(`(?:^|[\\n\\r])\\s*${numStr}\\s*[.)]`, "i"),
      new RegExp(`(?:Điều|Khoản|QĐ|Nghị định|Trang)\\s*${numStr}`, "i"),
      new RegExp(`${numStr}\\s*%`, "i"),
      new RegExp(`(?:hệ|thang|thang điểm)\\s*${numStr}`, "i"),
      new RegExp(`(?:lúc|vào|tiết|ca|ngày|năm|tháng)\\s*${numStr}`, "i"),
      new RegExp(`\\b${numStr}\\s*(?:h|giờ|phút|tiết|bước|lý do|môn|buổi)`, "i"),
    ];

    if (safePatterns.some((pattern) => pattern.test(text))) {
      return true;
    }

    if (
      [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 10].includes(n) &&
      !gpaPattern.test(text)
    ) {
      return true;
    }

    return false;
  };

  const extraNumbers = textNumbers.filter(
    (num) => !evidenceNumbers.has(num) && !isSafeContextNumber(num, answerText)
  );

  if (extraNumbers.length > 0) {
    return { ok: false, unsupportedNumbers: extraNumbers };
  }
  return { ok: true };
}
