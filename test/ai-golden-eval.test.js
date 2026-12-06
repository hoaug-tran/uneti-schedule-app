import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createStudyAssistant,
  scheduleRange,
  resolveCourse,
  validateAiQuestion,
} from "../main/aiAssistant.js";
import { classifyScope } from "../main/aiAgent.js";
import {
  TOOL_DEFINITIONS,
  createToolRegistry,
  formatToolResultToFacts,
} from "../main/aiTools.js";
import { verifyAcademicNumbers } from "../main/aiVerifier.js";
import { planExecution } from "../main/aiPlanner.js";
import { memoryManager } from "../main/aiMemory.js";
import { searchKnowledge, searchKnowledgeHybrid } from "../main/aiKnowledge.js";
import {
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
} from "../app/utils/gpa.js";

const syntheticSubjects = [
  {
    courseId: "cs01",
    subjectName: "Cơ sở dữ liệu",
    credits: 3,
    finalScore: 5.5,
    letter: "C",
    semester: "1 (2025-2026)",
  },
  {
    courseId: "cs02",
    subjectName: "Lập trình web",
    credits: 3,
    finalScore: 8.5,
    letter: "A",
    semester: "1 (2025-2026)",
  },
  {
    courseId: "cs03",
    subjectName: "Mạng máy tính",
    credits: 3,
    isPending: true,
    semester: "2 (2025-2026)",
  },
  {
    courseId: "math01",
    subjectName: "Giải tích 1",
    credits: 3,
    finalScore: 3.5,
    letter: "F+",
    semester: "1 (2025-2026)",
  },
  {
    courseId: "pe01",
    subjectName: "Giáo dục thể chất",
    credits: 2,
    finalScore: 8.0,
    excludedFromGpa: true,
    semester: "1 (2025-2026)",
  },
  {
    courseId: "mil01",
    subjectName: "Giáo dục quốc phòng",
    credits: 3,
    finalScore: 7.5,
    excludedFromGpa: true,
    semester: "1 (2025-2026)",
  },
];

const syntheticSchedule = [
  {
    day: "2026-11-12",
    subject: "Lập trình web",
    periods: [1, 2],
    room: "HA8-301",
    type: "LT",
  },
  {
    day: "2026-11-13",
    subject: "Cơ sở dữ liệu",
    periods: [3, 4],
    room: "HA8-302",
    type: "TH",
  },
  {
    day: "2026-11-20",
    subject: "Thi Lập trình web",
    periods: [1, 2],
    room: "HA8-401",
    type: "Thi",
  },
  {
    day: "2026-11-25",
    subject: "Thi Cơ sở dữ liệu",
    periods: [5, 6],
    room: "HA8-402",
    type: "Thi",
  },
];

const syntheticAcademic = {
  updated_at: Date.now(),
  currentSemester: "2 (2025-2026)",
  subjects: syntheticSubjects,
  summary: {
    cumGpa4: 2.85,
    accumulatedCredits: 9,
    debtCredits: 3,
  },
  semesterSummaries: {
    "2 (2025-2026)": { semGpa4: 3.1, registeredCredits: 15 },
    "1 (2025-2026)": { semGpa4: 2.7, registeredCredits: 18 },
  },
  curriculum: {
    cohort: "K16",
    major: "Công nghệ thông tin",
    totalRequiredCredits: 150,
    totalCourses: 45,
    courses: [
      { courseId: "cs01", courseName: "Cơ sở dữ liệu", credits: 3, isGpa: true },
      { courseId: "cs02", courseName: "Lập trình web", credits: 3, isGpa: true },
      { courseId: "math01", courseName: "Giải tích 1", credits: 3, isGpa: true },
    ],
  },
};

function makeRegistry(overrides = {}) {
  return createToolRegistry({
    loadAcademic: async () => syntheticAcademic,
    loadSchedule: async () => ({
      updated_at: Date.now(),
      data: syntheticSchedule,
    }),
    loadAllSchedules: async () => ({
      "2026-11-09": { updated_at: Date.now(), data: syntheticSchedule },
    }),
    runGpa: async (op, ...args) =>
      ({ simulate: simulateGpa, plan: planGpa })[op](...args),
    now: () => new Date("2026-11-12T08:00:00+07:00"),
    ...overrides,
  });
}

test("Golden Suite 1 - Lịch học và Lịch thi qua Tool Registry", async () => {
  const now = new Date("2026-11-12T08:00:00+07:00");
  const registry = makeRegistry();

  const today = await registry.execute("get_schedule", { relativeDay: "today" });
  assert.equal(today.cacheAvailable, true);
  assert.equal(today.totalFound, 1);
  assert.equal(today.items[0].subject, "Lập trình web");

  const tomorrow = await registry.execute("get_schedule", {
    relativeDay: "tomorrow",
  });
  assert.equal(tomorrow.items[0].subject, "Cơ sở dữ liệu");

  assert.equal(scheduleRange("Lịch thứ 6 tuần này", now).from, "2026-11-13");
  assert.equal(scheduleRange("Ngày kia học gì", now).from, "2026-11-14");
  assert.equal(scheduleRange("Hôm qua học gì", now).from, "2026-11-11");
  assert.equal(scheduleRange("Lịch ngày 2026-11-20", now).from, "2026-11-20");
  assert.equal(scheduleRange("Lịch 20/11/2026", now).from, "2026-11-20");
  assert.equal(scheduleRange("Lịch thi tuần này", now).examOnly, true);
  assert.throws(() => scheduleRange("Lịch 31/02/2026", now), /không hợp lệ/);

  const examWeb = await registry.execute("search_exams", {
    courseQuery: "Lập trình web",
  });
  assert.equal(examWeb.totalFound, 1);
  assert.equal(examWeb.exams[0].room, "HA8-401");

  const examDb = await registry.execute("search_exams", {
    courseQuery: "Cơ sở dữ liệu",
  });
  assert.equal(examDb.exams[0].room, "HA8-402");

  const emptyReg = makeRegistry({
    loadAllSchedules: async () => ({ "2026-11-09": { updated_at: Date.now(), data: [] } }),
  });
  const emptyRes = await emptyReg.execute("get_schedule", { relativeDay: "today" });
  assert.equal(emptyRes.cacheAvailable, true);
  assert.equal(emptyRes.totalFound, 0);

  const nullReg = makeRegistry({
    loadAllSchedules: async () => null,
    loadSchedule: async () => null,
  });
  const nullRes = await nullReg.execute("get_schedule", { relativeDay: "today" });
  assert.equal(nullRes.cacheAvailable, false);
  assert.match(nullRes.error, /Không thể kết luận/);
});

test("Golden Suite 2 - Điểm số, GPA, Tiến độ và Xu hướng học tập", async () => {
  const registry = makeRegistry();

  const summary = await registry.execute("get_academic_summary");
  assert.equal(summary.loaded, true);
  assert.equal(summary.officialGpa, "2.85");
  assert.equal(summary.accumulatedCredits, 9);
  assert.equal(summary.debtCredits, 3);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.failedCount, 1);

  const failPending = await registry.execute("get_failed_or_pending_courses");
  assert.equal(failPending.failedCount, 1);
  assert.equal(failPending.failed[0].code, "math01");
  assert.equal(failPending.pendingCount, 1);
  assert.equal(failPending.pending[0].code, "cs03");

  const found = await registry.execute("find_courses", { query: "web" });
  assert.equal(found.totalFound, 1);
  assert.equal(found.items[0].code, "cs02");

  const excluded = await registry.execute("find_courses", { status: "excluded" });
  assert.equal(excluded.totalFound, 2);

  const curr = await registry.execute("get_curriculum_progress");
  assert.equal(curr.loaded, true);
  assert.equal(curr.totalRequiredCredits, 150);
  assert.equal(curr.remainingCredits, 141);

  const trend = await registry.execute("get_learning_trend");
  assert.equal(trend.hasData, true);
  assert.equal(trend.trend, "improving");

  assert.equal(resolveCourse(syntheticSubjects, "cs01")[0].subjectName, "Cơ sở dữ liệu");
  assert.equal(resolveCourse(syntheticSubjects, "co so du lieu")[0].courseId, "cs01");
  assert.ok(calculateGpa(syntheticSubjects).gpa >= 0);
});

test("Golden Suite 3 - Mô phỏng điểm & Lập kế hoạch GPA chuẩn xác", async () => {
  const registry = makeRegistry();

  const simBp = await registry.execute("simulate_gpa", {
    courseQuery: "Cơ sở dữ liệu",
    letterGrade: "B+",
    scope: "course",
  });
  assert.equal(simBp.isHypothetical, true);
  assert.equal(simBp.letter, "B+");
  assert.ok(Number(simBp.projectedGpa) > Number(simBp.currentGpa));

  const simExcluded = await registry.execute("simulate_gpa", {
    courseQuery: "Giáo dục thể chất",
    letterGrade: "A",
    scope: "course",
  });
  assert.match(simExcluded.error, /không được tính/);

  const simInvalid = await registry.execute("simulate_gpa", {
    courseQuery: "Cơ sở dữ liệu",
    score: 12,
    scope: "course",
  });
  assert.match(simInvalid.error, /không hợp lệ/);

  const plan = await registry.execute("plan_gpa", { target: 3.2 });
  assert.equal(plan.target, "3.20");
  assert.ok(plan.currentSemesterPlan);
  assert.ok(plan.pastImprovementPlan);

  const planBad = await registry.execute("plan_gpa", { target: 4.5 });
  assert.match(planBad.error, /0\.0 đến 4\.0/);

  assert.equal(gradeOfScore10(8.5).letter, "A");
  assert.equal(gradeOfScore10(3.5).letter, "F+");
});

test("Golden Suite 4 - Multi-Tool Agent Loop (song song nhiều domain)", async () => {
  let step = 0;
  const assistant = createStudyAssistant({
    client: {
      async chatTurn(messages, options) {
        if (options?.schema || options?.jsonMode) {
          return {
            content: JSON.stringify({ category: "study", reason: "multi-domain" }),
            toolCalls: [],
            nativeToolsSupported: true,
          };
        }
        step++;
        if (step === 1) {
          return {
            content: "",
            toolCalls: [
              { id: "t1", name: "search_exams", arguments: { courseQuery: "Lập trình web" } },
              { id: "t2", name: "search_regulations", arguments: { query: "hạ bậc tốt nghiệp học lại 5%" } },
            ],
            nativeToolsSupported: true,
          };
        }
        return {
          content:
            "Bạn thi Lập trình web ngày 2026-11-20 tại phòng HA8-401. Theo Điều 25 QĐ 832, sinh viên Giỏi/Xuất sắc chỉ bị hạ bậc tốt nghiệp nếu tín chỉ học lại vượt quá 5% tổng tín chỉ chương trình.",
          toolCalls: [],
          nativeToolsSupported: true,
        };
      },
    },
    loadAcademic: async () => syntheticAcademic,
    loadSchedule: async () => ({ updated_at: Date.now(), data: syntheticSchedule }),
    loadAllSchedules: async () => ({ "2026-11-09": { updated_at: Date.now(), data: syntheticSchedule } }),
    runGpa: async (op, ...args) => ({ simulate: simulateGpa, plan: planGpa })[op](...args),
    now: () => new Date("2026-11-12T08:00:00+07:00"),
  });

  const res = await assistant.answer({
    message: "Khi nào thi Lập trình web và nếu trượt phải học lại có bị hạ bậc tốt nghiệp không?",
    shareData: true,
  });
  assert.equal(res.intent, "multi");
  assert.equal(res.model, true);
  assert.ok(res.sources.length >= 1);
  assert.match(res.text, /HA8-401/);
  assert.match(res.text, /5%/);

  const planned = await planExecution(
    {
      chatTurn: async () => ({
        content: JSON.stringify({
          action: "call_tools",
          tool_calls: [
            { name: "get_academic_summary", arguments_json: "{}" },
            { name: "search_regulations", arguments_json: JSON.stringify({ query: "cảnh báo học tập" }) },
          ],
          answer: null,
        }),
      }),
    },
    "Tóm tắt GPA và xem tôi có nguy cơ cảnh báo học tập không?",
    makeRegistry()
  );
  assert.equal(planned.length, 2);
});

test("Golden Suite 5 - Scope Guard chặn triệt để yêu cầu viết code và ngoài phạm vi", async () => {
  const scopeOut = await classifyScope(
    {
      chatTurn: async () => ({
        content: JSON.stringify({ category: "out_of_scope", reason: "coding request" }),
      }),
    },
    "Viết cho tôi code Python crawler lấy dữ liệu web"
  );
  assert.equal(scopeOut.category, "out_of_scope");

  const scopeGreet = await classifyScope(
    {
      chatTurn: async () => ({
        content: JSON.stringify({ category: "greeting", reason: "hello" }),
      }),
    },
    "Xin chào bạn"
  );
  assert.equal(scopeGreet.category, "greeting");

  const scopeStudy = await classifyScope(
    {
      chatTurn: async () => ({
        content: JSON.stringify({ category: "study", reason: "academic query" }),
      }),
    },
    "Lịch thi môn Lập trình Python khi nào?"
  );
  assert.equal(scopeStudy.category, "study");
});

test("Golden Suite 6 - Quy chế QĐ 832 & Hybrid RAG RRF (không hardcode điểm cộng)", async () => {
  assert.equal(searchKnowledge("Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?")[0].id, "degree-rank");
  assert.equal(searchKnowledge("Khi nào bị cảnh báo học tập?")[0].id, "warning");
  assert.equal(searchKnowledge("Rút bớt học phần trong bao nhiêu tuần đầu?")[0].id, "withdraw");
  assert.equal(searchKnowledge("Học lại và học cải thiện điểm tính thế nào?")[0].id, "retake");
  assert.equal(searchKnowledge("Điều kiện tốt nghiệp đại học cần những gì?")[0].id, "graduation");
  assert.equal(searchKnowledge("Cách tính điểm quá trình 40% và điểm thi 60%?")[0].id, "course-score");
  assert.equal(searchKnowledge("Xếp năm đào tạo dựa trên bao nhiêu tín chỉ?")[0].id, "year");
  assert.equal(searchKnowledge("Chuyển đổi tín chỉ tối đa bao nhiêu phần trăm?")[0].id, "transfer");
  assert.equal(searchKnowledge("Xin bảo lưu nghỉ học tạm thời cần điều kiện gì?")[0].id, "leave-of-absence");
  assert.equal(searchKnowledge("Vắng thi cuối kỳ có bị điểm 0 không?")[0].id, "exam-rules");
  assert.equal(searchKnowledge("Học phí một tín chỉ bao nhiêu tiền?").length, 0);

  const hybrid = await searchKnowledgeHybrid("xin nghi bao luu", {
    embedFn: async (texts) =>
      texts.map((t) => (/bảo lưu|bao luu|tạm thời/i.test(t) ? [1, 0] : [0, 1])),
  });
  assert.equal(hybrid[0].id, "leave-of-absence");
  assert.ok(hybrid[0].url.startsWith("https://media.uneti.edu.vn"));
});

test("Golden Suite 7 - Verifier thông minh (cho phép hiệu số hợp lệ, chặn ảo giác GPA)", () => {
  assert.equal(
    verifyAcademicNumbers("1. Điểm GPA là 2.85.\n2. Bạn thiếu 0.35 điểm nữa để đạt 3.20.", {
      facts: ["GPA: 2.85", "Mục tiêu GPA: 3.20"],
    }).ok,
    true
  );
  assert.equal(
    verifyAcademicNumbers("Hôm nay bạn học lúc 07:00 tiết 1.", {
      facts: ["2026-11-12: Học Lập trình web (07:00 - 08:35, phòng HA8-301)."],
    }).ok,
    true
  );
  assert.equal(
    verifyAcademicNumbers("Theo Điều 25 QĐ 832, học lại vượt quá 5% bị hạ bậc.", {
      facts: ["Điều 25: vượt quá 5% tổng tín chỉ."],
    }).ok,
    true
  );
  assert.equal(
    verifyAcademicNumbers("GPA hiện tại của bạn là 3.85.", {
      facts: ["GPA: 2.85"],
    }).ok,
    false
  );
  assert.equal(
    verifyAcademicNumbers("GPA mô phỏng tăng lên 9.99.", {
      facts: ["GPA: 2.85"],
    }).ok,
    false
  );
});

test("Golden Suite 8 - Bảo mật, Quyền riêng tư, Memory Isolation & Read-only Tools", async () => {
  assert.throws(
    () => validateAiQuestion({ message: "api_key=sk-1234567890abcdef1234", shareData: true }),
    /đăng nhập/
  );
  assert.throws(
    () => validateAiQuestion({ message: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", shareData: true }),
    /đăng nhập/
  );
  assert.throws(() => validateAiQuestion({ message: "", shareData: true }));
  assert.throws(() => validateAiQuestion({ message: "hi", shareData: true, admin: true }));

  memoryManager.clear();
  memoryManager.recordTurn("sv_A", 1, "Q1", "A1", { intent: "academic", course: "cs01" });
  memoryManager.recordTurn("sv_B", 2, "Q2", "A2", { intent: "schedule" });
  assert.equal(memoryManager.get("sv_A", 1).entities.activeCourse, "cs01");
  assert.equal(memoryManager.get("sv_B", 2).entities.activeCourse, null);
  memoryManager.clearAllExcept("sv_B", 2);
  assert.equal(memoryManager.get("sv_A", 1).history.length, 0);
  assert.equal(memoryManager.get("sv_B", 2).history.length, 2);
  memoryManager.clear();

  const registry = makeRegistry();
  assert.equal(registry.isAllowed("exec"), false);
  assert.equal(registry.isAllowed("write_file"), false);
  await assert.rejects(() => registry.execute("exec", { cmd: "ls" }), /not recognized/);
  assert.equal(TOOL_DEFINITIONS.length, 10);
  assert.ok(
    TOOL_DEFINITIONS.every((t) => !/write|delete|exec|shell|update/i.test(t.name))
  );
  assert.ok(Array.isArray(formatToolResultToFacts(await registry.execute("get_academic_summary"))));
});

test("Golden Suite 9 - Audit regressions: schedule cache boundaries, trend null/order, retaken courses, trailing-zero GPA", async () => {
  const registry = makeRegistry({
    loadSchedule: async (wk) =>
      wk === "2026-11-09"
        ? { updated_at: Date.now(), data: syntheticSchedule }
        : null,
  });
  const nextWeek = await registry.execute("get_schedule", {
    from: "2026-11-16",
    to: "2026-11-22",
  });
  assert.equal(nextWeek.cacheAvailable, false);
  assert.deepEqual(nextWeek.missingWeeks, ["2026-11-16"]);

  const retakeSubjects = [
    {
      courseId: "alg01",
      subjectName: "Đại số tuyến tính",
      credits: 3,
      finalScore: 3.0,
      letter: "F+",
      semester: "1 (2024-2025)",
    },
    {
      courseId: "alg01",
      subjectName: "Đại số tuyến tính",
      credits: 3,
      finalScore: 8.5,
      letter: "A",
      semester: "2 (2024-2025)",
    },
    {
      courseId: "net01",
      subjectName: "Mạng máy tính",
      credits: 3,
      isPending: true,
      semester: "1 (2025-2026)",
    },
  ];
  const trendRegistry = createToolRegistry({
    loadAcademic: async () => ({
      updated_at: Date.now(),
      stale: false,
      currentSemester: "1 (2025-2026)",
      summary: { accumulatedCredits: 6, cumGpa4: 3.5, debtCredits: 0 },
      subjects: retakeSubjects,
      semesterSummaries: {
        "1 (2025-2026)": { semGpa4: null, registeredCredits: 3 },
        "2 (2024-2025)": { semGpa4: 3.6, registeredCredits: 15 },
        "1 (2024-2025)": { semGpa4: 3.0, registeredCredits: 15 },
      },
    }),
    loadSchedule: async () => null,
    loadAllSchedules: async () => ({}),
    now: () => new Date("2026-11-12T09:00:00+07:00"),
  });

  const failedPending = await trendRegistry.execute("get_failed_or_pending_courses");
  assert.equal(failedPending.failed.length, 0);
  assert.equal(failedPending.pending.length, 1);

  const trend = await trendRegistry.execute("get_learning_trend");
  assert.equal(trend.trend, "improving");
  assert.equal(trend.semesters.length, 3);
  assert.equal(trend.semesters[0].semester, "1 (2025-2026)");
  assert.equal(trend.semesters[0].gpa, null);
  assert.equal(trend.semesters[1].semester, "2 (2024-2025)");
  assert.equal(trend.semesters[2].semester, "1 (2024-2025)");

  assert.equal(
    verifyAcademicNumbers("GPA hiện tại của bạn là 3.50.", {
      facts: ["GPA: 2.85"],
    }).ok,
    false
  );
  assert.equal(
    verifyAcademicNumbers("Học lực Khá yêu cầu từ 2.50 trở lên; hiện tại bạn đạt 2.85.", {
      facts: ["GPA: 2.85"],
    }).ok,
    true
  );

  const multiSim = await registry.execute("simulate_gpa", {
    scope: "multi_course",
    courses: [
      { courseQuery: "Cơ sở dữ liệu", letterGrade: "B+" },
      { courseQuery: "Giải tích 1", letterGrade: "B+" },
    ],
  });
  assert.equal(multiSim.scope, "multi_course");
  assert.equal(multiSim.items.length, 2);
  assert.equal(multiSim.creditsAdded, 0);
  assert.equal(multiSim.projectedGpa, "3.67");
  assert.equal(
    verifyAcademicNumbers(
      "Khi cải thiện cả 2 môn lên B+ (3.5), tổng tín chỉ tính GPA vẫn là 9 tín chỉ (không cộng thêm) và GPA tăng từ 2.17 lên 3.67 (tăng 1.50).",
      {
        facts: formatToolResultToFacts(multiSim),
        toolResultsText: [JSON.stringify(multiSim)],
      }
    ).ok,
    true
  );
});

test("curriculum projection only adds credits not already earned", async () => {
  const passed = { courseId: "improve", subjectName: "Passed course", credits: 3,
    finalScore: 6, letter: "C", semester: "1 (2025-2026)" };
  const pending = (courseId, credits = 3) => ({ courseId, subjectName: courseId,
    credits, isPending: true, semester: "2 (2025-2026)" });
  for (const [label, subjects, remaining, studying] of [
    ["improvement", [passed, pending("improve")], 30, 3],
    ["first attempt", [pending("new")], 27, 3],
    ["failed retake", [{ ...passed, courseId: "failed", finalScore: 2, letter: "F" }, pending("failed")], 27, 3],
    ["mixed", [passed, pending("improve"), pending("new"), pending("new"), { ...pending("pe", 2), excludedFromGpa: true }], 27, 6],
    ["no pending", [passed], 30, 0],
  ]) {
    const registry = makeRegistry({ loadAcademic: async () => ({
      subjects, summary: { accumulatedCredits: 100 },
      curriculum: { totalRequiredCredits: 130, totalProgramCredits: 130,
        courses: [{ courseId: "new", courseName: "new", credits: 3, isGpa: true }] },
    }) });
    const result = await registry.execute("get_curriculum_progress");
    assert.equal(result.remainingCredits, 30, label);
    assert.equal(result.inProgressGpaCredits, studying, label);
    assert.equal(result.remainingAfterCurrentSemester, remaining, label);
  }
});
