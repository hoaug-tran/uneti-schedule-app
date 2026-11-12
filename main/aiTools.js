import {
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
  isGpaSubject,
} from "../app/utils/gpa.js";
import {
  vietnamNow,
  formatYMDLocal,
  weekKey,
  periodTime,
  periodSpan,
} from "../app/utils/date.js";
import { courseKeyOf, rankOf, numberOf } from "../app/utils/format.js";
import { fold, searchKnowledge, normalizeQuery } from "./aiKnowledge.js";
import { SCHEDULE_TYPES } from "../app/constants.js";
import {
  simulationScore,
  isSemesterScope,
  semesterCourses,
  simulateSemester,
} from "./aiSimulation.js";

const fmt = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v).toFixed(2) : null);

export const TOOL_DEFINITIONS = [
  {
    name: "get_schedule",
    description: "Tra cứu lịch học hoặc thời khóa biểu theo khoảng ngày hoặc môn học.",
    parameters: {
      type: "object",
      properties: {
        from: { type: "string", description: "Ngày bắt đầu YYYY-MM-DD" },
        to: { type: "string", description: "Ngày kết thúc YYYY-MM-DD" },
        type: { type: "string", enum: ["all", "class", "exam"], description: "Loại lịch" },
        courseQuery: { type: "string", description: "Tên hoặc mã môn học cần lọc" },
      },
    },
  },
  {
    name: "search_exams",
    description: "Tra cứu lịch thi của các môn học trong kỳ hiện tại hoặc môn cụ thể.",
    parameters: {
      type: "object",
      properties: {
        courseQuery: { type: "string", description: "Tên hoặc mã môn học cần xem lịch thi" },
        semester: { type: "string", description: "Tên học kỳ nếu có" },
      },
    },
  },
  {
    name: "get_academic_summary",
    description: "Lấy tổng quan bảng điểm, GPA tích lũy, số tín chỉ đã tích lũy và nợ môn.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "find_courses",
    description: "Tìm kiếm môn học trong bảng điểm theo tên, mã môn hoặc học kỳ.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Tên hoặc mã môn" },
        semester: { type: "string", description: "Học kỳ" },
        status: { type: "string", enum: ["all", "passed", "failed", "pending"], description: "Trạng thái môn" },
      },
    },
  },
  {
    name: "get_failed_or_pending_courses",
    description: "Lấy danh sách các môn chưa qua (điểm F/F+) hoặc môn đang chờ điểm.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "simulate_gpa",
    description: "Giả lập GPA tích lũy khi một môn cụ thể hoặc cả học kỳ đạt mức điểm giả định.",
    parameters: {
      type: "object",
      properties: {
        courseQuery: { type: "string", description: "Tên hoặc mã môn nếu mô phỏng theo môn" },
        score: { type: "number", description: "Điểm giả định hệ 10 (0 - 10)" },
        scope: { type: "string", enum: ["course", "currentSemester"], description: "Phạm vi mô phỏng" },
      },
      required: ["score"],
    },
  },
  {
    name: "plan_gpa",
    description: "Lập kế hoạch cải thiện điểm để đạt mục tiêu GPA (Xuất sắc 3.6, Giỏi 3.2, Khá 2.5).",
    parameters: {
      type: "object",
      properties: {
        target: { type: "number", description: "Mục tiêu GPA hệ 4 (0.0 - 4.0)" },
      },
      required: ["target"],
    },
  },
  {
    name: "get_curriculum_progress",
    description: "Xem tiến độ chương trình khung đào tạo (ngành, khóa, số tín chỉ hoàn thành/cần tích lũy).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_learning_trend",
    description: "Phân tích xu hướng học tập qua các học kỳ (tiến bộ hay suy giảm).",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "search_regulations",
    description: "Tra cứu quy chế đào tạo UNETI (QĐ 832, hạ bậc tốt nghiệp, cảnh báo học vụ, rút môn, học lại).",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Nội dung cần tra cứu trong quy chế" },
      },
      required: ["query"],
    },
  },
];

export function createToolRegistry({
  loadAcademic,
  loadSchedule,
  loadAllSchedules,
  runGpa = (op, ...args) =>
    ({ simulate: simulateGpa, plan: planGpa })[op](...args),
  now = vietnamNow,
}) {
  return {
    async execute(name, args = {}, context = {}) {
      const started = Date.now();
      switch (name) {
        case "get_schedule": {
          const today = formatYMDLocal(now());
          const from = args.from || today;
          const to = args.to || from;
          const week = weekKey(new Date(`${from}T00:00:00`));

          let allRows = [];
          let stale = false;
          let updatedAt = null;

          if (loadAllSchedules) {
            const allWeeks = (await loadAllSchedules()) || {};
            for (const entry of Object.values(allWeeks)) {
              if (Array.isArray(entry.data)) {
                allRows.push(...entry.data);
                if (entry.stale) stale = true;
                if (!updatedAt || entry.updated_at > updatedAt) updatedAt = entry.updated_at;
              }
            }
          }

          if (!allRows.length && loadSchedule) {
            const data = await loadSchedule(week);
            if (data?.data) {
              allRows = data.data;
              stale = Boolean(data.stale);
              updatedAt = data.updated_at;
            }
          }

          let filtered = allRows.filter((r) => r.day >= from && r.day <= to);
          if (args.type === "exam") {
            filtered = filtered.filter((r) => r.type === SCHEDULE_TYPES.EXAM);
          } else if (args.type === "class") {
            filtered = filtered.filter((r) => r.type !== SCHEDULE_TYPES.EXAM);
          }

          if (args.courseQuery) {
            const q = fold(args.courseQuery);
            if (!/^(?:mon gi|gi|lop gi|hoc gi|lich|ngay mai|hom nay)$/i.test(q)) {
              filtered = filtered.filter((r) => {
                const name = fold(r.subject);
                const room = fold(r.room);
                return (
                  (q.length > 2 && (name.includes(q) || room.includes(q))) ||
                  (name.length > 2 && q.includes(name))
                );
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
          let allRows = [];
          let stale = false;
          if (loadAllSchedules) {
            const allWeeks = (await loadAllSchedules()) || {};
            for (const entry of Object.values(allWeeks)) {
              if (Array.isArray(entry.data)) {
                allRows.push(...entry.data);
                if (entry.stale) stale = true;
              }
            }
          }
          if (!allRows.length && loadSchedule) {
            const currentWeek = weekKey(now());
            const data = await loadSchedule(currentWeek);
            if (data?.data) allRows = data.data;
          }

          let exams = allRows.filter((r) => r.type === SCHEDULE_TYPES.EXAM);
          if (args.courseQuery) {
            const q = fold(args.courseQuery);
            exams = exams.filter((r) => {
              const name = fold(r.subject);
              return (
                (q.length > 2 && name.includes(q)) ||
                (name.length > 2 && q.includes(name))
              );
            });
          }

          exams.sort((a, b) => a.day.localeCompare(b.day));
          return {
            tool: "search_exams",
            query: args.courseQuery || null,
            totalFound: exams.length,
            exams: exams.slice(0, 20).map((e) => ({
              day: e.day,
              subject: e.subject,
              time: periodTime(e.periods) || e.session || "Không rõ giờ",
              room: e.room || "Chưa xếp phòng",
            })),
            stale,
            elapsedMs: Date.now() - started,
          };
        }

        case "get_academic_summary": {
          const data = await loadAcademic();
          if (!data || !data.subjects?.length) {
            return {
              tool: "get_academic_summary",
              loaded: false,
              message: "Chưa có bảng điểm được lưu",
            };
          }
          const base = calculateGpa(data.subjects);
          const official = data.summary;
          const pending = data.subjects.filter((r) => r.isPending);
          const failed = base.subjects.filter((r) => r.point < 1);

          return {
            tool: "get_academic_summary",
            loaded: true,
            computedGpa: fmt(base.gpa),
            officialGpa: official?.cumGpa4 != null ? fmt(official.cumGpa4) : null,
            rank: rankOf(official?.cumGpa4 ?? base.gpa),
            accumulatedCredits: numberOf(official?.accumulatedCredits) ?? base.credits,
            debtCredits: numberOf(official?.debtCredits) ?? 0,
            pendingCount: pending.length,
            failedCount: failed.length,
            totalCourses: data.subjects.length,
            currentSemester: data.currentSemester || null,
            updatedAt: data.updated_at,
            stale: Date.now() - data.updated_at > 86400000,
            elapsedMs: Date.now() - started,
          };
        }

        case "find_courses": {
          const data = await loadAcademic();
          if (!data || !data.subjects) return { tool: "find_courses", items: [] };

          let list = data.subjects;
          if (args.query) {
            const q = fold(args.query);
            list = list.filter(
              (r) => fold(r.subjectName).includes(q) || fold(r.courseId).includes(q)
            );
          }
          if (args.status === "failed") {
            list = list.filter((r) => r.finalScore != null && r.finalScore < 4.0);
          } else if (args.status === "passed") {
            list = list.filter((r) => r.finalScore != null && r.finalScore >= 4.0);
          } else if (args.status === "pending") {
            list = list.filter((r) => r.isPending);
          }

          return {
            tool: "find_courses",
            totalFound: list.length,
            items: list.slice(0, 25).map((r) => ({
              subject: r.subjectName,
              code: r.courseId,
              credits: r.credits,
              score: r.finalScore,
              letter: r.letter,
              isPending: Boolean(r.isPending),
              excluded: Boolean(r.excludedFromGpa),
            })),
            elapsedMs: Date.now() - started,
          };
        }

        case "get_failed_or_pending_courses": {
          const data = await loadAcademic();
          if (!data || !data.subjects)
            return { tool: "get_failed_or_pending_courses", pending: [], failed: [] };

          const pending = data.subjects
            .filter((r) => r.isPending)
            .map((r) => ({
              subject: r.subjectName,
              code: r.courseId,
              credits: r.credits,
              semester: r.semester,
            }));

          const failed = data.subjects
            .filter((r) => !r.isPending && r.finalScore != null && r.finalScore < 4.0 && isGpaSubject(r))
            .map((r) => ({
              subject: r.subjectName,
              code: r.courseId,
              credits: r.credits,
              score: r.finalScore,
              letter: r.letter,
            }));

          return {
            tool: "get_failed_or_pending_courses",
            pendingCount: pending.length,
            pending,
            failedCount: failed.length,
            failed,
            elapsedMs: Date.now() - started,
          };
        }

        case "simulate_gpa": {
          const data = await loadAcademic();
          if (!data?.subjects?.length) {
            return {
              tool: "simulate_gpa",
              error: "Không có bảng điểm để mô phỏng",
            };
          }
          const base = calculateGpa(data.subjects);
          const score = Number(args.score);

          if (args.scope === "currentSemester" || (!args.courseQuery && isSemesterScope(context.message || ""))) {
            const selection = semesterCourses(data);
            if (!selection.semester || !selection.courses.length) {
              return {
                tool: "simulate_gpa",
                error: "Chưa xác định được học kỳ hiện tại",
                choices: selection.choices,
              };
            }
            const { result, term } = await simulateSemester(data, selection, score, runGpa);
            return {
              tool: "simulate_gpa",
              isHypothetical: true,
              scope: "currentSemester",
              semester: selection.semester,
              coursesCount: term.subjects.length,
              currentGpa: fmt(base.gpa),
              projectedGpa: fmt(result.gpa),
              projectedRank: rankOf(result.gpa),
              termGpa: fmt(term.gpa),
              score,
              elapsedMs: Date.now() - started,
            };
          }

          const q = fold(args.courseQuery || "");
          const matches = data.subjects.filter((r) => {
            const name = fold(r.subjectName);
            const code = fold(r.courseId);
            return (
              (q.length > 2 && name.includes(q)) ||
              (name.length > 2 && q.includes(name)) ||
              (code && q.includes(code)) ||
              (code && code === q)
            );
          });
          if (matches.length !== 1) {
            return {
              tool: "simulate_gpa",
              error: matches.length > 1 ? "Trùng tên nhiều môn học" : "Không tìm thấy môn học",
              matches: matches.map((m) => m.subjectName),
            };
          }

          const subject = matches[0];
          if (!isGpaSubject(subject)) {
            return {
              tool: "simulate_gpa",
              error: `Môn ${subject.subjectName} không tính điểm TBC`,
            };
          }

          const key = courseKeyOf(subject);
          const result = await runGpa("simulate", data.subjects, { [key]: score });
          return {
            tool: "simulate_gpa",
            isHypothetical: true,
            scope: "course",
            subject: subject.subjectName,
            code: subject.courseId || key,
            score,
            currentGpa: fmt(base.gpa),
            projectedGpa: fmt(result.gpa),
            projectedRank: rankOf(result.gpa),
            elapsedMs: Date.now() - started,
          };
        }

        case "plan_gpa": {
          const data = await loadAcademic();
          if (!data?.subjects?.length) {
            return { tool: "plan_gpa", error: "Không có bảng điểm để lập kế hoạch" };
          }
          const target = Number(args.target);
          if (!Number.isFinite(target) || target < 0 || target > 4) {
            return { tool: "plan_gpa", error: "Mục tiêu GPA phải từ 0.0 đến 4.0" };
          }
          const base = calculateGpa(data.subjects);
          const result = await runGpa("plan", data.subjects, target);
          return {
            tool: "plan_gpa",
            isHypothetical: true,
            target: fmt(target),
            currentGpa: fmt(base.gpa),
            achieved: Boolean(result.achieved),
            possible: Boolean(result.possible),
            projectedGpa: fmt(result.projectedGpa),
            neededImprovementsCount: result.suggestions?.length || 0,
            suggestions: (result.suggestions || []).slice(0, 15).map((s) => ({
              subject: s.subjectName,
              code: s.subjectCode,
              credits: s.credit,
              currentScore: s.point,
              improveTo: s.improveTo,
            })),
            elapsedMs: Date.now() - started,
          };
        }

        case "get_curriculum_progress": {
          const data = await loadAcademic();
          const curr = data?.curriculum;
          const base = data?.subjects ? calculateGpa(data.subjects) : { credits: 0, gpa: 0 };
          const completedCredits = Number(data?.summary?.accumulatedCredits ?? base.credits) || 0;

          if (!curr || !curr.courses?.length) {
            return {
              tool: "get_curriculum_progress",
              loaded: false,
              completedCredits,
              currentGpa: fmt(data?.summary?.cumGpa4 ?? base.gpa),
              message: "Chưa nạp chương trình khung từ trường",
            };
          }

          const totalReq = curr.totalRequiredCredits || 150;
          const percent = totalReq > 0 ? ((completedCredits / totalReq) * 100).toFixed(1) : null;
          return {
            tool: "get_curriculum_progress",
            loaded: true,
            cohort: curr.cohort,
            major: curr.major,
            completedCredits,
            totalRequiredCredits: totalReq,
            percentageCompleted: percent ? `${percent}%` : null,
            totalCurriculumCourses: curr.totalCourses,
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
              message: "Chưa có dữ liệu theo từng kỳ",
            };
          }

          const progression = terms.map(([name, s]) => ({
            semester: name,
            gpa: s.semGpa4 != null ? fmt(s.semGpa4) : null,
            credits: numberOf(s.registeredCredits) ?? null,
          }));

          const numericGpas = progression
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
            elapsedMs: Date.now() - started,
          };
        }

        case "search_regulations": {
          const results = searchKnowledge(args.query || "");
          return {
            tool: "search_regulations",
            query: args.query,
            totalFound: results.length,
            sources: results.slice(0, 3).map((r) => ({
              id: r.id,
              title: r.title,
              page: r.page,
              url: r.url,
              source: r.source,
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
      if (!toolResult.items?.length) {
        facts.push(`Lịch từ ${toolResult.from} đến ${toolResult.to}: Không có lịch học.`);
      } else {
        for (const item of toolResult.items.slice(0, 15)) {
          facts.push(`${item.day}: ${item.type} ${item.subject} (${item.time}, phòng ${item.room}).`);
        }
      }
      break;
    }
    case "search_exams": {
      if (!toolResult.exams?.length) {
        facts.push(toolResult.query ? `Không tìm thấy lịch thi môn "${toolResult.query}".` : "Không có lịch thi.");
      } else {
        for (const e of toolResult.exams.slice(0, 10)) {
          facts.push(`Lịch thi ${e.subject}: ${e.day} (${e.time}, phòng ${e.room}).`);
        }
      }
      break;
    }
    case "get_academic_summary": {
      if (!toolResult.loaded) {
        facts.push(toolResult.message || "Chưa có bảng điểm được lưu.");
      } else {
        const gpa = toolResult.officialGpa || toolResult.computedGpa;
        facts.push(`GPA: ${gpa} (${toolResult.rank}), tích lũy: ${toolResult.accumulatedCredits} TC.`);
        if (toolResult.debtCredits) facts.push(`Tín chỉ nợ: ${toolResult.debtCredits} TC.`);
        if (toolResult.pendingCount) facts.push(`Môn đang chờ điểm: ${toolResult.pendingCount} môn.`);
        if (toolResult.failedCount) facts.push(`Môn chưa đạt (F/F+): ${toolResult.failedCount} môn.`);
      }
      break;
    }
    case "find_courses": {
      if (!toolResult.items?.length) {
        facts.push("Không tìm thấy môn học phù hợp.");
      } else {
        for (const r of toolResult.items.slice(0, 10)) {
          const status = r.isPending ? "Đang chờ điểm" : `Điểm ${r.score} (${r.letter})`;
          facts.push(`${r.subject} (${r.code}): ${status}, ${r.credits} TC${r.excluded ? " (không tính GPA)" : ""}.`);
        }
      }
      break;
    }
    case "get_failed_or_pending_courses": {
      if (toolResult.failed?.length) {
        facts.push(`Môn chưa đạt (${toolResult.failedCount}): ${toolResult.failed.map((f) => `${f.subject} (${f.score ?? f.letter})`).join(", ")}.`);
      }
      if (toolResult.pending?.length) {
        facts.push(`Môn chờ điểm (${toolResult.pendingCount}): ${toolResult.pending.map((p) => p.subject).join(", ")}.`);
      }
      if (!toolResult.failed?.length && !toolResult.pending?.length) {
        facts.push("Không có môn nợ hoặc môn đang chờ điểm.");
      }
      break;
    }
    case "simulate_gpa": {
      if (toolResult.error) {
        facts.push(`Mô phỏng điểm: ${toolResult.error}.`);
      } else {
        facts.push(
          `Mô phỏng ${toolResult.subject || toolResult.semester || "kỳ này"} đạt ${toolResult.score}: GPA mô phỏng ${toolResult.projectedGpa} (${toolResult.projectedRank}), GPA hiện tại ${toolResult.currentGpa}.`
        );
      }
      break;
    }
    case "plan_gpa": {
      if (toolResult.error) {
        facts.push(`Kế hoạch GPA: ${toolResult.error}.`);
      } else {
        facts.push(
          `Mục tiêu GPA ${toolResult.target}: ${toolResult.possible ? "Khả thi" : "Khó đạt"} (GPA hiện tại: ${toolResult.currentGpa}).`
        );
        if (toolResult.suggestions?.length) {
          facts.push(
            `Cần cải thiện ${toolResult.suggestions.length} môn: ${toolResult.suggestions.map((s) => `${s.subject} -> ${s.improveTo}`).join(", ")}.`
          );
        }
      }
      break;
    }
    case "get_curriculum_progress": {
      if (!toolResult.loaded) {
        facts.push(toolResult.message || "Chưa có dữ liệu chương trình khung.");
      } else {
        facts.push(
          `Chương trình ${toolResult.cohort || ""} ${toolResult.major || ""}: Hoàn thành ${toolResult.completedCredits}/${toolResult.totalRequiredCredits} TC (${toolResult.percentageCompleted || "0%"}).`
        );
      }
      break;
    }
    case "get_learning_trend": {
      if (!toolResult.hasData) {
        facts.push("Chưa đủ dữ liệu các học kỳ để phân tích xu hướng.");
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
            `Điểm các kỳ: ${toolResult.semesters.map((s) => `${s.semester}: ${s.gpa || "N/A"}`).join("; ")}.`
          );
        }
      }
      break;
    }
    case "search_regulations": {
      if (toolResult.sources?.length) {
        for (const s of toolResult.sources) {
          facts.push(`${s.title}: ${s.text}`);
        }
      }
      break;
    }
    default: {
      if (toolResult.items?.length) {
        facts.push(
          ...toolResult.items.map((it) =>
            typeof it === "string" ? it : JSON.stringify(it)
          )
        );
      }
    }
  }
  return facts;
}
