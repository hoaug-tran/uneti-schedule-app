import {
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
  isGpaSubject,
  parseSemesterOrder,
  resolveCourseRecords,
} from "../app/utils/gpa.js";
import {
  vietnamNow,
  formatYMDLocal,
  weekKey,
  periodTime,
} from "../app/utils/date.js";
import { courseKeyOf, rankOf, numberOf } from "../app/utils/format.js";
import {
  REGULATION_MATCH_SCORE,
  regulationChecks,
  fold,
  searchKnowledge,
  searchKnowledgeHybrid,
} from "./aiKnowledge.js";
import {
  AI_ALLOWED_TOOLS,
  GRADE_BANDS,
  SCHEDULE_TYPES,
} from "../app/constants.js";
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
          description: "Start date YYYY-MM-DD (optional if relativeDay is set).",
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
          description: "Optional course name or room filter.",
        },
      },
    },
  },
  {
    name: "search_exams",
    description:
      "Search exam dates, times, and rooms across all cached weeks for a specific course or all upcoming exams.",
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
      "Find courses in the student's transcript by name, course code, semester, or status (all, passed, failed, pending, excluded).",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Course name or code." },
        semester: { type: "string", description: "Semester filter." },
        status: {
          type: "string",
          enum: ["all", "passed", "failed", "pending", "excluded"],
          description: "Course status filter.",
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
      "Hypothetically simulate cumulative GPA if one course, MULTIPLE courses together (courses array), or all GPA courses in the current semester receive a 10-point score (0-10) or letter grade (A, B+, B, C+, C, D+, D, F+, F). Official grades never change.",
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
          description: "Optional hypothetical letter grade instead of numeric score.",
        },
        scope: {
          type: "string",
          enum: ["course", "multi_course", "currentSemester"],
          description:
            "Whether to simulate a single course, multiple courses combined, or the entire current semester.",
        },
      },
    },
  },
  {
    name: "plan_gpa",
    description:
      "Compute an exact mathematical plan to reach a target 4.0 cumulative GPA (e.g., 2.5 Khá, 3.2 Giỏi, 3.6 Xuất sắc), including required semester GPA and A-grade counts for current pending courses AND past courses to improve.",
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
          description: "Plan using current pending courses, past retakes/improvements, or both (auto).",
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
    name: "search_regulations",
    description:
      "Retrieve official UNETI training regulations (Decision 832/QD-DHKTKTCN and Academic Affairs documents) for rules on retakes, grade improvement, graduation downgrade, academic warning, expulsion, leave of absence, exams, scholarships, credits, and course withdrawal.",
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

const VALID_RELATIVE_DAYS = new Set([
  "today",
  "tomorrow",
  "day_after_tomorrow",
  "yesterday",
  "this_week",
  "next_week",
  "last_week",
]);

function resolveRelativeRange(relativeDay, nowDate) {
  if (!VALID_RELATIVE_DAYS.has(relativeDay)) return null;
  const day = new Date(nowDate);
  day.setHours(0, 0, 0, 0);
  if (relativeDay === "today") {
    const ymd = formatYMDLocal(day);
    return { from: ymd, to: ymd };
  }
  if (relativeDay === "tomorrow") {
    day.setDate(day.getDate() + 1);
    const ymd = formatYMDLocal(day);
    return { from: ymd, to: ymd };
  }
  if (relativeDay === "day_after_tomorrow") {
    day.setDate(day.getDate() + 2);
    const ymd = formatYMDLocal(day);
    return { from: ymd, to: ymd };
  }
  if (relativeDay === "yesterday") {
    day.setDate(day.getDate() - 1);
    const ymd = formatYMDLocal(day);
    return { from: ymd, to: ymd };
  }
  const monday = new Date(`${weekKey(day)}T00:00:00`);
  if (relativeDay === "next_week") monday.setDate(monday.getDate() + 7);
  if (relativeDay === "last_week") monday.setDate(monday.getDate() - 7);
  const sunday = new Date(monday);
  sunday.setDate(sunday.getDate() + 6);
  return { from: formatYMDLocal(monday), to: formatYMDLocal(sunday) };
}

function weekKeysForRange(from, to) {
  const keys = [];
  const cursor = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  const seen = new Set();
  for (let guard = 0; cursor <= end && guard < 16; guard++) {
    const wk = weekKey(cursor);
    if (!seen.has(wk)) {
      seen.add(wk);
      keys.push(wk);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return keys;
}

function isValidYmd(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isFinite(parsed.getTime()) && formatYMDLocal(parsed) === value;
}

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

function matchCoursesByQuery(subjects, queryText) {
  const q = fold(queryText).trim();
  if (!q) return [];
  const words = q.split(/[^a-z0-9_-]+/).filter(Boolean);
  const exactCode = subjects.filter((r) => {
    const code = fold(r.courseId).trim();
    return code.length > 1 && (code === q || words.includes(code));
  });
  if (exactCode.length) {
    const dedup = new Map(exactCode.map((r) => [courseKeyOf(r), r]));
    return [...dedup.values()];
  }
  const direct = subjects.filter((r) => {
    const name = fold(r.subjectName).trim();
    return (
      (q.length > 1 && name.includes(q)) || (name.length > 2 && q.includes(name))
    );
  });
  if (direct.length) {
    const dedup = new Map(direct.map((r) => [courseKeyOf(r), r]));
    return [...dedup.values()];
  }
  const tokens = words.filter((w) => w.length > 1);
  if (!tokens.length) return [];
  const fuzzy = subjects.filter((r) => {
    const name = fold(r.subjectName);
    return tokens.every((t) => name.includes(t));
  });
  const dedup = new Map(fuzzy.map((r) => [courseKeyOf(r), r]));
  return [...dedup.values()];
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
    effectivePending.push({ ...s, _credits: cr, _prevPoint: prev ? prev.point || 0 : 0 });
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
    neededSemesterGpa: fmt(Math.max(0, neededSemGpa)),
    maxPossibleCumulativeGpa: fmt(maxPossibleGpa),
    minACoursesIfOthersBPlus:
      neededSemGpa <= 4.0 + 1e-9 ? minAWithBPlus : null,
    minACoursesIfOthersB: neededSemGpa <= 4.0 + 1e-9 ? minAWithB : null,
    pendingCourses: effectivePending.slice(0, 15).map((c) => ({
      subject: c.subjectName,
      code: c.courseId,
      credits: c._credits,
    })),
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
        case "get_schedule": {
          const currentNow = typeof now === "function" ? now() : now;
          let from = safeArgs.from;
          let to = safeArgs.to;
          if (safeArgs.relativeDay) {
            const resolved = resolveRelativeRange(
              safeArgs.relativeDay,
              currentNow
            );
            if (!resolved) {
              return {
                tool: "get_schedule",
                error: "Tham số ngày tương đối không hợp lệ.",
                elapsedMs: Date.now() - started,
              };
            }
            from = resolved.from;
            to = resolved.to;
          }
          if (!from) from = formatYMDLocal(currentNow);
          if (!to) to = from;
          if (!isValidYmd(from) || !isValidYmd(to) || from > to) {
            return {
              tool: "get_schedule",
              error: "Khoảng ngày không hợp lệ (cần định dạng YYYY-MM-DD và ngày bắt đầu ≤ ngày kết thúc).",
              elapsedMs: Date.now() - started,
            };
          }
          const requiredWeeks = weekKeysForRange(from, to);
          let allRows = [];
          let stale = false;
          let updatedAt = null;
          const missingWeeks = [];
          const allWeeks = loadAllSchedules ? await loadAllSchedules() : null;

          for (const wk of requiredWeeks) {
            let entry =
              allWeeks && typeof allWeeks === "object" ? allWeeks[wk] : null;
            if (!entry && loadSchedule) {
              entry = await loadSchedule(wk);
            }
            if (entry && Array.isArray(entry.data)) {
              allRows.push(...entry.data);
              if (entry.stale) stale = true;
              if (
                entry.updated_at &&
                (!updatedAt || entry.updated_at > updatedAt)
              )
                updatedAt = entry.updated_at;
            } else {
              missingWeeks.push(wk);
            }
          }

          if (missingWeeks.length > 0) {
            return {
              tool: "get_schedule",
              cacheAvailable: false,
              from,
              to,
              week: missingWeeks[0],
              missingWeeks,
              error: `Chưa có dữ liệu lịch học tuần ${missingWeeks.join(", ")} trong bộ nhớ đệm. Không thể kết luận là nghỉ học; hãy mở và làm mới lịch tuần này.`,
              elapsedMs: Date.now() - started,
            };
          }

          let filtered = allRows.filter((r) => r.day >= from && r.day <= to);
          if (safeArgs.type === "exam") {
            filtered = filtered.filter((r) => r.type === SCHEDULE_TYPES.EXAM);
          } else if (safeArgs.type === "class") {
            filtered = filtered.filter((r) => r.type !== SCHEDULE_TYPES.EXAM);
          }
          if (safeArgs.courseQuery) {
            const q = fold(safeArgs.courseQuery).trim();
            if (q.length > 1) {
              filtered = filtered.filter((r) => {
                const subj = fold(r.subject);
                const room = fold(r.room);
                return subj.includes(q) || room.includes(q) || q.includes(subj);
              });
            }
          }
          filtered.sort(
            (a, b) =>
              a.day.localeCompare(b.day) ||
              (a.periods?.[0] ?? 0) - (b.periods?.[0] ?? 0)
          );
          return {
            tool: "get_schedule",
            cacheAvailable: true,
            from,
            to,
            totalFound: filtered.length,
            items: filtered.slice(0, 30).map((r) => ({
              day: r.day,
              type: r.type === SCHEDULE_TYPES.EXAM ? "Thi" : "Học",
              subject: r.subject,
              time: periodTime(r.periods) || r.session || "Không rõ giờ",
              room: r.room || "Chưa xếp phòng",
            })),
            stale,
            updatedAt,
            elapsedMs: Date.now() - started,
          };
        }

        case "search_exams": {
          const currentNow = typeof now === "function" ? now() : now;
          let allRows = [];
          let cacheAvailable = false;
          let stale = false;
          let updatedAt = null;
          if (loadAllSchedules) {
            const allWeeks = await loadAllSchedules();
            if (allWeeks && Object.keys(allWeeks).length > 0) {
              cacheAvailable = true;
              for (const entry of Object.values(allWeeks)) {
                if (Array.isArray(entry.data)) {
                  allRows.push(...entry.data);
                  if (entry.stale) stale = true;
                  if (!updatedAt || entry.updated_at > updatedAt)
                    updatedAt = entry.updated_at;
                }
              }
            }
          }
          if (!cacheAvailable && loadSchedule) {
            const data = await loadSchedule(weekKey(currentNow));
            if (data && Array.isArray(data.data)) {
              cacheAvailable = true;
              allRows = data.data;
              stale = Boolean(data.stale);
              updatedAt = data.updated_at ?? null;
            }
          }
          if (!cacheAvailable) {
            return {
              tool: "search_exams",
              cacheAvailable: false,
              query: safeArgs.courseQuery || null,
              error:
                "Chưa có dữ liệu lịch thi trong bộ nhớ đệm. Hãy làm mới lịch trong app.",
              elapsedMs: Date.now() - started,
            };
          }
          let exams = allRows.filter(
            (r) => r.type === SCHEDULE_TYPES.EXAM || /thi/i.test(r.type || "")
          );
          if (safeArgs.courseQuery) {
            const q = fold(safeArgs.courseQuery).trim();
            const words = q.split(/\s+/).filter((w) => w.length > 1);
            exams = exams.filter((r) => {
              const name = fold(r.subject);
              return (
                (q.length > 1 && name.includes(q)) ||
                (name.length > 2 && q.includes(name)) ||
                (words.length > 0 && words.every((w) => name.includes(w)))
              );
            });
          }
          exams.sort((a, b) => a.day.localeCompare(b.day));
          return {
            tool: "search_exams",
            cacheAvailable: true,
            query: safeArgs.courseQuery || null,
            totalFound: exams.length,
            exams: exams.slice(0, 20).map((e) => ({
              day: e.day,
              subject: e.subject,
              time: periodTime(e.periods) || e.session || "Không rõ giờ",
              room: e.room || "Chưa xếp phòng",
            })),
            stale,
            updatedAt,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_academic_summary": {
          const data = await loadAcademic();
          if (!data || !data.subjects?.length) {
            return {
              tool: "get_academic_summary",
              loaded: false,
              message: "Chưa có bảng điểm được lưu. Hãy mở mục GPA để tải bảng điểm.",
              elapsedMs: Date.now() - started,
            };
          }
          const base = calculateGpa(data.subjects);
          const resolved = resolveCourseRecords(data.subjects);
          const official = data.summary;
          const pending = resolved.courses.filter((r) => r.isPending);
          const failed = base.subjects.filter((r) => r.point < 1);
          const officialGpa =
            numberOf(official?.cumGpa4) !== null
              ? fmt(official.cumGpa4)
              : null;
          const semesters = Object.entries(data.semesterSummaries || {})
            .sort(([a], [b]) => parseSemesterOrder(b) - parseSemesterOrder(a))
            .slice(0, 10)
            .map(([name, s]) => ({
              semester: name,
              gpa: numberOf(s.semGpa4) !== null ? fmt(s.semGpa4) : null,
              credits: numberOf(s.registeredCredits),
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
            rank: rankOf(official?.cumGpa4 ?? base.gpa),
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
                  art25RetakeLimit5Pct: Number((currReqGpa * 0.05).toFixed(1)),
                }
              : {}),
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
          if (safeArgs.query) {
            list = matchCoursesByQuery(list, safeArgs.query);
          }
          if (safeArgs.semester) {
            const sem = fold(safeArgs.semester);
            list = list.filter(
              (r) =>
                fold(r.semester || "").includes(sem) ||
                r.attempts.some((a) => fold(a.semester || "").includes(sem))
            );
          }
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
          }
          return {
            tool: "find_courses",
            loaded: true,
            totalFound: list.length,
            items: list.slice(0, 25).map((r) => {
              const d = r.details;
              return {
                subject: r.subjectName,
                code: r.courseId,
                credits: r.credits,
                semester: r.semester || null,
                score: r.finalScore ?? null,
                letter: r.letter || null,
                resolution: r.resolution,
                attemptCount: r.attemptCount,
                avgProcess: d.avgProcess,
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
          const pending = data.subjects
            .filter((r) => r.isPending)
            .map((r) => ({
              subject: r.subjectName,
              code: r.courseId,
              credits: r.credits,
              semester: r.semester || null,
              excluded: Boolean(r.excludedFromGpa),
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
          return {
            tool: "get_failed_or_pending_courses",
            loaded: true,
            pendingCount: pending.length,
            pending,
            failedCount: failed.length,
            failed,
            updatedAt: data.updated_at ?? null,
            elapsedMs: Date.now() - started,
          };
        }

        case "simulate_gpa": {
          const data = await loadAcademic();
          if (!data?.subjects?.length) {
            return {
              tool: "simulate_gpa",
              error: "Chưa có bảng điểm để mô phỏng.",
              elapsedMs: Date.now() - started,
            };
          }
          const base = calculateGpa(data.subjects);
          const resolved = resolveCourseRecords(data.subjects);
          const rawMulti = Array.isArray(safeArgs.courses)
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
                errors.push(`Thiếu tên môn hoặc điểm hợp lệ cho "${q || "?"}".`);
                continue;
              }
              const matches = matchCoursesByQuery(resolved.courses, q);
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
              const oldLetter = subject.bestGraded?.letter || (subject.isPending ? "chờ điểm" : "?");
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
                error: errors.join(" ") || "Không xác định được môn học để mô phỏng.",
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

          const score = resolveScoreFromArgs(safeArgs);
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
            safeArgs.scope === "currentSemester" || !safeArgs.courseQuery;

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
            const { result, term } = await simulateSemester(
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

          const matches = matchCoursesByQuery(
            resolved.courses,
            safeArgs.courseQuery
          );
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
          const oldLetter = subject.bestGraded?.letter || (subject.isPending ? "chờ điểm" : null);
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
          const base = calculateGpa(data.subjects);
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
            currentSemesterPlan,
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
            ? calculateGpa(data.subjects)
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
                !takenCodes.has(String(c.courseId || "").trim().toLowerCase()) &&
                !takenNames.has(fold(c.courseName || ""))
            )
            .map((c) => ({
              code: c.courseId,
              name: c.courseName,
              credits: c.credits,
              isGpa: Boolean(c.isGpa),
            }));

          const remainingGpaCredits = Math.max(0, totalReqGpa - completedCredits);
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
            specialization: curr.specialization || profile?.specialization || null,
            ...(profile?.faculty ? { faculty: profile.faculty } : {}),
            ...(profile?.degreeLevel ? { degreeLevel: profile.degreeLevel } : {}),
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
            totalRequiredCredits: totalReqGpa,
            nonGpaCredits,
            totalProgramCredits,
            remainingCredits: remainingGpaCredits,
            remainingAfterCurrentSemester,
            percentageCompleted: percent ? `${percent}%` : null,
            art25RetakeLimit5Pct:
              totalReqGpa > 0 ? Number((totalReqGpa * 0.05).toFixed(1)) : null,
            retakeCredits: resolved.stats.retakeCredits,
            totalCurriculumCourses: curr.totalCourses,
            remainingCoursesCount: remainingCourses.length,
            remainingCoursesPreview: remainingCourses.slice(0, 15),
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
              credits: numberOf(s.registeredCredits) ?? null,
              trainingPoint: numberOf(s.trainingPoint) ?? null,
              trainingRank: s.trainingRank || null,
            }))
            .sort((a, b) => b.order - a.order)
            .map(({ order, ...rest }) => rest);
          const numericGpas = progression
            .filter((p) => p.gpa !== null)
            .map((p) => Number(p.gpa))
            .filter((v) => Number.isFinite(v));
          let trend = "stable";
          if (numericGpas.length >= 2) {
            const diff = numericGpas[0] - numericGpas[1];
            if (diff > 0.1) trend = "improving";
            else if (diff < -0.1) trend = "declining";
          }
          return {
            tool: "get_learning_trend",
            hasData: true,
            trend,
            semesters: progression.slice(0, 8),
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
              page: r.page,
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

export function formatToolResultToFacts(toolResult) {
  if (!toolResult) return [];
  const facts = [];
  switch (toolResult.tool) {
    case "get_schedule": {
      if (toolResult.error) {
        facts.push(toolResult.error);
      } else if (!toolResult.items?.length) {
        facts.push(
          `Đã có dữ liệu lịch tuần này: Từ ${toolResult.from} đến ${toolResult.to} không có tiết học hay lịch thi nào.`
        );
      } else {
        facts.push(`Lịch từ ${toolResult.from} đến ${toolResult.to}:`);
        for (const item of toolResult.items.slice(0, 20)) {
          facts.push(
            `${item.day}: ${item.type} ${item.subject} (${item.time}, phòng ${item.room}).`
          );
        }
      }
      break;
    }
    case "search_exams": {
      if (toolResult.error) {
        facts.push(toolResult.error);
      } else if (!toolResult.exams?.length) {
        facts.push(
          toolResult.query
            ? `Không tìm thấy lịch thi cho "${toolResult.query}" trong dữ liệu đã lưu.`
            : "Không có lịch thi trong dữ liệu đã lưu."
        );
      } else {
        for (const e of toolResult.exams.slice(0, 15)) {
          facts.push(
            `Lịch thi ${e.subject}: ${e.day} (${e.time}, phòng ${e.room}).`
          );
        }
      }
      break;
    }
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
        if (toolResult.debtCredits)
          facts.push(`Tín chỉ nợ: ${toolResult.debtCredits}.`);
        if (toolResult.retakeCredits)
          facts.push(
            `Tín chỉ học phần phải học lại (Điều 25): ${toolResult.retakeCredits} tín chỉ.`
          );
        if (toolResult.improvedCount)
          facts.push(`Số học phần đã học cải thiện: ${toolResult.improvedCount}.`);
        facts.push(
          `Môn chờ điểm: ${toolResult.pendingCount}; môn chưa đạt (F/F+): ${toolResult.failedCount}.`
        );
      }
      break;
    }
    case "find_courses": {
      if (!toolResult.items?.length) {
        facts.push("Không tìm thấy môn học phù hợp trong bảng điểm.");
      } else {
        for (const r of toolResult.items.slice(0, 15)) {
          const status = r.isPending
            ? "Đang chờ điểm"
            : `Điểm ${r.score ?? "?"} (${r.letter || "?"})`;
          const extraParts = [];
          if (r.avgProcess != null) extraParts.push(`TB thường kỳ ${r.avgProcess}`);
          if (r.exam1 != null) extraParts.push(`thi L1 ${r.exam1}`);
          if (r.exam2 != null) extraParts.push(`thi L2 ${r.exam2}`);
          if (r.resolution === "improved") extraParts.push("đã cải thiện");
          if (r.resolution === "retaken_passed") extraParts.push("đã học lại đạt");
          if (r.previousSummary?.length) {
            const prev = r.previousSummary
              .map((p) => `${(p.letter || p.score) ?? "?"} (${p.semester || ""})`)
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
          `Môn chưa đạt (${toolResult.failedCount}): ${toolResult.failed.map((f) => `${f.subject} (${f.score ?? f.letter}, ${f.credits} TC)`).join(", ")}.`
        );
      }
      if (toolResult.pending?.length) {
        facts.push(
          `Môn chờ điểm (${toolResult.pendingCount}): ${toolResult.pending.map((p) => `${p.subject} (${p.credits} TC)`).join(", ")}.`
        );
      }
      if (!toolResult.failed?.length && !toolResult.pending?.length) {
        facts.push("Không có môn nợ hoặc môn đang chờ điểm.");
      }
      break;
    }
    case "simulate_gpa": {
      if (toolResult.error) {
        facts.push(toolResult.error);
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
          `Mô phỏng kỳ ${toolResult.semester} (${toolResult.coursesCount} môn, ${toolResult.credits} TC) đều đạt ${toolResult.score}/10 (${toolResult.letter}): GPA kỳ ${toolResult.termGpa}; GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}), tổng ${toolResult.gpaCreditsAfter} TC tính GPA.`
        );
      } else {
        const oldDesc =
          toolResult.oldLetter && toolResult.oldPoint != null
            ? ` (từ ${toolResult.oldLetter}=${toolResult.oldPoint} lên ${toolResult.letter}=${toolResult.newPoint}, ${toolResult.credits} TC; tổng tín chỉ tính GPA ${toolResult.gpaCreditsAfter} TC)`
            : ` (${toolResult.credits} TC, tổng ${toolResult.gpaCreditsAfter} TC tính GPA)`;
        facts.push(
          `Mô phỏng ${toolResult.subject} (${toolResult.code}) đạt ${toolResult.score}/10 (${toolResult.letter})${oldDesc}: GPA tích lũy từ ${toolResult.currentGpa} thành ${toolResult.projectedGpa} (${toolResult.projectedRank}).`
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
        if (toolResult.achieved) {
          facts.push("GPA hiện tại đã đạt mục tiêu.");
        } else {
          const sem = toolResult.currentSemesterPlan;
          if (sem) {
            facts.push(
              `Kỳ hiện tại còn ${sem.pendingCoursesCount} môn chờ điểm (${sem.pendingCredits} TC): cần GPA kỳ tối thiểu ${sem.neededSemesterGpa}/4.0 (tối đa đạt ${sem.maxPossibleCumulativeGpa} nếu toàn A).`
            );
            if (sem.possibleInCurrentSemester) {
              facts.push(
                `Nếu các môn còn lại đạt B+ (3.5): cần tối thiểu ${sem.minACoursesIfOthersBPlus}/${sem.pendingCoursesCount} môn A; nếu các môn còn lại đạt B (3.0): cần tối thiểu ${sem.minACoursesIfOthersB}/${sem.pendingCoursesCount} môn A.`
              );
            }
          }
          const past = toolResult.pastImprovementPlan;
          if (past && past.suggestions?.length) {
            facts.push(
              `Phương án cải thiện môn cũ: cải thiện ${past.neededImprovementsCount} môn để đạt dự kiến ${past.projectedGpa} (${past.suggestions.map((s) => `${s.subject} (${s.currentPoint4}->${s.improveToPoint4})`).join(", ")}).`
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
        const trendText =
          toolResult.trend === "improving"
            ? "tiến bộ"
            : toolResult.trend === "declining"
              ? "suy giảm"
              : "ổn định";
        facts.push(`Xu hướng học tập: ${trendText}.`);
        if (toolResult.semesters?.length) {
          facts.push(
            `GPA các kỳ: ${toolResult.semesters.map((s) => `${s.semester}: ${s.gpa || "N/A"}`).join("; ")}.`
          );
        }
      }
      break;
    }
    case "search_regulations": {
      facts.push(...(toolResult.checks || []));
      if (toolResult.sources?.length) {
        for (const s of toolResult.sources) {
          facts.push(`${s.title} (Trang ${s.page}): ${s.text}`);
        }
      } else {
        facts.push(
          "Không có quy định liên quan trong bộ quy chế QĐ 832 được đóng gói."
        );
      }
      break;
    }
    default:
      break;
  }
  return facts;
}
