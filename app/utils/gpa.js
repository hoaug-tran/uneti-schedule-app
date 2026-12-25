import {
  GPA_TARGETS,
  LETTER_POINTS,
  GRADE_BANDS,
  RANK_THRESHOLDS,
  NON_GPA_SUBJECT_PATTERNS,
} from "../constants.js";
import { numberOf, courseKeyOf } from "./format.js";

export const MAX_SUBJECTS = 500;
export const MAX_SUBJECT_CREDIT = 30;
export const MAX_TOTAL_CREDITS = 600;

export function validateOverrides(overrides) {
  if (!overrides) return;
  if (typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("Overrides must be an object");
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(overrides, key)) continue;
    const raw = overrides[key];
    if (raw === undefined || raw === null || raw === "") continue;
    const score = numberOf(raw);
    const grade = score === null ? null : gradeOfScore10(score);
    if (!grade) {
      throw new Error(`Invalid predicted score for ${key}`);
    }
  }
}

export function validateTargetGradeOverrides(overrides) {
  if (!overrides) return;
  if (typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("Target grade overrides must be an object");
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(overrides, key)) continue;
    const grade = overrides[key];
    if (grade === undefined || grade === null || grade === "") continue;
    const normalized = String(grade).trim().toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(LETTER_POINTS, normalized)) {
      throw new Error(`Invalid target grade override for ${key}`);
    }
  }
}

export function validateSubjects(subjects) {
  if (subjects === null || subjects === undefined) return;
  if (!Array.isArray(subjects)) {
    throw new TypeError("Subjects must be an array");
  }
  if (subjects.length > MAX_SUBJECTS) {
    throw new Error(`Subject count exceeds limit of ${MAX_SUBJECTS}`);
  }
  for (let i = 0; i < subjects.length; i++) {
    const row = subjects[i];
    if (!row || typeof row !== "object") continue;
    const key = courseKeyOf(row) || `row_${i}`;
    const rawCredits = row?.credits ?? row?.soTinChi ?? row?.tinChi;
    if (rawCredits !== undefined && rawCredits !== null && rawCredits !== "") {
      const credits = numberOf(rawCredits);
      if (credits === null || credits < 0 || credits > MAX_SUBJECT_CREDIT) {
        throw new Error(`Invalid credits for ${key}`);
      }
    }
    if (!isGpaSubject(row)) continue;
    const rawFinal = row?.finalScore ?? row?.diemTongKet;
    if (rawFinal !== undefined && rawFinal !== null && rawFinal !== "") {
      const finalScore = numberOf(rawFinal);
      if (finalScore === null || finalScore < 0 || finalScore > 10) {
        throw new Error(`Invalid final score for ${key}`);
      }
    }
    const rawPoint = row?.gradePoint ?? row?.diemTinChi;
    if (rawPoint !== undefined && rawPoint !== null && rawPoint !== "") {
      const point = numberOf(rawPoint);
      if (point === null || point < 0 || point > 4) {
        throw new Error(`Invalid grade point for ${key}`);
      }
    }
  }
}

function creditsOf(row) {
  return numberOf(row?.credits ?? row?.soTinChi ?? row?.tinChi);
}

function sourceIndexOf(row, fallback) {
  return Number.isInteger(row?.sourceIndex) ? row.sourceIndex : fallback;
}

export function parseSemesterOrder(name) {
  const s = String(name || "").trim();
  if (!s) return 0;
  const yearMatch = s.match(/(\d{4})\s*[\u2013-]\s*(\d{4})/);
  const startYear = yearMatch ? Number(yearMatch[1]) : 0;
  const isSummer = /hockyphu|ky\s*phu|học\s*kỳ\s*phụ|kỳ\s*hè|ky\s*he|summer/i.test(s);
  if (isSummer) return startYear * 10 + 3;
  const beforeParen = s.replace(/\([^)]*\)/g, " ");
  const termMatch = beforeParen.match(/(?:học\s*kỳ|hk|kỳ|semester)?\s*(\d+)/i);
  const term = termMatch ? Number(termMatch[1]) : 0;
  return startYear * 10 + term;
}

function readRawField(raw, suffix) {
  if (!raw || typeof raw !== "object") return null;
  const fullKey = `TC_SV_KetQuaHocTap_${suffix}`;
  if (raw[fullKey] !== undefined && raw[fullKey] !== null && raw[fullKey] !== "")
    return raw[fullKey];
  if (raw[suffix] !== undefined && raw[suffix] !== null && raw[suffix] !== "")
    return raw[suffix];
  return null;
}

function readRawNumber(raw, suffix) {
  return numberOf(readRawField(raw, suffix));
}

function readRawBool(raw, suffix) {
  const v = readRawField(raw, suffix);
  if (v === null) return null;
  if (v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true")
    return true;
  if (v === false || v === 0 || v === "0" || String(v).toLowerCase() === "false")
    return false;
  return null;
}

function collectIndexedScores(raw, prefix, maxIndex) {
  const out = [];
  for (let i = 1; i <= maxIndex; i++) {
    const val = readRawNumber(raw, `${prefix}${i}`);
    if (val !== null) out.push({ index: i, value: val });
  }
  return out;
}

export function isAttemptPending(row) {
  if (!row || typeof row !== "object") return false;
  if (row.isPending === true) return true;
  const letter = String(row.letter ?? row.diemChu ?? "").trim();
  const pt = numberOf(row.gradePoint ?? row.diemTinChi);
  const sc = numberOf(row.finalScore ?? row.diemTongKet);
  return !letter && pt === null && sc === null;
}

export function isAttemptFailed(row) {
  if (!row || isAttemptPending(row)) return false;
  const letter = String(row.letter ?? row.diemChu ?? "")
    .trim()
    .toUpperCase();
  if (letter === "F" || letter === "F+") return true;
  const pt = gradePointOf(row);
  if (pt !== null) return pt < 1.0;
  const sc = numberOf(row.finalScore ?? row.diemTongKet);
  return sc !== null && sc < 4.0;
}

export function extractCourseScoreDetails(subject) {
  const raw = subject?.raw && typeof subject.raw === "object" ? subject.raw : {};
  const finalScore =
    numberOf(subject?.finalScore ?? subject?.diemTongKet) ??
    readRawNumber(raw, "DiemTongKet");
  const gradePoint =
    numberOf(subject?.gradePoint ?? subject?.diemTinChi) ??
    readRawNumber(raw, "DiemTinChi") ??
    (finalScore !== null ? gradeOfScore10(finalScore)?.point ?? null : null);
  const letter = String(
    subject?.letter ||
      readRawField(raw, "DiemChu") ||
      (finalScore !== null ? gradeOfScore10(finalScore)?.letter || "" : "")
  )
    .trim()
    .toUpperCase();

  const note1 = String(readRawField(raw, "GhiChu1") || "").trim();
  const note2 = String(readRawField(raw, "GhiChu2") || "").trim();
  const notes = [...new Set([note1, note2].filter(Boolean))];

  return {
    courseId: String(
      subject?.courseId || readRawField(raw, "MaHocPhan") || ""
    ).trim(),
    subjectId: String(
      subject?.subjectId || readRawField(raw, "MaMonHoc") || ""
    ).trim(),
    classSectionId: String(
      subject?.classSectionId || readRawField(raw, "MaLopHocPhan") || ""
    ).trim(),
    className: String(
      subject?.className || readRawField(raw, "TenLopHoc") || ""
    ).trim(),
    subjectName: String(
      subject?.subjectName || readRawField(raw, "TenMonHoc") || ""
    ).trim(),
    credits: creditsOf(subject) ?? readRawNumber(raw, "SoTinChi") ?? 0,
    semester: String(
      subject?.semester || readRawField(raw, "HocKy") || ""
    ).trim(),
    academicYear: String(readRawField(raw, "NamHoc") || "").trim(),
    courseType: String(readRawField(raw, "TenLoaiMonHoc") || "").trim(),
    excludedFromGpa: !isGpaSubject(subject),
    isPending: isAttemptPending(subject),
    isFailed: isAttemptFailed(subject),
    attendance: {
      theory: readRawNumber(raw, "DiemChuyenCan_LyThuyet"),
      practice: readRawNumber(raw, "DiemChuyenCan_ThucHanh"),
      rollCall: readRawNumber(raw, "DiemDanh"),
    },
    coef1: collectIndexedScores(raw, "DiemHeSo1", 9),
    coef2: collectIndexedScores(raw, "DiemHeSo2", 9),
    practice: collectIndexedScores(raw, "DiemThucHanh", 9),
    avgPractice: readRawNumber(raw, "DiemTBThucHanh"),
    avgProcess: readRawNumber(raw, "DiemTBThuongKy"),
    exam1: readRawNumber(raw, "DiemThi1"),
    exam2: readRawNumber(raw, "DiemThi2"),
    examFinal: readRawNumber(raw, "DiemThi"),
    skillExams: collectIndexedScores(raw, "DiemThiKyNang", 4),
    final1: readRawNumber(raw, "DiemTongKet1"),
    final2: readRawNumber(raw, "DiemTongKet2"),
    finalScore,
    gradePoint,
    letter,
    rank: String(readRawField(raw, "XepLoai") || "").trim(),
    absent: readRawBool(raw, "VangThi") === true,
    examEligible: readRawBool(raw, "XetDuThi"),
    notes,
  };
}

export function detectCourseGradingMode(details) {
  if (!details || typeof details !== "object") return "theory_40_60";
  const hasTheorySignals =
    (details.coef1?.length || 0) > 0 ||
    (details.coef2?.length || 0) > 0 ||
    numberOf(details.avgProcess) !== null ||
    numberOf(details.exam1) !== null ||
    numberOf(details.exam2) !== null ||
    numberOf(details.examFinal) !== null ||
    numberOf(details.attendance?.theory) !== null;
  if (hasTheorySignals) return "theory_40_60";
  const hasPracticeSignals =
    (details.practice?.length || 0) > 0 ||
    numberOf(details.attendance?.practice) !== null ||
    numberOf(details.avgPractice) !== null;
  if (hasPracticeSignals) return "practice";
  if (/thực\s*hành|thí\s*nghiệm|thực\s*tập/i.test(String(details.courseType || ""))) {
    return "practice";
  }
  return "theory_40_60";
}

export function extractPracticeComponents(details) {
  if (!details || typeof details !== "object") return [];
  const scores = [];
  const att = numberOf(details.attendance?.practice);
  if (att !== null && att >= 0 && att <= 10) scores.push(att);
  for (const item of details.practice || []) {
    const v = numberOf(item?.value);
    if (v !== null && v >= 0 && v <= 10) scores.push(v);
  }
  return scores;
}

function compareGradedAttempts(a, b) {
  const ptA = gradePointOf(a) ?? -1;
  const ptB = gradePointOf(b) ?? -1;
  if (ptA !== ptB) return ptA - ptB;
  const scA = numberOf(a?.finalScore ?? a?.diemTongKet) ?? -1;
  const scB = numberOf(b?.finalScore ?? b?.diemTongKet) ?? -1;
  if (scA !== scB) return scA - scB;
  const ordA = parseSemesterOrder(a?.semester);
  const ordB = parseSemesterOrder(b?.semester);
  if (ordA !== ordB) return ordA - ordB;
  return (a?.sourceIndex ?? 0) - (b?.sourceIndex ?? 0);
}

export function resolveCourseRecords(subjects = []) {
  if (!Array.isArray(subjects) || !subjects.length) {
    return {
      courses: [],
      byKey: new Map(),
      stats: {
        retakeCredits: 0,
        failedCredits: 0,
        improvedCount: 0,
        retakenPassedCount: 0,
        pendingCount: 0,
      },
    };
  }
  const grouped = new Map();
  subjects.forEach((row, idx) => {
    if (!row || typeof row !== "object") return;
    const key =
      courseKeyOf(row) ||
      String(row.subjectName || `row_${idx}`)
        .trim()
        .toLowerCase();
    const entry = {
      ...row,
      courseKey: key,
      sourceIndex: sourceIndexOf(row, idx),
    };
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  });

  const courses = [];
  const byKey = new Map();
  let retakeCredits = 0;
  let failedCredits = 0;
  let improvedCount = 0;
  let retakenPassedCount = 0;
  let pendingCount = 0;

  for (const [key, rawAttempts] of grouped.entries()) {
    const sortedNewestFirst = [...rawAttempts].sort((a, b) => {
      const pendA = isAttemptPending(a) ? 1 : 0;
      const pendB = isAttemptPending(b) ? 1 : 0;
      if (pendA !== pendB) return pendB - pendA;
      const ordA = parseSemesterOrder(a.semester);
      const ordB = parseSemesterOrder(b.semester);
      if (ordA !== ordB) return ordB - ordA;
      return compareGradedAttempts(b, a);
    });

    const pendingAttempts = sortedNewestFirst.filter((a) => isAttemptPending(a));
    const gradedAttempts = sortedNewestFirst.filter((a) => !isAttemptPending(a));

    let bestGraded = null;
    for (const g of gradedAttempts) {
      if (!bestGraded || compareGradedAttempts(g, bestGraded) > 0) {
        bestGraded = g;
      }
    }

    const hadFailedAttempt = gradedAttempts.some((a) => isAttemptFailed(a));
    const currentPending = pendingAttempts[0] || null;
    const displayAttempt = currentPending || bestGraded || sortedNewestFirst[0];
    const gpaEligible = isGpaSubject(displayAttempt);
    const credits = creditsOf(displayAttempt) ?? 0;

    let resolution = "passed";
    if (!gpaEligible) {
      resolution = currentPending ? "pending" : "excluded";
    } else if (currentPending && !bestGraded) {
      resolution = "pending";
      pendingCount++;
    } else if (currentPending && bestGraded) {
      resolution = isAttemptFailed(bestGraded) ? "retaking" : "improving";
      pendingCount++;
      if (isAttemptFailed(bestGraded)) {
        retakeCredits += credits;
        failedCredits += credits;
      }
    } else if (bestGraded && isAttemptFailed(bestGraded)) {
      resolution = "failed";
      failedCredits += credits;
      if (gradedAttempts.length > 1) retakeCredits += credits;
    } else if (gradedAttempts.length > 1) {
      if (hadFailedAttempt) {
        resolution = "retaken_passed";
        retakenPassedCount++;
        retakeCredits += credits;
      } else {
        resolution = "improved";
        improvedCount++;
      }
    } else {
      resolution = "passed";
    }

    const attempts = sortedNewestFirst.map((attempt, index) => ({
      ...attempt,
      attemptNumber: sortedNewestFirst.length - index,
      isEffective: attempt === bestGraded,
      isDisplayed: attempt === displayAttempt,
      isPending: isAttemptPending(attempt),
      isFailed: isAttemptFailed(attempt),
      details: extractCourseScoreDetails(attempt),
    }));

    const previousAttempts = attempts.filter((a) => !a.isDisplayed);
    const chronologicalGraded = [...gradedAttempts].sort(
      (a, b) => parseSemesterOrder(a.semester) - parseSemesterOrder(b.semester)
    );
    const firstGraded = chronologicalGraded[0] || null;

    const record = {
      ...displayAttempt,
      courseKey: key,
      credits,
      excludedFromGpa: !gpaEligible,
      isPending: Boolean(currentPending),
      resolution,
      hadFailedAttempt,
      attemptCount: attempts.length,
      bestGraded: bestGraded
        ? {
            semester: bestGraded.semester,
            letter: bestGraded.letter,
            gradePoint: gradePointOf(bestGraded),
            finalScore: numberOf(bestGraded.finalScore ?? bestGraded.diemTongKet),
          }
        : null,
      firstGraded:
        firstGraded && firstGraded !== bestGraded
          ? {
              semester: firstGraded.semester,
              letter: firstGraded.letter,
              gradePoint: gradePointOf(firstGraded),
              finalScore: numberOf(
                firstGraded.finalScore ?? firstGraded.diemTongKet
              ),
            }
          : null,
      attempts,
      previousAttempts,
      details: extractCourseScoreDetails(displayAttempt),
    };

    courses.push(record);
    byKey.set(key, record);
  }

  return {
    courses,
    byKey,
    stats: {
      retakeCredits,
      failedCredits,
      improvedCount,
      retakenPassedCount,
      pendingCount,
    },
  };
}

export function estimateProcessScore(details) {
  if (!details || typeof details !== "object") {
    return { value: null, source: "none" };
  }
  const official = numberOf(details.avgProcess);
  if (official !== null && official >= 0 && official <= 10) {
    return { value: official, source: "official" };
  }
  const attVal =
    numberOf(details.attendance?.theory) ??
    numberOf(details.attendance?.practice);
  const creditsWeight = Math.max(1, numberOf(details.credits) ?? 1);
  let weightedSum = 0;
  let totalWeight = 0;
  if (attVal !== null && attVal >= 0 && attVal <= 10) {
    weightedSum += attVal * creditsWeight;
    totalWeight += creditsWeight;
  }
  for (const item of details.coef1 || []) {
    const v = numberOf(item?.value);
    if (v !== null && v >= 0 && v <= 10) {
      weightedSum += v;
      totalWeight += 1;
    }
  }
  for (const item of details.coef2 || []) {
    const v = numberOf(item?.value);
    if (v !== null && v >= 0 && v <= 10) {
      weightedSum += v * 2;
      totalWeight += 2;
    }
  }
  const hasTheoryScores =
    (details.coef1?.length || 0) > 0 || (details.coef2?.length || 0) > 0;
  if (hasTheoryScores && totalWeight > 0) {
    const avg =
      Math.round((weightedSum / totalWeight + Number.EPSILON) * 10) / 10;
    return { value: avg, source: "estimated" };
  }
  const avgPrac = numberOf(details.avgPractice);
  if (avgPrac !== null && avgPrac >= 0 && avgPrac <= 10) {
    return { value: avgPrac, source: "official" };
  }
  const pracComponents = extractPracticeComponents(details);
  if (pracComponents.length > 0) {
    const pSum = pracComponents.reduce((s, x) => s + x, 0);
    const avg =
      Math.round((pSum / pracComponents.length + Number.EPSILON) * 10) / 10;
    return { value: avg, source: "estimated" };
  }
  if (totalWeight > 0) {
    const avg =
      Math.round((weightedSum / totalWeight + Number.EPSILON) * 10) / 10;
    return { value: avg, source: "estimated" };
  }
  return { value: null, source: "none" };
}

export function computePracticeAverage(scores = [], extraScore = null) {
  if (!Array.isArray(scores)) return null;
  const values = [];
  for (const raw of scores) {
    const v = numberOf(raw);
    if (v === null || v < 0 || v > 10) continue;
    values.push(v);
  }
  if (extraScore !== null && extraScore !== undefined && extraScore !== "") {
    const extra = numberOf(extraScore);
    if (extra === null || extra < 0 || extra > 10) return null;
    values.push(extra);
  }
  if (!values.length) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  const finalScore = Math.round((sum / values.length + Number.EPSILON) * 10) / 10;
  const grade = gradeOfScore10(finalScore);
  if (!grade) return null;
  return {
    finalScore,
    point: grade.point,
    letter: grade.letter,
    passed: finalScore >= 4.0,
    count: values.length,
  };
}

export function requiredPracticeScoreForTarget(
  existingScores = [],
  targetFinal10
) {
  const target = numberOf(targetFinal10);
  if (!Array.isArray(existingScores) || target === null) {
    return { score: null, achievable: false };
  }
  for (let tenth = 0; tenth <= 100; tenth++) {
    const s = tenth / 10;
    const res = computePracticeAverage(existingScores, s);
    if (res && res.finalScore >= target) {
      return { score: s, achievable: true };
    }
  }
  return { score: null, achievable: false };
}

export function computeCourseFinalScore(
  processScore,
  examScore,
  processWeight = 0.4
) {
  const proc = numberOf(processScore);
  const exam = numberOf(examScore);
  const w = numberOf(processWeight);
  if (
    proc === null ||
    exam === null ||
    w === null ||
    proc < 0 ||
    proc > 10 ||
    exam < 0 ||
    exam > 10 ||
    w <= 0 ||
    w >= 1
  ) {
    return null;
  }
  const raw = proc * w + exam * (1 - w);
  const finalScore = Math.round((raw + Number.EPSILON) * 10) / 10;
  const grade = gradeOfScore10(finalScore);
  if (!grade) return null;
  return {
    finalScore,
    point: grade.point,
    letter: grade.letter,
    passed: finalScore >= 4.0,
  };
}

export function requiredExamScoreForTarget(
  processScore,
  targetFinal10,
  processWeight = 0.4
) {
  const proc = numberOf(processScore);
  const target = numberOf(targetFinal10);
  const w = numberOf(processWeight);
  if (
    proc === null ||
    target === null ||
    w === null ||
    proc < 0 ||
    proc > 10 ||
    w <= 0 ||
    w >= 1
  ) {
    return { examScore: null, achievable: false };
  }
  for (let tenth = 0; tenth <= 100; tenth++) {
    const e = tenth / 10;
    const res = computeCourseFinalScore(proc, e, w);
    if (res && res.finalScore >= target) {
      return { examScore: e, achievable: true };
    }
  }
  return { examScore: null, achievable: false };
}

export function rankOf(gpa4) {
  if (gpa4 === null || gpa4 === undefined) return "";
  const score = numberOf(gpa4);
  if (score === null) return "";
  const rounded = Math.round((score + Number.EPSILON) * 100) / 100;
  const matched = RANK_THRESHOLDS.find((item) => rounded >= item.min);
  return matched ? matched.rank : "Yếu";
}

export function gradeOfScore10(value) {
  const score = numberOf(value);
  if (score === null || score < 0 || score > 10) return null;
  const match = GRADE_BANDS.find(([minimum]) => score >= minimum);
  if (!match) return null;
  const [, point, letter] = match;
  return { score, point, letter };
}

export function gradePointOf(row) {
  const point = numberOf(row?.gradePoint ?? row?.diemTinChi);
  if (point !== null && point >= 0 && point <= 4) return point;
  const scoreGrade = gradeOfScore10(row?.finalScore ?? row?.diemTongKet);
  if (scoreGrade) return scoreGrade.point;
  const letterKey = String(row?.letter ?? row?.diemChu ?? "")
    .trim()
    .toUpperCase();
  return Object.prototype.hasOwnProperty.call(LETTER_POINTS, letterKey)
    ? LETTER_POINTS[letterKey]
    : null;
}

export function isGpaSubject(row) {
  if (!row) return false;
  if (row.excludedFromGpa === true) return false;
  const khongTinh = row.khongTinhDiemTBC;
  if (
    khongTinh === true ||
    khongTinh === 1 ||
    khongTinh === "1" ||
    String(khongTinh).toLowerCase() === "true"
  ) {
    return false;
  }
  if (row.isTinhTBC === false || row.isTinhTBC === 0 || row.isTinhTBC === "0") {
    return false;
  }
  const credits = creditsOf(row);
  if (credits !== null && credits <= 0) return false;
  const subjectName = String(
    row.subjectName ?? row.name ?? row.tenMonHoc ?? ""
  ).trim();
  const subjectCode = String(
    row.courseId ?? row.subjectId ?? row.subjectCode ?? ""
  ).trim();
  for (const pattern of NON_GPA_SUBJECT_PATTERNS) {
    if (pattern.test(subjectName) || pattern.test(subjectCode)) {
      return false;
    }
  }
  return true;
}

export function deduplicateGpaSubjects(subjects = [], overrides = {}) {
  validateSubjects(subjects);
  validateOverrides(overrides);
  const selected = new Map();
  subjects.forEach((row, sourceIndex) => {
    if (!isGpaSubject(row)) return;
    const credits = creditsOf(row);
    const key = courseKeyOf(row);
    if (credits === null || credits <= 0 || !key) return;
    let point = gradePointOf(row);
    let finalScore = row?.finalScore ?? row?.diemTongKet ?? null;
    let letter = row?.letter ?? row?.diemChu ?? "";
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, key)) {
      const rawOverride = overrides[key];
      if (
        rawOverride !== undefined &&
        rawOverride !== "" &&
        rawOverride !== null
      ) {
        const score = numberOf(rawOverride);
        const grade = score === null ? null : gradeOfScore10(score);
        if (grade) {
          point = grade.point;
          finalScore = grade.score;
          letter = grade.letter;
        }
      }
    }
    if (point === null) return;
    const candidate = {
      ...row,
      credit: credits,
      point,
      finalScore,
      letter,
      courseKey: key,
      sourceIndex: sourceIndexOf(row, sourceIndex),
    };
    const current = selected.get(key);
    if (!current || compareGradedAttempts(candidate, current) > 0)
      selected.set(key, candidate);
  });
  const totalCredits = [...selected.values()].reduce(
    (sum, s) => sum + s.credit,
    0
  );
  if (totalCredits > MAX_TOTAL_CREDITS) {
    throw new Error(`Total credits exceed limit of ${MAX_TOTAL_CREDITS}`);
  }
  return [...selected.values()];
}

const isPassed = (subject) => subject.point >= 1;

// The portal leaves failed courses out of the cumulative GPA until they are passed.
export function calculateCumulativeGpa(subjects = []) {
  return summarize(deduplicateGpaSubjects(subjects).filter(isPassed));
}

export function calculateGpa(subjects = []) {
  return summarize(deduplicateGpaSubjects(subjects));
}

function summarize(selected) {
  const credits = selected.reduce(
    (total, subject) => total + subject.credit,
    0
  );
  const weighted = selected.reduce(
    (total, subject) => total + subject.credit * subject.point,
    0
  );
  return { credits, gpa: credits ? weighted / credits : 0, subjects: selected };
}

export function simulateGpa(subjects = [], overrides = {}) {
  validateOverrides(overrides);
  const selected = deduplicateGpaSubjects(subjects, overrides);
  const simulated = selected.map((subject) => {
    let score = null;
    if (
      overrides &&
      Object.prototype.hasOwnProperty.call(overrides, subject.courseKey)
    ) {
      const raw = overrides[subject.courseKey];
      if (raw !== undefined && raw !== null && raw !== "") {
        score = numberOf(raw);
      }
    }
    const grade = score === null ? null : gradeOfScore10(score);
    if (score !== null && !grade)
      throw new Error(`Invalid predicted score for ${subject.courseKey}`);
    return grade
      ? {
          ...subject,
          finalScore: grade.score,
          point: grade.point,
          letter: grade.letter,
        }
      : subject;
  });
  const counted = simulated.filter(isPassed);
  const credits = counted.reduce((total, subject) => total + subject.credit, 0);
  const weighted4 = counted.reduce(
    (total, subject) => total + subject.credit * subject.point,
    0
  );
  const scoreSubjects = counted.filter(
    (subject) => numberOf(subject.finalScore) !== null
  );
  const scoreCredits = scoreSubjects.reduce(
    (total, subject) => total + subject.credit,
    0
  );
  const weighted10 = scoreSubjects.reduce(
    (total, subject) => total + subject.credit * numberOf(subject.finalScore),
    0
  );
  return {
    credits,
    gpa: credits ? weighted4 / credits : 0,
    gpa10: scoreCredits ? weighted10 / scoreCredits : null,
    subjects: simulated,
  };
}

export function targetOf(targetKey) {
  if (typeof targetKey !== "string" && typeof targetKey !== "number") {
    throw new Error("Invalid GPA target");
  }
  const hasNamed =
    typeof targetKey === "string" &&
    Object.prototype.hasOwnProperty.call(GPA_TARGETS, targetKey);
  const target = hasNamed ? GPA_TARGETS[targetKey] : numberOf(targetKey);
  if (
    target === null ||
    typeof target !== "number" ||
    !Number.isFinite(target) ||
    target < 0 ||
    target > 4
  ) {
    throw new Error("Invalid GPA target");
  }
  return target;
}

const IMPROVEMENT_GRADES = [
  { point: 4.0, letter: "A" },
  { point: 3.5, letter: "B+" },
  { point: 3.0, letter: "B" },
];

function candidatesOf(subject) {
  return IMPROVEMENT_GRADES.filter(
    (candidate) => candidate.point > subject.point
  ).map((candidate) => ({
    point: candidate.point,
    letter: candidate.letter,
    gain: Math.round((candidate.point - subject.point) * subject.credit * 2),
  }));
}

function projectedWith(base, choices) {
  const improved = new Map(
    choices.map(({ subject, point }) => [subject.courseKey, point])
  );
  return summarize(
    base.subjects
      .map((subject) => ({
        ...subject,
        point: improved.get(subject.courseKey) ?? subject.point,
      }))
      .filter(isPassed)
  ).gpa;
}

export function planGpa(subjects = [], targetKey) {
  const target = targetOf(targetKey);
  const official = calculateCumulativeGpa(subjects);
  const base =
    official.credits && official.gpa >= target
      ? official
      : calculateGpa(subjects);
  const requiredGain = Math.ceil(
    Math.max(0, target * base.credits - base.gpa * base.credits) * 2 - 1e-9
  );
  if (!requiredGain) {
    return {
      target,
      credits: official.credits,
      gpa: official.gpa,
      achieved: true,
      possible: true,
      customMode: false,
      suggestions: [],
      equivalentGroups: [],
      projectedGpa: official.gpa,
    };
  }

  let states = new Map([[0, []]]);
  for (const subject of base.subjects) {
    const next = new Map(states);
    for (const [gain, choices] of states) {
      for (const candidate of candidatesOf(subject)) {
        const totalGain = gain + candidate.gain;
        const nextChoices = [...choices, { subject, ...candidate }];
        const existing = next.get(totalGain);
        if (!existing || nextChoices.length < existing.length)
          next.set(totalGain, nextChoices);
      }
    }
    states = next;
  }

  const viable = [...states.entries()].filter(([gain]) => gain >= requiredGain);
  if (!viable.length) {
    return {
      target,
      credits: official.credits,
      gpa: official.gpa,
      achieved: false,
      possible: false,
      customMode: false,
      suggestions: [],
      equivalentGroups: [],
      projectedGpa: official.gpa,
    };
  }

  viable.sort(
    ([gainA, choicesA], [gainB, choicesB]) =>
      choicesA.length - choicesB.length || gainA - gainB
  );
  const [, choices] = viable[0];
  const suggestions = choices.map(({ subject, point, letter }) => ({
    index: subject.sourceIndex,
    key: subject.courseKey,
    subjectCode: subject.courseId ?? subject.subjectCode ?? "",
    subjectName: subject.subjectName ?? subject.name ?? "",
    credit: subject.credit,
    point: subject.point,
    improveTo: letter,
    improveToPoint: point,
    isCustom: false,
  }));
  const projectedGpa = projectedWith(base, choices);
  const equivalentGroups = suggestions
    .map((suggestion) => ({
      improveTo: suggestion.improveTo,
      alternatives: base.subjects
        .filter((subject) => subject.courseKey !== suggestion.key)
        .filter(
          (subject) =>
            Math.round(
              (suggestion.improveToPoint - subject.point) * subject.credit * 2
            ) ===
            Math.round(
              (suggestion.improveToPoint - suggestion.point) *
                suggestion.credit *
                2
            )
        )
        .map((subject) => ({
          index: subject.sourceIndex,
          key: subject.courseKey,
          subjectCode: subject.courseId ?? subject.subjectCode ?? "",
          subjectName: subject.subjectName ?? subject.name ?? "",
        })),
    }))
    .filter((group) => group.alternatives.length);

  return {
    target,
    credits: official.credits,
    gpa: official.gpa,
    achieved: false,
    possible: true,
    customMode: false,
    suggestions,
    equivalentGroups,
    projectedGpa,
  };
}

export function solveCustomGpaPlan(
  subjects = [],
  targetKey = "good",
  selectedKeys = [],
  targetGradeOverrides = {}
) {
  const target = targetOf(targetKey);
  validateTargetGradeOverrides(targetGradeOverrides);
  const chosen = new Set(
    (selectedKeys || []).map((key) => String(key).trim().toLowerCase())
  );
  const base = summarize(
    deduplicateGpaSubjects(subjects).filter(
      (subject) => isPassed(subject) || chosen.has(subject.courseKey)
    )
  );
  const requiredGain = Math.ceil(
    Math.max(0, target * base.credits - base.gpa * base.credits) * 2 - 1e-9
  );

  if (!requiredGain) {
    return {
      target,
      credits: base.credits,
      gpa: base.gpa,
      achieved: true,
      possible: true,
      customMode: Array.isArray(selectedKeys) && selectedKeys.length > 0,
      suggestions: [],
      projectedGpa: base.gpa,
      deficit: 0,
      additionalCreditsNeeded: 0,
    };
  }

  if (Array.isArray(selectedKeys) && selectedKeys.length === 0) {
    const additionalCreditsNeeded = Math.ceil(requiredGain / (2 * 2.0));
    return {
      target,
      credits: base.credits,
      gpa: base.gpa,
      achieved: requiredGain <= 0,
      possible: requiredGain <= 0,
      customMode: true,
      suggestions: [],
      projectedGpa: base.gpa,
      deficit: requiredGain / 2,
      additionalCreditsNeeded,
    };
  }

  const normalizedKeys = new Set(
    (selectedKeys || [])
      .map((k) => String(k).trim().toLowerCase())
      .filter(Boolean)
  );
  if (normalizedKeys.size === 0) {
    return planGpa(subjects, targetKey);
  }

  const selectedSubjects = base.subjects.filter((s) =>
    normalizedKeys.has(s.courseKey)
  );
  if (!selectedSubjects.length) {
    const additionalCreditsNeeded = Math.ceil(requiredGain / (2 * 2.0));
    return {
      target,
      credits: base.credits,
      gpa: base.gpa,
      achieved: requiredGain <= 0,
      possible: requiredGain <= 0,
      customMode: true,
      suggestions: [],
      projectedGpa: base.gpa,
      deficit: requiredGain / 2,
      additionalCreditsNeeded,
    };
  }

  let states = new Map([[0, []]]);
  for (const subject of selectedSubjects) {
    const next = new Map();
    const rawGrade =
      targetGradeOverrides &&
      Object.prototype.hasOwnProperty.call(
        targetGradeOverrides,
        subject.courseKey
      )
        ? targetGradeOverrides[subject.courseKey]
        : undefined;
    const explicitGrade = rawGrade
      ? String(rawGrade).trim().toUpperCase()
      : undefined;
    let candidates = candidatesOf(subject);
    if (
      explicitGrade &&
      Object.prototype.hasOwnProperty.call(LETTER_POINTS, explicitGrade)
    ) {
      const p = LETTER_POINTS[explicitGrade];
      if (p > subject.point) {
        candidates = [
          {
            point: p,
            letter: explicitGrade,
            gain: Math.round((p - subject.point) * subject.credit * 2),
          },
        ];
      }
    }
    if (!candidates.length) {
      for (const [gain, choices] of states) {
        next.set(gain, [
          ...choices,
          { subject, point: subject.point, letter: subject.letter, gain: 0 },
        ]);
      }
    } else {
      for (const [gain, choices] of states) {
        for (const candidate of candidates) {
          const totalGain = gain + candidate.gain;
          const nextChoices = [...choices, { subject, ...candidate }];
          const existing = next.get(totalGain);
          if (!existing || nextChoices.length < existing.length) {
            next.set(totalGain, nextChoices);
          }
        }
      }
    }
    states = next;
  }

  const viable = [...states.entries()].filter(([gain]) => gain >= requiredGain);
  if (viable.length > 0) {
    viable.sort(([gainA, choicesA], [gainB, choicesB]) => {
      const sumPointsA = choicesA.reduce((sum, c) => sum + c.point, 0);
      const sumPointsB = choicesB.reduce((sum, c) => sum + c.point, 0);
      return sumPointsA - sumPointsB || gainA - gainB;
    });
    const [gain, choices] = viable[0];
    const suggestions = choices.map(({ subject, point, letter }) => ({
      index: subject.sourceIndex,
      key: subject.courseKey,
      subjectCode: subject.courseId ?? subject.subjectCode ?? "",
      subjectName: subject.subjectName ?? subject.name ?? "",
      credit: subject.credit,
      point: subject.point,
      improveTo: letter,
      improveToPoint: point,
      isCustom: true,
    }));
    const projectedGpa = (base.gpa * base.credits + gain / 2) / base.credits;
    return {
      target,
      credits: base.credits,
      gpa: base.gpa,
      achieved: false,
      possible: true,
      customMode: true,
      suggestions,
      projectedGpa,
      deficit: 0,
      additionalCreditsNeeded: 0,
    };
  }

  const maxEntry = [...states.entries()].sort(
    ([gainA], [gainB]) => gainB - gainA
  )[0];
  const maxGain = maxEntry ? maxEntry[0] : 0;
  const bestChoices = maxEntry ? maxEntry[1] : [];
  const suggestions = bestChoices.map(({ subject, point, letter }) => ({
    index: subject.sourceIndex,
    key: subject.courseKey,
    subjectCode: subject.courseId ?? subject.subjectCode ?? "",
    subjectName: subject.subjectName ?? subject.name ?? "",
    credit: subject.credit,
    point: subject.point,
    improveTo: letter,
    improveToPoint: point,
    isCustom: true,
  }));

  const projectedGpa = (base.gpa * base.credits + maxGain / 2) / base.credits;
  const deficitGain = requiredGain - maxGain;
  const additionalCreditsNeeded = Math.ceil(deficitGain / (2 * 2.0));

  return {
    target,
    credits: base.credits,
    gpa: base.gpa,
    achieved: false,
    possible: false,
    customMode: true,
    suggestions,
    projectedGpa,
    deficit: deficitGain / 2,
    additionalCreditsNeeded,
  };
}

if (
  typeof process !== "undefined" &&
  Array.isArray(process?.argv) &&
  process.argv.includes("--self-check")
) {
  console.assert(gradeOfScore10(8.5)?.point === 4, "8.5 must map to A");
  console.assert(gradeOfScore10(7.8)?.point === 3.5, "7.8 must map to B+");
  console.assert(gradeOfScore10(4)?.point === 1, "4.0 must map to D");
  const rows = [
    { courseId: "a", credits: 3, finalScore: 4 },
    { courseId: "a", credits: 3, finalScore: 8.5 },
    { courseId: "b", credits: 2, finalScore: 7, excludedFromGpa: true },
    { courseId: "c", credits: 2, finalScore: 5.5 },
    {
      courseId: "d",
      credits: 3,
      finalScore: 4,
      subjectName: "Giáo dục thể chất 1",
    },
  ];
  const result = calculateGpa(rows);
  console.assert(
    result.credits === 5 && Math.abs(result.gpa - 3.2) < 0.001,
    "attempt or exclusion rule failed"
  );
  const plan = planGpa(rows, 3.6);
  console.assert(
    plan.possible &&
      plan.suggestions.length === 1 &&
      plan.suggestions[0].improveTo === "B",
    "minimum plan failed"
  );
  const customPlan = solveCustomGpaPlan(rows, 3.6, ["c"]);
  console.assert(
    customPlan.customMode && customPlan.suggestions[0].key === "c",
    "custom plan selection failed"
  );
  console.log("gpa self-check ok");
}
