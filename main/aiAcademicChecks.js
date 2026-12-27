import { parseSemesterOrder } from "../app/utils/gpa.js";
import { numberOf } from "../app/utils/format.js";
import { attendanceResult, scholarshipLevelOf } from "./aiKnowledge.js";

const fixed = (value) => Number(value).toFixed(2);

// QĐ 832, Điều 21.
export function studyYearOf(credits) {
  return credits < 38 ? 1 : credits < 76 ? 2 : credits < 114 ? 3 : 4;
}

// QĐ 832, Điều 25: only credits that had to be retaken count.
export function retakeLimitCheck(resolved, programCredits) {
  const limit = Number((programCredits * 0.05).toFixed(2));
  const retaken = resolved.stats.retakeCredits;
  const unresolved = resolved.courses.filter(
    (row) => row.resolution === "failed" && row.attemptCount === 1
  );
  const possible =
    retaken +
    unresolved.reduce((sum, row) => sum + Number(row.credits || 0), 0);
  return {
    limitCredits: limit,
    retakenCredits: retaken,
    overLimit: retaken > limit,
    ...(unresolved.length
      ? {
          failedNotYetRetaken: unresolved.map((row) => row.subjectName),
          creditsIfThoseAreRetaken: possible,
          overLimitIfThoseAreRetaken: possible > limit,
        }
      : {}),
    note: "Vượt mốc này thì hạng Giỏi hoặc Xuất sắc bị hạ một bậc; hạng Khá trở xuống không bị hạ. Học cải thiện môn đã đạt không tính.",
  };
}

function gradedSemesters(data) {
  return Object.entries(data.semesterSummaries || {})
    .map(([name, row]) => ({ name, ...row, order: parseSemesterOrder(name) }))
    .filter((row) => numberOf(row.semGpa4) !== null)
    .sort((a, b) => b.order - a.order);
}

function lastCompleted(data) {
  const pending = new Set(
    (data.subjects || [])
      .filter((row) => row.isPending)
      .map((row) => row.semester)
  );
  return gradedSemesters(data).find(
    (row) => !pending.has(row.name) && row.order % 10 < 3
  );
}

const coursesOf = (data, semester) =>
  (data.subjects || []).filter(
    (row) => row.semester === semester && !row.excludedFromGpa
  );

const creditsOf = (rows) =>
  rows.reduce((sum, row) => sum + Number(row.credits || 0), 0);

// QĐ 832, Điều 22: a warning needs two of the three conditions.
export function academicWarningCheck(data, resolved) {
  const semester = lastCompleted(data);
  if (!semester) return null;
  const rows = coursesOf(data, semester.name);
  const failed = rows.filter((row) => /^F/.test(row.letter || ""));
  const failedShare = rows.length ? creditsOf(failed) / creditsOf(rows) : 0;
  const isFirst = gradedSemesters(data).at(-1)?.name === semester.name;
  const semesterMinimum = isFirst ? 0.8 : 1;
  const year = studyYearOf(numberOf(data.summary?.accumulatedCredits) ?? 0);
  const cumulativeMinimum = [1.2, 1.4, 1.6, 1.8][year - 1];
  const cumulative = numberOf(data.summary?.cumGpa4) ?? 0;
  const outstanding = resolved.stats.failedCredits;
  const conditions = {
    "tín chỉ không đạt trong kỳ trên 50% hoặc F tồn đọng trên 24 tín chỉ":
      failedShare > 0.5 || outstanding > 24,
    [`GPA học kỳ dưới ${fixed(semesterMinimum)}`]:
      numberOf(semester.semGpa4) < semesterMinimum,
    [`GPA tích lũy dưới ${fixed(cumulativeMinimum)} (năm thứ ${year})`]:
      cumulative < cumulativeMinimum,
  };
  const met = Object.values(conditions).filter(Boolean).length;
  return {
    semester: semester.name,
    semesterGpa: fixed(semester.semGpa4),
    cumulativeGpa: fixed(cumulative),
    outstandingFailedCredits: outstanding,
    conditions,
    conditionsMet: met,
    atRisk: met >= 2,
  };
}

// QĐ 863: both study and training ranks must reach the level.
export function scholarshipCheck(data) {
  const semester = lastCompleted(data);
  if (!semester) return null;
  const gpa = numberOf(semester.semGpa4);
  const training = numberOf(semester.trainingPoint);
  const credits = creditsOf(coursesOf(data, semester.name));
  const level = training === null ? null : scholarshipLevelOf(gpa, training);
  const minimumCredits = 15;
  return {
    semester: semester.name,
    semesterGpa: fixed(gpa),
    trainingPoint: training,
    credits,
    minimumCredits,
    meetsBasicConditions:
      training === null ? null : level !== null && credits >= minimumCredits,
    level,
    notChecked: [
      "kỷ luật",
      "đóng học phí",
      "điểm thi lần thứ nhất",
      "quỹ học bổng",
    ],
    note: "App chưa kiểm tra được các mục trong notChecked, nên đạt điều kiện cơ bản không có nghĩa chắc chắn được nhận.",
  };
}

export function attendanceCheck(row) {
  const { totalPeriods: total, absentPeriods: absent } = row;
  if (!(total > 0)) return null;
  const percent = Number(((absent / total) * 100).toFixed(1));
  return {
    percent,
    ...attendanceResult(percent),
    periodsLeftBeforeBan: Math.max(0, Math.floor(total / 2) - absent),
  };
}

export function graduationPlan(data, base, target) {
  const required = numberOf(data.curriculum?.totalRequiredCredits);
  if (!required) return null;
  const passed = base.subjects.filter((row) => row.point >= 1);
  const passedCredits = passed.reduce((sum, row) => sum + row.credit, 0);
  const passedPoints = passed.reduce(
    (sum, row) => sum + row.credit * row.point,
    0
  );
  const remaining = required - passedCredits;
  if (remaining <= 0) return null;
  const needed = (target * required - passedPoints) / remaining;
  return {
    programGpaCredits: required,
    passedCredits,
    remainingCredits: remaining,
    averageNeededOverRemaining: fixed(
      Math.max(0, Math.ceil(needed * 100 - 1e-9) / 100)
    ),
    possibleWithoutImprovingPast: needed <= 4 + 1e-9,
    maxFinalGpa: fixed((passedPoints + 4 * remaining) / required),
  };
}
