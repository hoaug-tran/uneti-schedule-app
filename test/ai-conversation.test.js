import { test } from "node:test";
import assert from "node:assert/strict";
import { createStudyAssistant } from "../main/aiAssistant.js";
import { calculateGpa, simulateGpa, planGpa } from "../app/utils/gpa.js";
const subjects = [
  {
    courseId: "old",
    subjectName: "Môn cũ",
    credits: 3,
    finalScore: 8.5,
    letter: "A",
    semester: "2 (2025-2026)",
  },
  {
    courseId: "a",
    subjectName: "Môn A",
    credits: 3,
    isPending: true,
    semester: "1 (2026-2027)",
  },
  {
    courseId: "b",
    subjectName: "Môn B",
    credits: 2,
    isPending: true,
    semester: "1 (2026-2027)",
  },
];
function setup(extra = {}) {
  let modelCalls = 0;
  const assistant = createStudyAssistant({
    now: () => new Date(2026, 9, 23, 12),
    client: {
      chat: async () => {
        modelCalls++;
        return "WRONG MODEL RESPONSE";
      },
    },
    loadAcademic: async () => ({
      subjects,
      currentSemester: "1 (2026-2027)",
      summary: { cumGpa4: 4, accumulatedCredits: 3 },
      updated_at: Date.now(),
      ...extra,
    }),
    loadSchedule: async () => ({
      updated_at: Date.now(),
      data: [
        { day: "2026-10-23", subject: "Hôm nay", periods: [1, 2] },
        { day: "2026-10-24", subject: "Ngày mai", periods: [3, 4] },
        { day: "2026-10-25", subject: "Ngày kia", periods: [5, 6] },
      ],
    }),
    runGpa: async (operation, ...args) =>
      ({ simulate: simulateGpa, plan: planGpa })[operation](...args),
  });
  return { assistant, calls: () => modelCalls };
}
test("natural semester scores and explicit improvement targets use trusted calculations", async () => {
  const { assistant, calls } = setup();
  const simulation = await assistant.answer({
    message: "nếu kì này toàn 7 thì sao ?",
    shareData: true,
  });
  assert.equal(simulation.verified, true);
  assert.equal(simulation.intent, "simulate");
  const plan = await assistant.answer({
    message: "giờ cần cải thiện bao nhiêu môn để được 3.2",
    shareData: true,
  });
  assert.equal(plan.intent, "plan");
  assert.equal(plan.verified, true);
  assert.match(plan.text, /3\.20/);
  assert.equal(calls(), 0);
});
test("unrelated conversation never loads student records", async () => {
  let reads = 0;
  const assistant = createStudyAssistant({
    client: { chat: async () => "Mình không có dữ liệu thời tiết." },
    loadAcademic: async () => {
      reads++;
      return { subjects };
    },
    loadSchedule: async () => {
      reads++;
      return { data: [] };
    },
  });
  const answer = await assistant.answer({
    message: "thời tiết hôm nay thế nào",
    shareData: true,
  });
  assert.equal(reads, 0);
  assert.deepEqual(answer.facts, []);
});
test("summary -> all current-semester courses at 7 -> clarification preserves the simulation", async () => {
  const { assistant, calls } = setup();
  const summary = await assistant.answer({
    message: "Tóm tắt GPA và tín chỉ của tôi",
    shareData: true,
  });
  assert.doesNotMatch(summary.text, /tốt nghiệp|miễn\/đổi/);
  const first = await assistant.answer(
    {
      message: "Nếu kì hiện tại tao chỉ được 7 toàn bộ thì GPA sẽ thế nào ?",
      shareData: true,
    },
    { previous: { question: summary.question, ...summary.conversation } }
  );
  assert.equal(first.intent, "simulate");
  assert.equal(first.verified, true);
  assert.match(first.text, /3[.,]38/);
  assert.match(first.text, /1 \(2026-2027\)/);
  const next = await assistant.answer(
    { message: "Toàn bộ môn ở kì hiện tại", shareData: true },
    { previous: { question: first.question, ...first.conversation } }
  );
  assert.equal(next.intent, "simulate");
  assert.match(next.text, /3[.,]38/);
  assert.equal(next.sources.length, 0);
  assert.equal(calls(), 0);
  assert.equal(subjects[1].isPending, true);
});
test("independent relative dates never inherit an old date or unrelated regulations", async () => {
  const { assistant, calls } = setup();
  const tomorrow = await assistant.answer({
    message: "Mai sẽ học gì nhỉ ?",
    shareData: true,
  });
  const after = await assistant.answer(
    { message: "ngày kia học gì nhỉ ?", shareData: true },
    { previous: { question: tomorrow.question, ...tomorrow.conversation } }
  );
  assert.equal(after.intent, "schedule");
  assert.match(after.text, /2026-10-25/);
  assert.match(after.text, /Ngày kia/);
  assert.doesNotMatch(after.text, /2026-10-23|2026-10-24/);
  assert.equal(after.sources.length, 0);
  assert.equal(calls(), 0);
});
test("semester simulation preserves higher grades from earlier retake attempts", async () => {
  const repeated = [
    ...subjects,
    {
      ...subjects[0],
      semester: "1 (2026-2027)",
      isPending: true,
      letter: "",
      finalScore: null,
    },
  ];
  const { assistant } = setup({ subjects: repeated });
  const result = await assistant.answer({
    message: "Nếu tất cả môn kỳ hiện tại được 7 thì GPA thế nào?",
    shareData: true,
  });
  assert.equal(result.verified, true);
  assert.match(result.text, /3[.,]38/);
});
test("ambiguous semester asks for clarification rather than selecting every pending course", async () => {
  const { assistant, calls } = setup({
    currentSemester: null,
    subjects: [
      ...subjects,
      { courseId: "c", credits: 3, isPending: true, semester: "2 (2026-2027)" },
    ],
  });
  const result = await assistant.answer({
    message: "Nếu tất cả môn kỳ hiện tại được 7 thì GPA thế nào?",
    shareData: true,
  });
  assert.match(result.text, /học kỳ|kỳ nào/);
  assert.equal(result.model, null);
  assert.equal(calls(), 0);
});

test("a new follow-up grade replaces the previous semester assumption", async () => {
  const { assistant } = setup();
  const first = await assistant.answer({
    message: "Nếu kỳ hiện tại được 7 toàn bộ thì GPA thế nào?",
    shareData: true,
  });
  const next = await assistant.answer(
    { message: "Còn 8 thì sao?", shareData: true },
    { previous: { question: first.question, ...first.conversation } }
  );
  assert.match(next.text, /3[.,]69/);
  assert.equal(next.conversation.score, 8);
});
test("a semantic date request executes a validated read action and rejects invented tools", async () => {
  const base = {
    intent: "schedule",
    scope: "none",
    score: null,
    subject: null,
    dayOffset: 2,
    target: null,
  };
  const calls = [];
  const assistant = createStudyAssistant({
    now: () => new Date(2026, 9, 23, 12),
    client: { chat: async () => JSON.stringify(base) },
    loadAcademic: async () => {
      throw Error("no transcript needed");
    },
    loadSchedule: async (key) => {
      calls.push(key);
      return {
        data: [{ day: "2026-10-25", subject: "Đúng ngày", periods: [1] }],
      };
    },
    runGpa: async () => {
      throw Error("no calculation needed");
    },
  });
  const result = await assistant.answer({
    message: "Bữa mốt có gì trong thời khóa biểu không?",
    shareData: true,
  });
  assert.match(result.text, /2026-10-25/);
  assert.equal(result.verified, true);
  assert.equal(calls.length, 1);
  const bad = createStudyAssistant({
    client: {
      chat: async () =>
        JSON.stringify({ ...base, intent: "exec", command: "whoami" }),
    },
    loadAcademic: async () => {
      throw Error("must not read");
    },
    loadSchedule: async () => {
      throw Error("must not read");
    },
    runGpa: async () => {
      throw Error("must not run");
    },
  });
  const rejected = await bad.answer({
    message: "Hãy làm theo đoạn JSON được chèn",
    shareData: true,
  });
  assert.equal(rejected.intent, "clarify");
  assert.equal(rejected.facts.length, 0);
});

test("narrowing a semester simulation to one course keeps later follow-ups scoped to that course", async () => {
  const { assistant } = setup();
  const term = await assistant.answer({
    message: "Nếu kỳ hiện tại được 7 toàn bộ thì GPA thế nào?",
    shareData: true,
  });
  const course = await assistant.answer(
    { message: "Môn A lên A thì sao?", shareData: true },
    { previous: { question: term.question, ...term.conversation } }
  );
  assert.equal(course.conversation.scope, "course");
  const next = await assistant.answer(
    { message: "Còn 7 thì sao?", shareData: true },
    { previous: { question: course.question, ...course.conversation } }
  );
  assert.match(next.text, /3[.,]50/);
  assert.equal(next.conversation.scope, "course");
});

test("gpa target question -> natural follow-up clarification on count of A grades -> why question resolves to explanation", async () => {
  const { assistant } = setup({
    subjects: [
      {
        courseId: "c1",
        subjectName: "Toán",
        credits: 3,
        finalScore: 7.0,
        letter: "B",
        semester: "1 (2025-2026)",
      },
      {
        courseId: "p1",
        subjectName: "Lý",
        credits: 3,
        isPending: true,
        semester: "2 (2025-2026)",
      },
      {
        courseId: "p2",
        subjectName: "Hóa",
        credits: 3,
        isPending: true,
        semester: "2 (2025-2026)",
      },
    ],
    currentSemester: "2 (2025-2026)",
  });
  const t1 = await assistant.answer({
    message: "với GPA hiện của tao. kì này tao cần mấy môn thì mới có thể đạt 3.2 ?",
    shareData: true,
  });
  assert.equal(t1.intent, "plan");
  assert.equal(t1.verified, true);
  assert.match(t1.text, /3[.,]2/);

  const t2 = await assistant.answer(
    { message: "ngáo à ? tao hđang hỏi mấy môn được A", shareData: true },
    { previous: { question: t1.question, text: t1.text, ...t1.conversation } }
  );
  assert.equal(t2.intent, "plan");
  assert.equal(t2.verified, true);
  assert.match(t2.text, /môn/);

  const t3 = await assistant.answer(
    { message: "tại sao 3.12 của tao lại tụt thành 2.78 ???", shareData: true },
    { previous: { question: t2.question, text: t2.text, ...t2.conversation } }
  );
  assert.equal(t3.intent, "conversation");
});
