import {
  calculateCumulativeGpa,
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
  isGpaSubject,
  parseSemesterOrder,
  resolveCourseRecords,
  computeCourseFinalScore,
  detectCourseGradingMode,
  estimateProcessScore,
  requiredExamScoreForTarget,
} from "../app/utils/gpa.js";
import { vietnamNow } from "../app/utils/date.js";
import { courseKeyOf, rankOf, numberOf } from "../app/utils/format.js";
import {
  REGULATION_MATCH_SCORE,
  regulationChecks,
  fold,
  searchKnowledge,
  searchKnowledgeHybrid,
} from "./aiKnowledge.js";
import { AI_ALLOWED_TOOLS, GRADE_BANDS } from "../app/constants.js";
import {
  LECTURER_WORDS,
  courseInSemesters,
  courseStats,
  matchCourses,
  matchesName,
  resolveSemesters,
} from "./aiCourses.js";
import {
  examDays,
  getSchedule,
  scheduleFacts,
  searchExams,
} from "./aiScheduleTools.js";
import {
  academicWarningCheck,
  attendanceCheck,
  graduationPlan,
  retakeLimitCheck,
  scholarshipCheck,
  studyYearOf,
} from "./aiAcademicChecks.js";
import { semesterCourses, simulateSemester } from "./aiSimulation.js";

const fmt = (v) =>
  v != null && Number.isFinite(Number(v)) ? Number(v).toFixed(2) : null;

const ALLOWED_TOOL_SET = new Set(AI_ALLOWED_TOOLS);

export const TOOL_DEFINITIONS = [
  {
    name: "get_schedule",
    description:
      "Read the student's class or exam schedule for a date range or relative day (today, tomorrow, day_after_tomorrow, yesterday, this_week, next_week, last_week), optionally filtered by course name or type.",
    parameters: {
      type: "object",
      properties: {
        relativeDay: {
          type: "string",
          enum: [
            "today",
            "tomorrow",
            "day_after_tomorrow",
            "yesterday",
            "this_week",
            "next_week",
            "last_week",
          ],
          description: "Relative date shortcut based on current Vietnam date.",
        },
        from: {
          type: "string",
          description:
            "Start date YYYY-MM-DD (optional if relativeDay is set).",
        },
        to: {
          type: "string",
          description: "End date YYYY-MM-DD (defaults to from).",
        },
        type: {
          type: "string",
          enum: ["all", "class", "exam"],
          description: "Filter by class, exam, or all.",
        },
        courseQuery: {
          type: "string",
          description: "Optional course name, room or teacher filter.",
        },
      },
    },
  },
  {
    name: "search_exams",
    description:
      "Search upcoming and past exam dates, times, and rooms across the whole downloaded schedule, for one course or all courses.",
    parameters: {
      type: "object",
      properties: {
        courseQuery: {
          type: "string",
          description: "Course name or keyword to filter exams.",
        },
        semester: {
          type: "string",
          description: "Optional semester label.",
        },
      },
    },
  },
  {
    name: "get_academic_summary",
    description:
      "Get the student's overall GPA (official and local), academic rank, accumulated credits, debt credits, pending/failed course counts, and current semester.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "find_courses",
    description:
      "Find, filter, sort and count courses in the student's transcript. Returns statistics (letter counts, highest, lowest, GPA of the selection) with the list.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Course name or code." },
        semester: {
          type: "string",
          description:
            'Semester as the student said it, e.g. "kỳ này", "kỳ trước", "kỳ 2 năm 3", "1 (2025-2026)".',
        },
        status: {
          type: "string",
          enum: [
            "all",
            "passed",
            "failed",
            "pending",
            "excluded",
            "improved",
            "retaken",
          ],
          description: "Course status filter.",
        },
        letterGrade: {
          type: "string",
          description: 'One or more letter grades, e.g. "D,D+".',
        },
        minScore: { type: "number", description: "Lowest 10-point score." },
        maxScore: { type: "number", description: "Highest 10-point score." },
        sortBy: {
          type: "string",
          enum: ["score_desc", "score_asc", "credits_desc"],
        },
      },
    },
  },
  {
    name: "get_failed_or_pending_courses",
    description:
      "List all failed courses (F or F+) and all pending courses (currently enrolled without final grades).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "simulate_gpa",
    description:
      "Hypothetically simulate cumulative GPA if one course, MULTIPLE courses together (courses array), or all GPA courses in the current semester receive a 10-point score (0-10) or letter grade (A, B+, B, C+, C, D+, D, F+, F). Also computes the exam score needed for each letter grade from a process score, and the effect of a semester GPA. Official grades never change.",
    parameters: {
      type: "object",
      properties: {
        courses: {
          type: "array",
          description:
            "Use this when simulating 2 or more courses TOGETHER to get their combined GPA impact.",
          items: {
            type: "object",
            properties: {
              courseQuery: { type: "string" },
              score: { type: "number" },
              letterGrade: {
                type: "string",
                enum: ["A", "B+", "B", "C+", "C", "D+", "D", "F+", "F"],
              },
            },
          },
        },
        courseQuery: {
          type: "string",
          description: "Course name or code when simulating a single course.",
        },
        score: {
          type: "number",
          description: "Hypothetical 10-point score (0 to 10).",
        },
        letterGrade: {
          type: "string",
          enum: ["A", "B+", "B", "C+", "C", "D+", "D", "F+", "F"],
          description:
            "Optional hypothetical letter grade instead of numeric score.",
        },
        processScore: {
          type: "number",
          description:
            "Process score (điểm quá trình, 10-point) when asking which exam score is needed.",
        },
        examScore: {
          type: "number",
          description: "Hypothetical final exam score (10-point).",
        },
        targetGrade: {
          type: "string",
          enum: ["A", "B+", "B", "C+", "C", "D+", "D"],
          description: "Letter grade wanted for the course.",
        },
        semesterGpa: {
          type: "number",
          description:
            "Hypothetical GPA (0 to 4) of the current semester, or of extraCredits.",
        },
        extraCredits: {
          type: "number",
          description:
            "Hypothetical number of new credits not yet in the transcript.",
        },
        scope: {
          type: "string",
          enum: ["course", "multi_course", "currentSemester", "exam"],
          description:
            "Whether to simulate a single course, multiple courses combined, or the entire current semester.",
        },
      },
    },
  },
  {
    name: "plan_gpa",
    description:
      "Compute an exact mathematical plan to reach a target 4.0 cumulative GPA (e.g., 2.5 Khá, 3.2 Giỏi, 3.6 Xuất sắc), including required semester GPA and A-grade counts for current pending courses, past courses to improve, AND the average needed over all remaining program credits to graduate with that GPA.",
    parameters: {
      type: "object",
      properties: {
        target: {
          type: "number",
          description: "Target cumulative GPA on the 4.0 scale (0.0 to 4.0).",
        },
        mode: {
          type: "string",
          enum: ["auto", "current_semester", "improve_past"],
          description:
            "Plan using current pending courses, past retakes/improvements, or both (auto).",
        },
      },
      required: ["target"],
    },
  },
  {
    name: "get_curriculum_progress",
    description:
      "Compare accumulated credits against the student's normalized curriculum (major, cohort, required credits).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_learning_trend",
    description:
      "Analyze GPA progression across completed semesters to determine whether performance is improving, stable, or declining.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_attendance",
    description:
      "Read the student's recorded absences per course: sessions with and without permission, periods missed, absence rate, attendance score and exam ban status.",
    parameters: {
      type: "object",
      properties: {
        courseQuery: { type: "string", description: "Course name." },
        semester: {
          type: "string",
          description:
            "Semester as the student said it. Defaults to the current one.",
        },
      },
    },
  },
  {
    name: "search_regulations",
    description:
      "Retrieve official UNETI training regulations and student-affairs documents for rules on retakes, grade improvement, graduation, academic warning, expulsion, leave of absence, exams, scholarships, training points, discipline, tuition exemption, online learning, second degree, library, credits, course withdrawal, and where to submit administrative requests.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Regulation topic or question to search.",
        },
      },
      required: ["query"],
    },
  },
];

function resolveScoreFromArgs(args) {
  if (typeof args.letterGrade === "string" && args.letterGrade.trim()) {
    const band = GRADE_BANDS.find(
      (row) => row[2] === args.letterGrade.trim().toUpperCase()
    );
    if (band) return band[0];
  }
  if (args.score !== undefined && args.score !== null) {
    const numeric = Number(args.score);
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

function computePendingSemesterPlan(base, pending, target) {
  const existingByKey = new Map(
    (base.subjects || []).map((s) => [courseKeyOf(s), s])
  );
  let newCredits = 0;
  let retakeCredits = 0;
  let retakePriorPoints = 0;
  const effectivePending = [];
  for (const s of pending) {
    const cr = s.credits || s.credit || 0;
    if (cr <= 0) continue;
    const prev = existingByKey.get(courseKeyOf(s));
    if (prev) {
      retakeCredits += cr;
      retakePriorPoints += (prev.point || 0) * cr;
    } else {
      newCredits += cr;
    }
    effectivePending.push({
      ...s,
      _credits: cr,
      _prevPoint: prev ? prev.point || 0 : 0,
    });
  }
  const pendingCredits = newCredits + retakeCredits;
  if (pendingCredits <= 0) return null;

  const totalCreditsAfter = base.credits + newCredits;
  const nonPendingPoints = base.gpa * base.credits - retakePriorPoints;
  const neededPoints = target * totalCreditsAfter;
  const diffPoints = neededPoints - nonPendingPoints;
  const neededSemGpa = diffPoints / pendingCredits;
  const maxPossibleGpa =
    totalCreditsAfter > 0
      ? (nonPendingPoints + 4.0 * pendingCredits) / totalCreditsAfter
      : base.gpa;

  const sorted = [...effectivePending].sort((a, b) => b._credits - a._credits);
  let minAWithBPlus = 0;
  let gainBPlus = 3.5 * pendingCredits;
  for (const c of sorted) {
    if (gainBPlus >= diffPoints - 1e-9) break;
    gainBPlus += 0.5 * c._credits;
    minAWithBPlus++;
  }
  let minAWithB = 0;
  let gainB = 3.0 * pendingCredits;
  for (const c of sorted) {
    if (gainB >= diffPoints - 1e-9) break;
    gainB += 1.0 * c._credits;
    minAWithB++;
  }

  return {
    pendingCoursesCount: effectivePending.length,
    pendingCredits,
    possibleInCurrentSemester: neededSemGpa <= 4.0 + 1e-9,
    neededSemesterGpa:
      neededSemGpa <= 4.0 + 1e-9 ? fmt(Math.max(0, neededSemGpa)) : null,
    maxPossibleCumulativeGpa: fmt(maxPossibleGpa),
    minACoursesIfOthersBPlus: neededSemGpa <= 4.0 + 1e-9 ? minAWithBPlus : null,
    minACoursesIfOthersB: neededSemGpa <= 4.0 + 1e-9 ? minAWithB : null,
    pendingCourses: effectivePending.slice(0, 15).map((c) => ({
      subject: c.subjectName,
      code: c.courseId,
      credits: c._credits,
    })),
  };
}

function numericBest(semesters, direction) {
  const graded = semesters.filter((s) => s.gpa !== null && !s.inProgress);
  return (
    [...graded].sort(
      (a, b) => direction * (Number(b.gpa) - Number(a.gpa))
    )[0] ?? null
  );
}

const TARGET_SCORES = GRADE_BANDS.filter(([, point]) => point >= 1);

// Small models swap these two scores, so they are read from the question itself.
function examScoresIn(message, courseQuery) {
  const q = fold(message);
  const read = (pattern) => {
    const value = Number(q.match(pattern)?.[1].replace(",", ".") ?? NaN);
    return value >= 0 && value <= 10 ? value : null;
  };
  const processScore = read(
    /\b(?:qua trinh|thuong ky|qt)\D{0,12}?(\d+(?:[.,]\d+)?)\b/
  );
  if (processScore === null) {
    const examScore = read(
      /\bthi\b[^,.?]{0,40}?\b(?:duoc|dat)\s+(\d+(?:[.,]\d+)?)\b(?! *(?:mon|lan|tin))/
    );
    return examScore !== null && courseQuery
      ? { scope: "exam", courseQuery, examScore }
      : null;
  }
  if (!/\bthi\b/.test(q)) return null;
  const examScore = read(
    /\bthi (?:(?:lai|cuoi ky|ket thuc|duoc|dat|la) )*(\d+(?:[.,]\d+)?)\b(?! (?:mon|lan|tin))/
  );
  return { scope: "exam", processScore, examScore };
}

const REMAINING_COURSES =
  /\b(?:mon|hoc phan)\b.{0,20}\b(?:con lai|cho diem|chua co diem)\b/;

const asksAboutRemaining = (message) =>
  REMAINING_COURSES.test(fold(message)) &&
  !/\b(?:tot nghiep|ra truong|chuong trinh)\b/.test(fold(message));

function semesterRows(data, names, inProgress) {
  return names
    .filter((name) => data?.semesterSummaries?.[name])
    .map((name) => {
      const row = data.semesterSummaries[name];
      return {
        semester: name,
        gpa: fmt(numberOf(row.semGpa4)),
        rank: rankOf(numberOf(row.semGpa4)) || null,
        cumulativeGpa: fmt(numberOf(row.cumGpa4)),
        trainingPoint: numberOf(row.trainingPoint),
        trainingRank: row.trainingRank || null,
        ...(inProgress.has(name) ? { inProgress: true } : {}),
      };
    });
}

const pendingSemesters = (data) =>
  new Set(
    (data?.subjects || []).filter((r) => r.isPending).map((r) => r.semester)
  );

// Official figures of the semesters named in the question.
function askedSemesters(data, message) {
  const rows = semesterRows(
    data,
    resolveSemesters(message || "", data),
    pendingSemesters(data)
  );
  return rows.length ? { askedSemesters: rows } : {};
}

async function simulateExam(args, data, runGpa) {
  const resolved = resolveCourseRecords(data?.subjects || []);
  const matches = args.courseQuery
    ? matchCourses(resolved.courses, args.courseQuery)
    : [];
  if (matches.length > 1)
    return {
      error: `Có nhiều môn khớp với "${args.courseQuery}". Hãy chỉ rõ mã môn.`,
      matches: matches.map((m) => ({
        subject: m.subjectName,
        code: m.courseId,
      })),
    };
  const course = matches[0] ?? null;
  if (args.courseQuery && !course && args.processScore == null)
    return {
      error: `Không tìm thấy môn "${args.courseQuery}" trong bảng điểm và chưa có điểm quá trình để tính.`,
    };
  if (course && detectCourseGradingMode(course.details) === "practice")
    return {
      error: `Môn ${course.subjectName} là học phần thực hành: điểm học phần là trung bình các điểm đánh giá bộ phận, không theo công thức 40% quá trình và 60% thi.`,
    };
  const recorded = course ? estimateProcessScore(course.details) : null;
  const process = numberOf(args.processScore) ?? recorded?.value ?? null;
  const exam = numberOf(args.examScore);
  if (
    process === null ||
    process < 0 ||
    process > 10 ||
    (exam !== null && (exam < 0 || exam > 10))
  )
    return {
      error:
        process === null
          ? `${course ? `Môn ${course.subjectName} chưa có điểm quá trình trong bảng điểm. ` : ""}Cần điểm quá trình (0 đến 10) để tính điểm thi cần đạt. Công thức: 40% điểm quá trình + 60% điểm thi.`
          : "Điểm quá trình và điểm thi phải từ 0 đến 10.",
    };
  const result = {
    scope: "exam",
    isHypothetical: true,
    formula: "40% điểm quá trình + 60% điểm thi, làm tròn 1 chữ số",
    ...(course
      ? {
          subject: course.subjectName,
          code: course.courseId,
          credits: course.credits,
        }
      : {}),
    processScore: process,
    processScoreSource:
      numberOf(args.processScore) !== null ? "câu hỏi" : "bảng điểm",
    examScoreNeeded: Object.fromEntries(
      TARGET_SCORES.map(([minimum, , letter]) => [
        letter,
        requiredExamScoreForTarget(process, minimum).examScore ??
          "không thể đạt",
      ])
    ),
    ...(args.targetGrade
      ? { targetGrade: String(args.targetGrade).trim().toUpperCase() }
      : {}),
  };
  if (exam === null) return result;
  const final = computeCourseFinalScore(process, exam);
  result.examScore = exam;
  result.finalScore = final.finalScore;
  result.letter = final.letter;
  result.passed = final.passed;
  if (course && isGpaSubject(course)) {
    const projected = await runGpa("simulate", data.subjects, {
      [course.courseKey]: final.finalScore,
    });
    result.currentGpa = fmt(calculateCumulativeGpa(data.subjects).gpa);
    result.projectedGpa = fmt(projected.gpa);
  }
  return result;
}

function simulateCredits(args, data) {
  const base = calculateCumulativeGpa(data.subjects);
  const extra = numberOf(args.extraCredits);
  const score = resolveScoreFromArgs(args);
  const point =
    numberOf(args.semesterGpa) ?? gradeOfScore10(score)?.point ?? null;
  if (
    point === null ||
    point < 0 ||
    point > 4 ||
    (extra !== null && !(extra > 0 && extra <= 200))
  )
    return {
      error: "Cần GPA giả định từ 0 đến 4 và số tín chỉ hợp lệ để mô phỏng.",
    };
  let priorCredits = base.credits;
  let priorPoints = base.gpa * base.credits;
  let credits = extra;
  if (credits === null) {
    const selection = semesterCourses(data);
    const pending = selection.courses.filter((row) => row.isPending);
    if (!pending.length)
      return { error: "Kỳ hiện tại không còn môn tính GPA nào chờ điểm." };
    const keys = new Set(selection.courses.map(courseKeyOf));
    const before = calculateCumulativeGpa(
      data.subjects.filter(
        (row) =>
          !(keys.has(courseKeyOf(row)) && row.semester === selection.semester)
      )
    );
    const replaced = before.subjects.filter((row) => keys.has(row.courseKey));
    credits = selection.courses.reduce(
      (sum, row) => sum + Number(row.credits),
      0
    );
    priorCredits =
      before.credits - replaced.reduce((sum, row) => sum + row.credit, 0);
    priorPoints =
      before.gpa * before.credits -
      replaced.reduce((sum, row) => sum + row.credit * row.point, 0);
  }
  const total = priorCredits + credits;
  const gpa = (priorPoints + point * credits) / total;
  return {
    scope: extra === null ? "semesterGpa" : "extraCredits",
    isHypothetical: true,
    assumedGpa: fmt(point),
    assumedCredits: credits,
    currentGpa: fmt(base.gpa),
    projectedGpa: fmt(gpa),
    projectedRank: rankOf(gpa),
    gpaCreditsAfter: total,
  };
}

export function createToolRegistry({
  loadAcademic,
  loadSchedule,
  loadAllSchedules = null,
  embedFn = null,
  embedKey = null,
  runGpa = (op, ...args) =>
    ({ simulate: simulateGpa, plan: planGpa })[op](...args),
  now = vietnamNow,
}) {
  return {
    isAllowed(name) {
      return typeof name === "string" && ALLOWED_TOOL_SET.has(name);
    },
    async execute(name, args = {}, context = {}) {
      if (!ALLOWED_TOOL_SET.has(name)) {
        throw new Error(`Tool ${name} not recognized`);
      }
      const started = Date.now();
      const safeArgs = args && typeof args === "object" ? args : {};
      switch (name) {
        case "get_schedule":
        case "search_exams": {
          const run = name === "get_schedule" ? getSchedule : searchExams;
          const result = await run(safeArgs, context, {
            loadSchedule,
            loadAllSchedules,
            now,
          });
          return { ...result, elapsedMs: Date.now() - started };
        }

        case "get_academic_summary": {
          const data = await loadAcademic();
          if (!data || !data.subjects?.length) {
            return {
              tool: "get_academic_summary",
              loaded: false,
              message:
                "Chưa có bảng điểm được lưu. Hãy mở mục GPA để tải bảng điểm.",
              elapsedMs: Date.now() - started,
            };
          }
          const base = calculateCumulativeGpa(data.subjects);
          const resolved = resolveCourseRecords(data.subjects);
          const official = data.summary;
          const pending = resolved.courses.filter((r) => r.isPending);
          const failed = calculateGpa(data.subjects).subjects.filter(
            (r) => r.point < 1
          );
          const officialGpa =
            numberOf(official?.cumGpa4) !== null ? fmt(official.cumGpa4) : null;
          const semesters = Object.entries(data.semesterSummaries || {})
            .sort(([a], [b]) => parseSemesterOrder(b) - parseSemesterOrder(a))
            .slice(0, 12)
            .map(([name, s]) => ({
              semester: name,
              ...(pending.some((r) => r.semester === name)
                ? { inProgress: true }
                : {}),
              gpa: numberOf(s.semGpa4) !== null ? fmt(s.semGpa4) : null,
              rank: rankOf(numberOf(s.semGpa4)) || null,
              cumulativeGpa: fmt(numberOf(s.cumGpa4)),
              trainingPoint: numberOf(s.trainingPoint),
              trainingRank: s.trainingRank || null,
            }));
          const latestTraining =
            semesters.find((s) => s.trainingPoint !== null) || null;
          const curr = data.curriculum;
          const isFreshCurr =
            curr &&
            (curr.totalProgramCredits != null ||
              curr.courses?.some((c) => c.category));
          const currReqGpa = isFreshCurr
            ? numberOf(curr.totalRequiredCredits)
            : null;
          return {
            tool: "get_academic_summary",
            loaded: true,
            ...(data.profile ? { profile: data.profile } : {}),
            computedGpa: fmt(base.gpa),
            officialGpa,
            officialGpa10: numberOf(official?.cumGpa10),
            rank: rankOf(official?.cumGpa4 ?? base.gpa),
            studyYear: studyYearOf(
              numberOf(official?.accumulatedCredits) ?? base.credits
            ),
            gpaCredits: base.credits,
            registeredCredits: numberOf(official?.registeredCredits) ?? null,
            accumulatedCredits:
              numberOf(official?.accumulatedCredits) ?? base.credits,
            debtCredits: numberOf(official?.debtCredits) ?? 0,
            retakeCredits: resolved.stats.retakeCredits,
            ...(currReqGpa
              ? {
                  curriculumGpaCredits: currReqGpa,
                  curriculumNonGpaCredits: numberOf(curr.nonGpaCredits) ?? 0,
                  curriculumTotalCredits: numberOf(curr.totalProgramCredits),
                  retakeLimit: retakeLimitCheck(resolved, currReqGpa),
                }
              : {}),
            warningCheck: academicWarningCheck(data, resolved),
            scholarshipCheck: scholarshipCheck(data),
            improvedCount: resolved.stats.improvedCount,
            retakenPassedCount: resolved.stats.retakenPassedCount,
            pendingCount: pending.length,
            pendingCredits: pending.reduce(
              (s, c) => s + (Number(c.credits) || 0),
              0
            ),
            failedCount: failed.length,
            totalCourses: resolved.courses.length,
            currentSemester: data.currentSemester || null,
            ...(latestTraining
              ? {
                  latestTrainingPoint: {
                    semester: latestTraining.semester,
                    score: latestTraining.trainingPoint,
                    rank: latestTraining.trainingRank,
                  },
                }
              : {}),
            semesters,
            ...askedSemesters(data, context.message),
            updatedAt: data.updated_at ?? null,
            stale: data.updated_at
              ? Date.now() - data.updated_at > 86400000
              : false,
            elapsedMs: Date.now() - started,
          };
        }

        case "find_courses": {
          const data = await loadAcademic();
          if (!data || !data.subjects?.length) {
            return {
              tool: "find_courses",
              loaded: false,
              items: [],
              elapsedMs: Date.now() - started,
            };
          }
          const resolved = resolveCourseRecords(data.subjects);
          let list = resolved.courses;
          if (safeArgs.query) list = matchCourses(list, safeArgs.query);
          const asked =
            context.singleCall !== false
              ? resolveSemesters(context.message || "", data)
              : [];
          const semesters = asked.length
            ? asked
            : resolveSemesters(safeArgs.semester || "", data);
          if (safeArgs.semester && !semesters.length)
            return {
              tool: "find_courses",
              loaded: true,
              totalFound: 0,
              items: [],
              error: `Không có học kỳ "${safeArgs.semester}" trong bảng điểm.`,
              elapsedMs: Date.now() - started,
            };
          if (semesters.length)
            list = list
              .filter((r) =>
                r.attempts.some((a) => semesters.includes(a.semester))
              )
              .map((r) => courseInSemesters(r, semesters));
          if (safeArgs.status === "failed") {
            list = list.filter(
              (r) => r.resolution === "failed" || r.resolution === "retaking"
            );
          } else if (safeArgs.status === "passed") {
            list = list.filter(
              (r) =>
                r.resolution === "passed" ||
                r.resolution === "improved" ||
                r.resolution === "retaken_passed"
            );
          } else if (safeArgs.status === "pending") {
            list = list.filter((r) => r.isPending);
          } else if (safeArgs.status === "excluded") {
            list = list.filter((r) => r.excludedFromGpa || !isGpaSubject(r));
          } else if (["improved", "retaken"].includes(safeArgs.status)) {
            list = list.filter((r) =>
              ["improved", "improving", "retaken_passed", "retaking"].includes(
                r.resolution
              )
            );
          }
          const letters = String(safeArgs.letterGrade || "")
            .toUpperCase()
            .split(/[^A-F+]+/)
            .filter(Boolean);
          if (letters.length)
            list = list.filter((r) => letters.includes(r.bestGraded?.letter));
          const scoreOf = (r) => numberOf(r.bestGraded?.finalScore);
          const minScore = numberOf(safeArgs.minScore);
          const maxScore = numberOf(safeArgs.maxScore);
          if (minScore !== null)
            list = list.filter(
              (r) => scoreOf(r) !== null && scoreOf(r) >= minScore
            );
          if (maxScore !== null)
            list = list.filter(
              (r) => scoreOf(r) !== null && scoreOf(r) <= maxScore
            );
          const askedCredits = fold(context.message || "").match(
            /\bmon(?: nao)? (?:co )?(\d) (?:tin|tc)\b/
          );
          if (askedCredits)
            list = list.filter(
              (r) => Number(r.credits) === Number(askedCredits[1])
            );
          const order = safeArgs.sortBy;
          if (order === "credits_desc")
            list = [...list].sort((a, b) => b.credits - a.credits);
          else if (order === "score_desc" || order === "score_asc")
            list = list
              .filter((r) => scoreOf(r) !== null && isGpaSubject(r))
              .sort((a, b) =>
                order === "score_desc"
                  ? scoreOf(b) - scoreOf(a)
                  : scoreOf(a) - scoreOf(b)
              );
          const isLong = list.length > 12;
          return {
            tool: "find_courses",
            loaded: true,
            totalFound: list.length,
            ...(semesters.length
              ? {
                  semesters,
                  askedSemesters: semesterRows(
                    data,
                    semesters,
                    pendingSemesters(data)
                  ),
                }
              : {}),
            stats: courseStats(list),
            items: list.slice(0, isLong ? 150 : 12).map((r) => {
              if (isLong)
                return {
                  subject: r.subjectName,
                  code: r.courseId,
                  credits: r.credits,
                  semester: r.semester || null,
                  score: scoreOf(r),
                  letter: r.bestGraded?.letter || null,
                  isPending: Boolean(r.isPending),
                  excluded: Boolean(r.excludedFromGpa),
                };
              const d = r.details;
              return {
                subject: r.subjectName,
                code: r.courseId,
                credits: r.credits,
                semester: r.semester || null,
                score: r.finalScore ?? null,
                letter: r.letter || null,
                resolution: r.resolution,
                ...(r.laterResult ? { laterResult: r.laterResult } : {}),
                attemptCount: r.attemptCount,
                avgProcess: d.avgProcess,
                ...(r.isPending && numberOf(d.avgProcess) === null
                  ? { processEstimate: estimateProcessScore(d).value }
                  : {}),
                exam1: d.exam1,
                exam2: d.exam2,
                final1: d.final1,
                final2: d.final2,
                notes: d.notes,
                previousSummary:
                  r.previousAttempts.length > 0
                    ? r.previousAttempts.map((a) => ({
                        semester: a.semester,
                        score: a.finalScore ?? null,
                        letter: a.letter || null,
                      }))
                    : undefined,
                isPending: Boolean(r.isPending),
                excluded: Boolean(r.excludedFromGpa),
              };
            }),
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_failed_or_pending_courses": {
          const data = await loadAcademic();
          if (!data || !data.subjects?.length) {
            return {
              tool: "get_failed_or_pending_courses",
              loaded: false,
              pendingCount: 0,
              pending: [],
              failedCount: 0,
              failed: [],
              elapsedMs: Date.now() - started,
            };
          }
          const waiting = data.subjects.filter((r) => r.isPending);
          const exams = examDays(
            loadAllSchedules ? await loadAllSchedules() : null,
            waiting.map((r) => r.subjectName),
            typeof now === "function" ? now() : now
          );
          const pending = waiting.map((r, i) => ({
            subject: r.subjectName,
            code: r.courseId,
            credits: r.credits,
            semester: r.semester || null,
            excluded: Boolean(r.excludedFromGpa),
            exam: exams[i],
          }));
          const base = calculateGpa(data.subjects);
          const failed = base.subjects
            .filter((r) => r.point < 1)
            .map((r) => ({
              subject: r.subjectName,
              code: r.courseId,
              credits: r.credits,
              score: r.finalScore ?? null,
              letter: r.letter || (r.point === 0.5 ? "F+" : "F"),
              semester: r.semester || null,
            }));
          const records = resolveCourseRecords(data.subjects).courses;
          const failedOutsideGpa = records
            .filter(
              (r) =>
                r.excludedFromGpa &&
                !r.isPending &&
                r.bestGraded?.gradePoint < 1
            )
            .map((r) => ({
              subject: r.subjectName,
              credits: r.credits,
              score: r.bestGraded.finalScore ?? null,
              letter: r.bestGraded.letter ?? null,
              semester: r.semester || null,
            }));
          const retaken = records
            .filter((r) => r.attemptCount > 1)
            .map((r) => ({
              subject: r.subjectName,
              credits: r.credits,
              reason: r.resolution.startsWith("retak")
                ? "học lại vì trượt"
                : "học cải thiện",
              attempts: r.attemptCount,
              bestLetter: r.bestGraded?.letter ?? null,
            }));
          return {
            tool: "get_failed_or_pending_courses",
            loaded: true,
            alreadyRetaken: retaken,
            pendingCount: pending.length,
            pending,
            failedCount: failed.length,
            failed,
            failedOutsideGpa,
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "simulate_gpa": {
          const data = await loadAcademic();
          const stamp = () => ({
            updatedAt: data?.updated_at ?? null,
            elapsedMs: Date.now() - started,
          });
          const asked =
            context.singleCall === false
              ? null
              : examScoresIn(
                  context.message || "",
                  safeArgs.courseQuery ||
                    (safeArgs.courses?.length === 1
                      ? safeArgs.courses[0]?.courseQuery
                      : null)
                );
          if (
            asked ||
            safeArgs.scope === "exam" ||
            numberOf(safeArgs.processScore) !== null ||
            numberOf(safeArgs.examScore) !== null ||
            safeArgs.targetGrade
          )
            return {
              tool: "simulate_gpa",
              ...(await simulateExam({ ...safeArgs, ...asked }, data, runGpa)),
              ...stamp(),
            };
          if (!data?.subjects?.length) {
            return {
              tool: "simulate_gpa",
              error: "Chưa có bảng điểm để mô phỏng.",
              elapsedMs: Date.now() - started,
            };
          }
          const forRemaining = asksAboutRemaining(context.message || "");
          if (
            !forRemaining &&
            (numberOf(safeArgs.semesterGpa) !== null ||
              numberOf(safeArgs.extraCredits) !== null)
          )
            return {
              tool: "simulate_gpa",
              ...simulateCredits(safeArgs, data),
              ...stamp(),
            };
          const base = calculateCumulativeGpa(data.subjects);
          const resolved = resolveCourseRecords(data.subjects);
          const rawMulti =
            Array.isArray(safeArgs.courses) &&
            !(
              forRemaining &&
              safeArgs.courses.every(
                (c) =>
                  matchCourses(resolved.courses, c?.courseQuery).length !== 1
              )
            )
              ? safeArgs.courses.filter((c) => c && typeof c === "object")
              : [];

          if (rawMulti.length > 0) {
            const overrides = {};
            const matchedItems = [];
            const errors = [];
            for (const entry of rawMulti.slice(0, 15)) {
              const q = String(entry.courseQuery || entry.course || "").trim();
              const itemScore =
                resolveScoreFromArgs(entry) ?? resolveScoreFromArgs(safeArgs);
              const itemGrade =
                itemScore !== null ? gradeOfScore10(itemScore) : null;
              if (!q || !itemGrade) {
                errors.push(
                  `Thiếu tên môn hoặc điểm hợp lệ cho "${q || "?"}".`
                );
                continue;
              }
              const matches = matchCourses(resolved.courses, q);
              if (matches.length !== 1) {
                errors.push(
                  matches.length > 1
                    ? `Có nhiều môn khớp "${q}".`
                    : `Không tìm thấy môn "${q}" trong bảng điểm.`
                );
                continue;
              }
              const subject = matches[0];
              if (!isGpaSubject(subject)) {
                errors.push(`Môn ${subject.subjectName} không tính vào GPA.`);
                continue;
              }
              const key = subject.courseKey || courseKeyOf(subject);
              const oldPoint = subject.bestGraded?.gradePoint ?? null;
              const oldLetter =
                subject.bestGraded?.letter ||
                (subject.isPending ? "chờ điểm" : "?");
              overrides[key] = itemScore;
              matchedItems.push({
                subject: subject.subjectName,
                code: subject.courseId || key,
                credits: subject.credits,
                oldLetter,
                oldPoint,
                newScore: itemScore,
                newLetter: itemGrade.letter,
                newPoint: itemGrade.point,
                isImprovement: oldPoint !== null,
              });
            }
            if (!matchedItems.length) {
              return {
                tool: "simulate_gpa",
                error:
                  errors.join(" ") ||
                  "Không xác định được môn học để mô phỏng.",
                elapsedMs: Date.now() - started,
              };
            }
            const result = await runGpa("simulate", data.subjects, overrides);
            return {
              tool: "simulate_gpa",
              isHypothetical: true,
              scope: "multi_course",
              items: matchedItems,
              partialErrors: errors.length ? errors : undefined,
              currentGpa: fmt(base.gpa),
              projectedGpa: fmt(result.gpa),
              projectedRank: rankOf(result.gpa),
              gpaCreditsBefore: base.credits,
              gpaCreditsAfter: result.credits,
              creditsAdded: result.credits - base.credits,
              updatedAt: data.updated_at ?? null,
              stale: data.updated_at
                ? Date.now() - data.updated_at > 86400000
                : false,
              elapsedMs: Date.now() - started,
            };
          }

          const score =
            resolveScoreFromArgs(safeArgs) ??
            (forRemaining
              ? resolveScoreFromArgs(safeArgs.courses?.[0] || {})
              : null);
          const grade = score !== null ? gradeOfScore10(score) : null;
          if (!grade) {
            return {
              tool: "simulate_gpa",
              error:
                "Điểm mô phỏng không hợp lệ. Cần điểm hệ 10 từ 0 đến 10 hoặc điểm chữ (A, B+, B, C+, C, D+, D, F+, F).",
              elapsedMs: Date.now() - started,
            };
          }
          const isSemester =
            safeArgs.scope === "currentSemester" ||
            !safeArgs.courseQuery ||
            forRemaining;

          if (isSemester) {
            const selection = semesterCourses(data);
            if (!selection.semester || !selection.courses.length) {
              return {
                tool: "simulate_gpa",
                error:
                  "Chưa xác định được duy nhất học kỳ hiện tại để mô phỏng toàn kỳ.",
                choices: selection.choices,
                elapsedMs: Date.now() - started,
              };
            }
            const { result, term, simulated } = await simulateSemester(
              data,
              selection,
              score,
              runGpa
            );
            return {
              tool: "simulate_gpa",
              isHypothetical: true,
              scope: "currentSemester",
              semester: selection.semester,
              coursesCount: term.subjects.length,
              credits: term.credits,
              simulatedCourses: simulated.map((r) => r.subjectName),
              simulatedCredits: simulated.reduce(
                (sum, r) => sum + (Number(r.credits) || 0),
                0
              ),
              score,
              letter: grade.letter,
              currentGpa: fmt(base.gpa),
              termGpa: fmt(term.gpa),
              projectedGpa: fmt(result.gpa),
              projectedRank: rankOf(result.gpa),
              gpaCreditsBefore: base.credits,
              gpaCreditsAfter: result.credits,
              updatedAt: data.updated_at ?? null,
              stale: data.updated_at
                ? Date.now() - data.updated_at > 86400000
                : false,
              elapsedMs: Date.now() - started,
            };
          }

          const matches = matchCourses(resolved.courses, safeArgs.courseQuery);
          if (matches.length !== 1) {
            return {
              tool: "simulate_gpa",
              error:
                matches.length > 1
                  ? `Có nhiều môn khớp với "${safeArgs.courseQuery}". Hãy chỉ rõ mã môn.`
                  : `Không tìm thấy môn "${safeArgs.courseQuery}" trong bảng điểm.`,
              matches: matches.map((m) => ({
                subject: m.subjectName,
                code: m.courseId || courseKeyOf(m),
              })),
              elapsedMs: Date.now() - started,
            };
          }
          const subject = matches[0];
          if (!isGpaSubject(subject)) {
            return {
              tool: "simulate_gpa",
              error: `Môn ${subject.subjectName} không được tính vào GPA.`,
              elapsedMs: Date.now() - started,
            };
          }
          const key = subject.courseKey || courseKeyOf(subject);
          const result = await runGpa("simulate", data.subjects, {
            [key]: score,
          });
          const oldPoint = subject.bestGraded?.gradePoint ?? null;
          const oldLetter =
            subject.bestGraded?.letter ||
            (subject.isPending ? "chờ điểm" : null);
          return {
            tool: "simulate_gpa",
            isHypothetical: true,
            scope: "course",
            subject: subject.subjectName,
            code: subject.courseId || key,
            credits: subject.credits,
            oldLetter,
            oldPoint,
            score,
            letter: grade.letter,
            newPoint: grade.point,
            currentGpa: fmt(base.gpa),
            projectedGpa: fmt(result.gpa),
            projectedRank: rankOf(result.gpa),
            gpaCreditsBefore: base.credits,
            gpaCreditsAfter: result.credits,
            creditsAdded: result.credits - base.credits,
            updatedAt: data.updated_at ?? null,
            stale: data.updated_at
              ? Date.now() - data.updated_at > 86400000
              : false,
            elapsedMs: Date.now() - started,
          };
        }

        case "plan_gpa": {
          const data = await loadAcademic();
          if (!data?.subjects?.length) {
            return {
              tool: "plan_gpa",
              error: "Chưa có bảng điểm để lập kế hoạch GPA.",
              elapsedMs: Date.now() - started,
            };
          }
          const target = Number(safeArgs.target);
          if (!Number.isFinite(target) || target < 0 || target > 4) {
            return {
              tool: "plan_gpa",
              error:
                "Mục tiêu GPA phải nằm trong thang 0.0 đến 4.0 (ví dụ: 2.5 Khá, 3.2 Giỏi, 3.6 Xuất sắc).",
              elapsedMs: Date.now() - started,
            };
          }
          const mode = safeArgs.mode || "auto";
          const base = calculateCumulativeGpa(data.subjects);
          const pending = data.subjects.filter(
            (s) => s.isPending && isGpaSubject(s)
          );
          const currentSemesterPlan =
            pending.length > 0 && mode !== "improve_past"
              ? computePendingSemesterPlan(base, pending, target)
              : null;

          const improveResult =
            mode !== "current_semester"
              ? await runGpa("plan", data.subjects, target)
              : null;

          return {
            tool: "plan_gpa",
            isHypothetical: true,
            target: fmt(target),
            currentGpa: fmt(base.gpa),
            currentGpaCredits: base.credits,
            achieved: base.gpa >= target,
            targetRank: rankOf(target),
            currentSemesterPlan,
            graduationPlan: graduationPlan(data, base, target),
            ...(numberOf(data.curriculum?.totalRequiredCredits)
              ? {
                  retakeLimit: retakeLimitCheck(
                    resolveCourseRecords(data.subjects),
                    numberOf(data.curriculum.totalRequiredCredits)
                  ),
                }
              : {}),
            pastImprovementPlan: improveResult
              ? {
                  possible: Boolean(improveResult.possible),
                  projectedGpa: fmt(improveResult.projectedGpa),
                  neededImprovementsCount:
                    improveResult.suggestions?.length || 0,
                  suggestions: (improveResult.suggestions || [])
                    .slice(0, 15)
                    .map((s) => ({
                      subject: s.subjectName,
                      code: s.subjectCode,
                      credits: s.credit,
                      currentPoint4: s.point,
                      improveToPoint4: s.improveTo,
                    })),
                }
              : null,
            updatedAt: data.updated_at ?? null,
            stale: data.updated_at
              ? Date.now() - data.updated_at > 86400000
              : false,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_curriculum_progress": {
          const data = await loadAcademic();
          const curr = data?.curriculum;
          const profile = data?.profile || null;
          const base = data?.subjects
            ? calculateCumulativeGpa(data.subjects)
            : { credits: 0, gpa: 0 };
          const resolved = data?.subjects
            ? resolveCourseRecords(data.subjects)
            : { courses: [], stats: { retakeCredits: 0 } };
          const completedCredits =
            Number(data?.summary?.accumulatedCredits ?? base.credits) || 0;
          const pendingGpaCourses = resolved.courses.filter(
            (c) => c.isPending && !c.excludedFromGpa
          );
          const inProgressGpaCredits = pendingGpaCourses.reduce(
            (sum, c) => sum + (Number(c.credits) || 0),
            0
          );
          const newlyEarnableCredits = pendingGpaCourses
            .filter((c) => c.resolution !== "improving")
            .reduce((sum, c) => sum + (Number(c.credits) || 0), 0);

          if (!curr || !curr.courses?.length) {
            return {
              tool: "get_curriculum_progress",
              loaded: false,
              ...(profile ? { profile } : {}),
              completedCredits,
              inProgressGpaCredits,
              currentGpa: fmt(data?.summary?.cumGpa4 ?? base.gpa),
              message:
                "Chưa nạp chương trình khung đào tạo từ cổng trường. Hãy bấm Làm mới trong mục GPA để đồng bộ chương trình khung.",
              elapsedMs: Date.now() - started,
            };
          }

          const isLegacyCache =
            curr.totalProgramCredits == null &&
            !curr.courses.some((c) => c.category);
          const totalReqGpa = numberOf(curr.totalRequiredCredits) || 0;
          const nonGpaCredits =
            numberOf(curr.nonGpaCredits) ??
            curr.courses
              .filter((c) => !c.isGpa)
              .reduce((s, c) => s + (Number(c.credits) || 0), 0);
          const totalProgramCredits =
            numberOf(curr.totalProgramCredits) ?? totalReqGpa + nonGpaCredits;

          const takenCodes = new Set();
          const takenNames = new Set();
          const failedNames = new Set(
            resolved.courses
              .filter((c) => c.resolution === "failed")
              .map((c) => fold(c.subjectName))
          );
          for (const c of resolved.courses) {
            if (c.resolution === "failed") continue;
            if (c.subjectId)
              takenCodes.add(String(c.subjectId).trim().toLowerCase());
            if (c.courseId) {
              const cid = String(c.courseId).trim().toLowerCase();
              takenCodes.add(cid);
              if (cid.length >= 6) takenCodes.add(cid.slice(-6));
            }
            if (c.subjectName) takenNames.add(fold(c.subjectName));
          }
          const remainingCourses = curr.courses
            .filter(
              (c) =>
                !takenCodes.has(
                  String(c.courseId || "")
                    .trim()
                    .toLowerCase()
                ) && !takenNames.has(fold(c.courseName || ""))
            )
            .map((c) => ({
              code: c.courseId,
              name: c.courseName,
              credits: c.credits,
              isGpa: Boolean(c.isGpa),
              mandatory: Boolean(c.mandatory),
              status: failedNames.has(fold(c.courseName || ""))
                ? "đã học nhưng chưa đạt"
                : "chưa học",
            }));

          const remainingMandatory = curr.courses.filter(
            (c) =>
              c.mandatory && remainingCourses.some((r) => r.code === c.courseId)
          ).length;
          const remainingGpaCredits = Math.max(
            0,
            totalReqGpa - completedCredits
          );
          const remainingAfterCurrentSemester = Math.max(
            0,
            totalReqGpa - completedCredits - newlyEarnableCredits
          );
          const percent =
            totalReqGpa > 0
              ? ((completedCredits / totalReqGpa) * 100).toFixed(1)
              : null;

          return {
            tool: "get_curriculum_progress",
            loaded: true,
            cohort: curr.cohort || profile?.cohort || null,
            major: curr.major || profile?.major || null,
            specialization:
              curr.specialization || profile?.specialization || null,
            ...(profile?.faculty ? { faculty: profile.faculty } : {}),
            ...(profile?.degreeLevel
              ? { degreeLevel: profile.degreeLevel }
              : {}),
            ...(profile?.trainingType
              ? { trainingType: profile.trainingType }
              : {}),
            ...(profile?.academicStatus
              ? { academicStatus: profile.academicStatus }
              : {}),
            ...(curr.availableSpecializations?.length
              ? { availableSpecializations: curr.availableSpecializations }
              : {}),
            completedCredits,
            inProgressGpaCredits,
            pendingCourses: pendingGpaCourses.map((c) => c.subjectName),
            totalRequiredCredits: totalReqGpa,
            nonGpaCredits,
            totalProgramCredits,
            remainingCredits: remainingGpaCredits,
            remainingAfterCurrentSemester,
            percentageCompleted: percent ? `${percent}%` : null,
            studyYear: studyYearOf(completedCredits),
            retakeLimit:
              totalReqGpa > 0 ? retakeLimitCheck(resolved, totalReqGpa) : null,
            totalCurriculumCourses: curr.totalCourses,
            remainingCoursesCount: remainingCourses.length,
            remainingMandatoryCount: remainingMandatory,
            remainingCourses: remainingCourses.slice(0, 40),
            ...(isLegacyCache
              ? {
                  cacheNeedsRefresh: true,
                  cacheNote:
                    "Dữ liệu chương trình khung hiện đang là bản cache cũ (gộp nhiều hướng chuyên ngành nên số tín chỉ có thể cao hơn thực tế). Hãy bấm Làm mới trong mục GPA để đồng bộ tổng tín chỉ chính xác từ cổng UNETI.",
                }
              : {}),
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_learning_trend": {
          const data = await loadAcademic();
          const inProgress = new Set(
            (data?.subjects || [])
              .filter((r) => r.isPending)
              .map((r) => r.semester)
          );
          const terms = Object.entries(data?.semesterSummaries || {});
          if (!terms.length) {
            return {
              tool: "get_learning_trend",
              hasData: false,
              message: "Chưa có dữ liệu điểm trung bình theo từng học kỳ.",
              elapsedMs: Date.now() - started,
            };
          }
          const progression = terms
            .map(([name, s]) => ({
              semester: name,
              order: parseSemesterOrder(name),
              gpa:
                s.semGpa4 !== null &&
                s.semGpa4 !== undefined &&
                s.semGpa4 !== "" &&
                Number.isFinite(Number(s.semGpa4))
                  ? fmt(s.semGpa4)
                  : null,
              rank: rankOf(numberOf(s.semGpa4)) || null,
              cumulativeGpa: fmt(numberOf(s.cumGpa4)),
              ...(inProgress.has(name) ? { inProgress: true } : {}),
              trainingPoint: numberOf(s.trainingPoint) ?? null,
              trainingRank: s.trainingRank || null,
            }))
            .sort((a, b) => b.order - a.order)
            .map(({ order, ...rest }) => rest);
          const numericGpas = progression
            .filter((p) => p.gpa !== null && !p.inProgress)
            .map((p) => Number(p.gpa))
            .filter((v) => Number.isFinite(v));
          let trend = null;
          if (numericGpas.length >= 2) {
            trend = "stable";
            const diff = numericGpas[0] - numericGpas[1];
            if (diff > 0.1) trend = "improving";
            else if (diff < -0.1) trend = "declining";
          }
          return {
            tool: "get_learning_trend",
            hasData: true,
            trend,
            ...(inProgress.size
              ? {
                  note: "Kỳ có inProgress chưa đủ điểm; cổng trường tạm tính môn chờ điểm là 0 nên không dùng để so sánh.",
                }
              : {}),
            best: numericBest(progression, 1),
            worst: numericBest(progression, -1),
            ...askedSemesters(data, context.message),
            semesters: progression.slice(0, 12),
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_attendance": {
          const data = await loadAcademic();
          const all = data?.attendance;
          if (!all?.length)
            return {
              tool: "get_attendance",
              loaded: false,
              message:
                "Chưa có dữ liệu điểm danh. Hãy bấm Làm mới trong mục GPA để tải từ cổng trường.",
              elapsedMs: Date.now() - started,
            };
          const course = String(safeArgs.courseQuery || "").trim();
          const asked = resolveSemesters(context.message || "", data);
          const semesters = asked.length
            ? asked
            : resolveSemesters(safeArgs.semester || "", data);
          const wanted =
            semesters.length || course || safeArgs.semester === "all"
              ? semesters
              : [data.currentSemester ?? all.at(-1).semester];
          const isExact = all.some((r) => fold(r.subjectName) === fold(course));
          const rows = all
            .filter((r) => !wanted.length || wanted.includes(r.semester))
            .filter(
              (r) =>
                !course ||
                (isExact
                  ? fold(r.subjectName) === fold(course)
                  : matchesName(course, r.subjectName))
            )
            .map((r) => ({ ...r, ...attendanceCheck(r) }));
          return {
            tool: "get_attendance",
            loaded: true,
            semesters: wanted,
            query: course || null,
            currentSemester: data.currentSemester ?? null,
            totalFound: rows.length,
            asksLecturer: LECTURER_WORDS.test(fold(context.message || "")),
            absentPeriods: rows.reduce((sum, r) => sum + r.absentPeriods, 0),
            unexcused: rows.reduce((sum, r) => sum + r.unexcused, 0),
            excused: rows.reduce((sum, r) => sum + r.excused, 0),
            items: rows,
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "search_regulations": {
          const q = String(safeArgs.query || "").trim();
          let results = embedFn
            ? await searchKnowledgeHybrid(q, {
                limit: 3,
                embedFn,
                embedKey,
                signal: context.signal,
              })
            : searchKnowledge(q, 3);
          // The planner may rephrase the question away from its subject.
          const [direct] = searchKnowledge(context.message || "", 1);
          if (
            direct?.score >= REGULATION_MATCH_SCORE &&
            results[0]?.id !== direct.id
          )
            results = [
              direct,
              ...results.filter((r) => r.id !== direct.id),
            ].slice(0, 3);
          return {
            tool: "search_regulations",
            query: q,
            totalFound: results.length,
            checks: regulationChecks(
              context.message || q,
              results.map((r) => r.id)
            ),
            sources: results.map((r) => ({
              id: r.id,
              title: r.title,
              ...(r.page ? { page: r.page } : {}),
              url: r.url,
              source: r.source,
              scope: r.scope,
              text: r.text,
            })),
            elapsedMs: Date.now() - started,
          };
        }

        default:
          throw new Error(`Tool ${name} not recognized`);
      }
    },
  };
}

const semesterFact = (s) =>
  `Kỳ ${s.semester}: GPA kỳ ${s.gpa ?? "chưa có"}${s.inProgress ? " (chưa đủ điểm)" : s.rank ? ` (${s.rank})` : ""}, GPA tích lũy đến hết kỳ ${s.cumulativeGpa ?? "chưa có"}, điểm rèn luyện ${s.trainingPoint ?? "chưa có"}${s.trainingRank ? ` (${s.trainingRank})` : ""}.`;

const courseList = (rows) =>
  rows
    .map((r) => `${r.subject} (${r.score}, ${r.letter}, ${r.credits} TC)`)
    .join("; ");

export function formatToolResultToFacts(toolResult) {
  if (!toolResult) return [];
  const facts = (toolResult.askedSemesters || []).map(semesterFact);
  switch (toolResult.tool) {
    case "get_schedule":
    case "search_exams":
      facts.push(...scheduleFacts(toolResult));
      break;
    case "get_academic_summary": {
      if (!toolResult.loaded) {
        facts.push(toolResult.message || "Chưa có bảng điểm được lưu.");
      } else {
        facts.push(
          `GPA tính trong app: ${toolResult.computedGpa} (${toolResult.rank}), tín chỉ tính GPA: ${toolResult.gpaCredits}.`
        );
        if (toolResult.officialGpa) {
          facts.push(
            `GPA chính thức: ${toolResult.officialGpa}, tín chỉ tích lũy: ${toolResult.accumulatedCredits}.`
          );
        }
        if (toolResult.officialGpa10 != null)
          facts.push(`GPA tích lũy hệ 10: ${toolResult.officialGpa10}.`);
        if (toolResult.studyYear)
          facts.push(
            `Theo số tín chỉ tích lũy: sinh viên năm thứ ${toolResult.studyYear}.`
          );
        if (toolResult.debtCredits)
          facts.push(`Tín chỉ nợ: ${toolResult.debtCredits}.`);
        if (toolResult.retakeCredits)
          facts.push(
            `Tín chỉ học phần phải học lại (Điều 25): ${toolResult.retakeCredits} tín chỉ.`
          );
        const limit = toolResult.retakeLimit;
        if (limit)
          facts.push(
            `Mốc hạ bậc bằng Giỏi/Xuất sắc: ${limit.limitCredits} tín chỉ học lại; hiện có ${limit.retakenCredits} (${limit.overLimit ? "đã vượt" : "chưa vượt"})${limit.creditsIfThoseAreRetaken ? `, nếu phải học lại ${limit.failedNotYetRetaken.join(", ")} sẽ thành ${limit.creditsIfThoseAreRetaken} (${limit.overLimitIfThoseAreRetaken ? "vượt mốc" : "chưa vượt"})` : ""}.`
          );
        const warning = toolResult.warningCheck;
        if (warning)
          facts.push(
            `Xét cảnh báo học tập theo kỳ ${warning.semester}: thỏa ${warning.conditionsMet}/3 điều kiện, ${warning.atRisk ? "có nguy cơ bị cảnh báo" : "chưa thuộc diện cảnh báo"}.`
          );
        const scholarship = toolResult.scholarshipCheck;
        if (scholarship && scholarship.meetsBasicConditions !== null)
          facts.push(
            `Học bổng kỳ ${scholarship.semester}: GPA ${scholarship.semesterGpa}, rèn luyện ${scholarship.trainingPoint}, ${scholarship.credits} tín chỉ, ${scholarship.meetsBasicConditions ? `đạt điều kiện cơ bản loại ${scholarship.level}` : "chưa đạt điều kiện cơ bản"}. App chưa kiểm tra được: ${scholarship.notChecked.join(", ")}.`
          );
        const training = toolResult.latestTrainingPoint;
        if (training)
          facts.push(
            `Điểm rèn luyện gần nhất: ${training.score} (${training.rank ?? "chưa xếp loại"}), kỳ ${training.semester}.`
          );
        if (toolResult.curriculumTotalCredits)
          facts.push(
            `Chương trình: ${toolResult.curriculumGpaCredits} tín chỉ tính GPA và ${toolResult.curriculumNonGpaCredits} tín chỉ GDTC/GDQP, tổng ${toolResult.curriculumTotalCredits}.`
          );
        if (toolResult.improvedCount)
          facts.push(
            `Số học phần đã học cải thiện: ${toolResult.improvedCount}.`
          );
        facts.push(
          `Số môn chờ điểm: ${toolResult.pendingCount}; số môn chưa đạt (F/F+): ${toolResult.failedCount}.`
        );
      }
      break;
    }
    case "find_courses": {
      if (!toolResult.items?.length) {
        facts.push(
          toolResult.error || "Không tìm thấy môn học phù hợp trong bảng điểm."
        );
      } else {
        if (toolResult.items.length > 1) {
          const { stats } = toolResult;
          const letters = Object.entries(stats.gpaCoursesByLetter)
            .map(([letter, count]) => `${letter}: ${count}`)
            .join(", ");
          const [top] = stats.highest || [];
          const [bottom] = stats.lowest || [];
          facts.push(
            `${toolResult.semesters ? `Kỳ ${toolResult.semesters.join(", ")}: ` : ""}${toolResult.totalFound} môn, ${stats.totalCredits} tín chỉ${letters ? `; điểm chữ các môn tính GPA: ${letters}` : ""}${stats.gpa4 && !toolResult.semesters ? `; GPA riêng nhóm này ${stats.gpa4}` : ""}.`
          );
          if (top && top.score !== bottom.score)
            facts.push(
              `Điểm cao nhất: ${courseList(stats.highest)}. Điểm thấp nhất: ${courseList(stats.lowest)}.`
            );
        }
        if (toolResult.items.length > 12) {
          const groups = Map.groupBy(toolResult.items, (r) =>
            r.excluded
              ? "Không tính GPA"
              : r.isPending
                ? "Chờ điểm"
                : r.letter || "?"
          );
          for (const [label, rows] of [...groups].sort(([a], [b]) =>
            a.localeCompare(b)
          ))
            facts.push(
              `${label} (${rows.length}): ${rows.map((r) => `${r.subject}${r.score != null ? ` ${r.score}` : ""}`).join("; ")}.`
            );
          break;
        }
        for (const r of toolResult.items) {
          const status = r.isPending
            ? "Đang chờ điểm"
            : `Điểm ${r.score ?? "?"} (${r.letter || "?"}${r.letter ? (/^F/.test(r.letter) ? ", chưa đạt" : ", đã đạt") : ""})`;
          const extraParts = [];
          if (r.avgProcess != null)
            extraParts.push(`điểm quá trình ${r.avgProcess}`);
          if (r.laterResult)
            extraParts.push(
              `sau đó học lại hoặc cải thiện được ${r.laterResult.finalScore ?? "?"} (${r.laterResult.letter ?? "?"})`
            );
          if (r.exam1 != null) extraParts.push(`thi L1 ${r.exam1}`);
          if (r.exam2 != null) extraParts.push(`thi L2 ${r.exam2}`);
          if (r.resolution === "improved" && !r.laterResult)
            extraParts.push("đã cải thiện");
          if (r.resolution === "retaken_passed" && !r.laterResult)
            extraParts.push("đã học lại đạt");
          if (r.previousSummary?.length) {
            const prev = r.previousSummary
              .map(
                (p) => `${(p.letter || p.score) ?? "?"} (${p.semester || ""})`
              )
              .join(", ");
            extraParts.push(`lần học trước: ${prev}`);
          }
          const detailSuffix = extraParts.length
            ? ` [${extraParts.join("; ")}]`
            : "";
          facts.push(
            `${r.subject} (${r.code}): ${status}, ${r.credits} tín chỉ${r.excluded ? " (không tính GPA)" : ""}${detailSuffix}.`
          );
        }
      }
      break;
    }
    case "get_failed_or_pending_courses": {
      if (toolResult.failed?.length) {
        facts.push(
          `Môn đang nợ, đã có điểm F hoặc F+ (${toolResult.failedCount}): ${toolResult.failed.map((f) => `${f.subject} (${f.score ?? f.letter}, ${f.credits} TC)`).join(", ")}.`
        );
      }
      if (toolResult.failedOutsideGpa?.length)
        facts.push(
          `Môn không tính GPA nhưng đang ghi chưa đạt: ${toolResult.failedOutsideGpa.map((f) => `${f.subject} (${f.letter ?? "?"}, ${f.credits} TC)`).join(", ")}.`
        );
      if (toolResult.pending?.length) {
        for (const [label, rows] of [
          [
            "Môn còn phải thi",
            toolResult.pending.filter((p) => p.exam && !p.exam.done),
          ],
          [
            "Môn đã thi, đang chờ điểm",
            toolResult.pending.filter((p) => p.exam?.done),
          ],
          [
            "Môn chưa có điểm và chưa thấy lịch thi",
            toolResult.pending.filter((p) => !p.exam),
          ],
        ])
          if (rows.length)
            facts.push(
              `${label} (${rows.length}): ${rows.map((p) => `${p.subject} (${p.credits} TC${p.exam ? `, ngày thi ${p.exam.day}` : ""})`).join("; ")}.`
            );
      }
      if (!toolResult.failed?.length && !toolResult.pending?.length) {
        facts.push("Không có môn nợ hoặc môn đang chờ điểm.");
      }
      if (toolResult.alreadyRetaken?.length) {
        facts.push(
          `Môn đã học hơn một lần (${toolResult.alreadyRetaken.length}): ${toolResult.alreadyRetaken.map((r) => `${r.subject} (${r.reason}, ${r.attempts} lần, cao nhất ${r.bestLetter ?? "chưa có điểm"})`).join(", ")}.`
        );
      }
      break;
    }
    case "simulate_gpa": {
      if (toolResult.error) {
        facts.push(toolResult.error);
      } else if (toolResult.scope === "exam") {
        const needed = Object.entries(toolResult.examScoreNeeded)
          .map(([letter, score]) => `${letter}: ${score}`)
          .join("; ");
        const wanted = toolResult.examScoreNeeded[toolResult.targetGrade];
        if (toolResult.finalScore != null) {
          facts.push(
            `${toolResult.subject ? `${toolResult.subject}: ` : ""}Quá trình ${toolResult.processScore}, thi ${toolResult.examScore} thì điểm học phần ${toolResult.finalScore} (${toolResult.letter}), ${toolResult.passed ? "đạt" : "không đạt"}${toolResult.projectedGpa ? `; GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa}` : ""}.`
          );
          break;
        }
        if (wanted !== undefined)
          facts.push(
            typeof wanted === "number"
              ? `Muốn được ${toolResult.targetGrade} với điểm quá trình ${toolResult.processScore} thì phải thi ít nhất ${wanted} điểm.`
              : `Với điểm quá trình ${toolResult.processScore} thì không thể đạt ${toolResult.targetGrade}.`
          );
        facts.push(
          `${toolResult.subject ? `${toolResult.subject}, điểm` : "Điểm"} quá trình ${toolResult.processScore}: điểm thi tối thiểu cho từng mức là ${needed}.`
        );
      } else if (toolResult.assumedCredits) {
        facts.push(
          `Giả định ${toolResult.assumedCredits} tín chỉ ${toolResult.scope === "semesterGpa" ? "của kỳ này" : "học thêm"} đạt GPA ${toolResult.assumedGpa}: GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}).`
        );
      } else if (toolResult.scope === "multi_course") {
        const desc = toolResult.items
          .map(
            (i) =>
              `${i.subject} (${i.credits} TC: ${i.oldLetter}${i.oldPoint != null ? `=${i.oldPoint}` : ""} -> ${i.newLetter}=${i.newPoint})`
          )
          .join("; ");
        const creditNote =
          toolResult.creditsAdded === 0
            ? `tổng tín chỉ tính GPA giữ nguyên ${toolResult.gpaCreditsAfter} TC (học cải thiện thay thế điểm cũ, không cộng thêm tín chỉ)`
            : `tổng tín chỉ tính GPA từ ${toolResult.gpaCreditsBefore} thành ${toolResult.gpaCreditsAfter} TC`;
        facts.push(
          `Mô phỏng gộp ${toolResult.items.length} môn [${desc}]: GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}); ${creditNote}.`
        );
        if (toolResult.partialErrors?.length) {
          facts.push(`Lưu ý: ${toolResult.partialErrors.join(" ")}`);
        }
      } else if (toolResult.scope === "currentSemester") {
        facts.push(
          `Mô phỏng kỳ ${toolResult.semester} với ${toolResult.simulatedCourses.length} môn chưa có điểm (${toolResult.simulatedCourses.join(", ")}; ${toolResult.simulatedCredits} TC) đều đạt ${toolResult.score}/10 (${toolResult.letter}): GPA kỳ ${toolResult.termGpa}; GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}), tổng ${toolResult.gpaCreditsAfter} TC tính GPA.`
        );
      } else {
        const oldDesc =
          toolResult.oldLetter && toolResult.oldPoint != null
            ? ` (từ ${toolResult.oldLetter}=${toolResult.oldPoint} lên ${toolResult.letter}=${toolResult.newPoint}, ${toolResult.credits} TC; tổng tín chỉ tính GPA ${toolResult.gpaCreditsAfter} TC)`
            : ` (${toolResult.credits} TC, tổng ${toolResult.gpaCreditsAfter} TC tính GPA)`;
        facts.push(
          `Mô phỏng ${toolResult.subject} (${toolResult.code}) đạt ${toolResult.score}/10 (${toolResult.letter})${oldDesc}: GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}).`
        );
        if (Number(toolResult.currentGpa) === Number(toolResult.projectedGpa))
          facts.push(
            `GPA gần như không đổi vì môn này chỉ chiếm ${toolResult.credits}/${toolResult.gpaCreditsAfter} tín chỉ tính GPA.${toolResult.oldPoint != null && toolResult.oldPoint < 1 && toolResult.newPoint >= 1 ? ` Môn chuyển từ chưa đạt sang đạt, bớt ${toolResult.credits} tín chỉ nợ.` : ""}`
          );
      }
      break;
    }
    case "plan_gpa": {
      if (toolResult.error) {
        facts.push(toolResult.error);
      } else {
        facts.push(
          `Mục tiêu GPA: ${toolResult.target}; GPA hiện tại: ${toolResult.currentGpa} (${toolResult.currentGpaCredits} TC tính GPA).`
        );
        const plan = toolResult.graduationPlan;
        if (plan && !toolResult.achieved)
          facts.push(
            plan.possibleWithoutImprovingPast
              ? `Kết luận: vẫn có thể ra trường với GPA ${toolResult.target} (${toolResult.targetRank}) nếu trung bình ${plan.remainingCredits} tín chỉ còn lại đạt từ ${plan.averageNeededOverRemaining}/4.0.`
              : `Kết luận: không thể ra trường với GPA ${toolResult.target} (${toolResult.targetRank}) chỉ bằng ${plan.remainingCredits} tín chỉ còn lại (tối đa ${plan.maxFinalGpa}); phải học cải thiện thêm môn cũ.`
          );
        if (toolResult.achieved) {
          facts.push("GPA hiện tại đã đạt mục tiêu.");
        } else {
          const sem = toolResult.currentSemesterPlan;
          if (sem) {
            facts.push(
              `Kỳ hiện tại còn ${sem.pendingCoursesCount} môn chờ điểm (${sem.pendingCredits} TC): ${sem.possibleInCurrentSemester ? `các môn này cần trung bình tối thiểu ${sem.neededSemesterGpa}/4.0` : "không thể đạt mục tiêu ngay trong kỳ này"} (toàn A thì GPA tích lũy đạt ${sem.maxPossibleCumulativeGpa}).`
            );
            if (sem.possibleInCurrentSemester) {
              facts.push(
                `Nếu các môn còn lại đạt B+ (3.5): cần tối thiểu ${sem.minACoursesIfOthersBPlus}/${sem.pendingCoursesCount} môn A; nếu các môn còn lại đạt B (3.0): cần tối thiểu ${sem.minACoursesIfOthersB}/${sem.pendingCoursesCount} môn A.`
              );
            }
          }
          const grad = toolResult.graduationPlan;
          if (grad)
            facts.push(
              `Tính tới khi tốt nghiệp: còn ${grad.remainingCredits} tín chỉ chưa đạt, cần trung bình ${grad.averageNeededOverRemaining}/4.0 trên số tín chỉ này${grad.possibleWithoutImprovingPast ? "" : " nên không đủ nếu không cải thiện môn cũ"}; GPA tối đa khi ra trường ${grad.maxFinalGpa}.`
            );
          const past = toolResult.pastImprovementPlan;
          if (past && past.suggestions?.length) {
            facts.push(
              `Cách khác, không bắt buộc: học lại hoặc cải thiện môn cũ, cải thiện ${past.neededImprovementsCount} môn để đạt dự kiến ${past.projectedGpa} (${past.suggestions.map((s) => `${s.subject} (${s.currentPoint4}->${s.improveToPoint4})`).join(", ")}).`
            );
          }
        }
      }
      break;
    }
    case "get_curriculum_progress": {
      if (!toolResult.loaded) {
        facts.push(toolResult.message || "Chưa có dữ liệu chương trình khung.");
      } else {
        const specPart = toolResult.specialization
          ? ` (chuyên ngành ${toolResult.specialization})`
          : "";
        const nonGpaPart =
          toolResult.nonGpaCredits > 0
            ? ` + ${toolResult.nonGpaCredits} TC không tính TBC (GDTC/GDQP) = ${toolResult.totalProgramCredits} TC toàn chương trình`
            : "";
        facts.push(
          `Chương trình ${toolResult.cohort || ""} ${toolResult.major || ""}${specPart}: Tổng ${toolResult.totalRequiredCredits} TC tính GPA${nonGpaPart}. Đã tích lũy ${toolResult.completedCredits}/${toolResult.totalRequiredCredits} TC (${toolResult.percentageCompleted || "0%"}), đang học ${toolResult.inProgressGpaCredits || 0} TC, còn thiếu ${toolResult.remainingCredits} TC.`
        );
        const left = toolResult.remainingCourses || [];
        if (left.length)
          facts.push(
            `Môn trong chương trình chưa đạt và chưa đang chờ điểm (${toolResult.remainingCoursesCount}): ${left
              .slice(0, 15)
              .map(
                (c) =>
                  `${c.name} (${c.credits} TC, ${c.mandatory ? "bắt buộc" : "tự chọn"}, ${c.status})`
              )
              .join("; ")}.`
          );
        if (toolResult.pendingCourses?.length)
          facts.push(
            `Môn đang chờ điểm: ${toolResult.pendingCourses.join(", ")}.`
          );
        if (toolResult.studyYear)
          facts.push(
            `Theo số tín chỉ tích lũy: sinh viên năm thứ ${toolResult.studyYear}.`
          );
        if (toolResult.cacheNote) facts.push(toolResult.cacheNote);
      }
      break;
    }
    case "get_learning_trend": {
      if (!toolResult.hasData) {
        facts.push(
          toolResult.message || "Chưa đủ dữ liệu các kỳ để phân tích xu hướng."
        );
      } else {
        const trendText = !toolResult.trend
          ? "chưa đủ hai kỳ hoàn chỉnh để so sánh"
          : toolResult.trend === "improving"
            ? "tiến bộ"
            : toolResult.trend === "declining"
              ? "suy giảm"
              : "ổn định";
        facts.push(`Xu hướng học tập: ${trendText}.`);
        if (toolResult.semesters?.length) {
          facts.push(
            `GPA các kỳ: ${toolResult.semesters.map((s) => `${s.semester}: ${s.gpa || "N/A"}${s.inProgress ? " (chưa đủ điểm)" : ""}`).join("; ")}.`,
            `Điểm rèn luyện các kỳ: ${toolResult.semesters.map((s) => `${s.semester}: ${s.trainingPoint ?? "chưa có"}`).join("; ")}.`
          );
          for (const [label, row] of [
            ["cao", toolResult.best],
            ["thấp", toolResult.worst],
          ])
            if (row)
              facts.push(
                `Kỳ có GPA ${label} nhất: ${row.semester} (${row.gpa}).`
              );
        }
      }
      break;
    }
    case "get_attendance": {
      if (!toolResult.loaded) {
        facts.push(toolResult.message);
        break;
      }
      const where = toolResult.semesters.length
        ? `kỳ ${toolResult.semesters.join(", ")}`
        : "tất cả các kỳ";
      const missed = toolResult.items.filter((r) => r.absentPeriods > 0);
      const present = toolResult.items.filter((r) => !r.absentPeriods);
      if (toolResult.asksLecturer) {
        facts.push(
          ...toolResult.items
            .filter((r) => r.lecturer)
            .map(
              (r) =>
                `${r.subjectName} (kỳ ${r.semester}): giảng viên ${r.lecturer}.`
            )
        );
        break;
      }
      if (!toolResult.items.length) {
        facts.push(
          `Không có dữ liệu điểm danh${toolResult.query ? ` của môn "${toolResult.query}"` : ""} trong ${where}.`
        );
        break;
      }
      facts.push(
        `Điểm danh ${where}: ${toolResult.items.length} môn, ${missed.length} môn có vắng; tổng ${toolResult.excused + toolResult.unexcused} buổi vắng (${toolResult.excused} có phép, ${toolResult.unexcused} không phép), ${toolResult.absentPeriods} tiết.`
      );
      for (const r of [...missed].sort(
        (a, b) => (b.percent ?? 0) - (a.percent ?? 0)
      ))
        facts.push(
          `${r.subjectName} (kỳ ${r.semester}): vắng ${r.excused + r.unexcused} buổi (${r.excused} có phép, ${r.unexcused} không phép), ${r.absentPeriods}/${r.totalPeriods} tiết${r.percent == null ? "" : ` = ${r.percent}%; điểm chuyên cần theo quy định ${r.score}; ${r.banned ? "đã quá 50% nên bị cấm thi" : r.semester !== toolResult.currentSemester ? "không bị cấm thi" : r.periodsLeftBeforeBan ? `chưa bị cấm thi, còn được vắng tối đa ${r.periodsLeftBeforeBan} tiết` : "chưa bị cấm thi nhưng vắng thêm 1 tiết là bị cấm"}`}.`
        );
      if (present.length)
        facts.push(
          `Không vắng tiết nào: ${present.map((r) => r.subjectName).join(", ")}.`
        );
      break;
    }
    case "search_regulations": {
      facts.push(...(toolResult.checks || []));
      if (toolResult.sources?.length) {
        for (const s of toolResult.sources) {
          facts.push(
            `${s.title}${s.page ? ` (Trang ${s.page})` : ""}: ${s.text}`
          );
        }
      } else {
        facts.push(
          "Không tìm thấy quy định liên quan trong các văn bản của Trường có sẵn trong app."
        );
      }
      break;
    }
    default:
      break;
  }
  return facts;
}
