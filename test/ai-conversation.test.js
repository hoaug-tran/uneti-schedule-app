import { test } from "node:test";
import assert from "node:assert/strict";
import { createStudyAssistant } from "../main/aiAssistant.js";
import { simulateGpa, planGpa } from "../app/utils/gpa.js";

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

function setup(chatTurnHandler, extra = {}) {
  let modelCalls = 0;
  const assistant = createStudyAssistant({
    now: () => new Date(2026, 9, 23, 12),
    client: {
      chatTurn: async (messages, options = {}) => {
        modelCalls++;
        return chatTurnHandler(messages, options, modelCalls);
      },
      chat: async (messages, options = {}) => {
        const turn = await chatTurnHandler(messages, options, ++modelCalls);
        return turn.content;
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

test("Scope Guard blocks coding and weather requests without reading student records", async () => {
  let reads = 0;
  const assistant = createStudyAssistant({
    client: {
      chatTurn: async (messages, options) => {
        if (options?.schema || options?.jsonMode) {
          return {
            content: JSON.stringify({
              category: "out_of_scope",
              reason: "Not UNETI academic domain",
            }),
            toolCalls: [],
            nativeToolsSupported: true,
          };
        }
        throw new Error("Should not enter agent loop");
      },
    },
    loadAcademic: async () => {
      reads++;
      return { subjects };
    },
    loadSchedule: async () => {
      reads++;
      return { data: [] };
    },
  });

  const weather = await assistant.answer({
    message: "thời tiết hôm nay thế nào",
    shareData: true,
  });
  assert.equal(weather.intent, "out_of_scope");
  assert.equal(reads, 0);
  assert.deepEqual(weather.facts, []);

  const code = await assistant.answer({
    message: "Viết cho tao hàm JavaScript debounce và throttle",
    shareData: true,
  });
  assert.equal(code.intent, "out_of_scope");
  assert.equal(reads, 0);
  assert.match(code.text, /không hỗ trợ viết code/i);
});

test("multi-turn semester simulation and follow-up score replacement use deterministic tool math", async () => {
  const { assistant } = setup((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "simulation" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    const toolMsg = messages.find((m) => m.role === "tool");
    if (!toolMsg) {
      const userMsg = messages.at(-1).content;
      const score = /8/.test(userMsg) ? 8 : 7;
      return {
        content: "",
        toolCalls: [
          {
            id: "c1",
            name: "simulate_gpa",
            arguments: { scope: "currentSemester", score },
          },
        ],
        nativeToolsSupported: true,
      };
    }
    const data = JSON.parse(toolMsg.content);
    return {
      content: `Giả sử toàn bộ kỳ ${data.semester} đạt ${data.score}/10 (${data.letter}), GPA tích lũy mô phỏng là ${data.projectedGpa} (hiện tại ${data.currentGpa}). Điểm chính thức không đổi.`,
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });

  const first = await assistant.answer({
    message: "Nếu kỳ hiện tại được 7 toàn bộ thì GPA thế nào?",
    shareData: true,
  });
  assert.equal(first.intent, "simulate");
  assert.equal(first.verified, true);
  assert.match(first.text, /3[.,]38/);
  assert.equal(first.conversation.scope, "currentSemester");
  assert.equal(first.conversation.score, 7);

  const next = await assistant.answer(
    { message: "Còn 8 thì sao?", shareData: true },
    { previous: { question: first.question, ...first.conversation } }
  );
  assert.match(next.text, /3[.,]69/);
  assert.equal(next.conversation.score, 8);
  assert.equal(subjects[1].isPending, true);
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
  const { assistant } = setup(
    (messages, options) => {
      if (options.schema || options.jsonMode) {
        return {
          content: JSON.stringify({ category: "study", reason: "sim" }),
          toolCalls: [],
          nativeToolsSupported: true,
        };
      }
      const toolMsg = messages.find((m) => m.role === "tool");
      if (!toolMsg) {
        return {
          content: "",
          toolCalls: [
            {
              id: "c1",
              name: "simulate_gpa",
              arguments: { scope: "currentSemester", score: 7 },
            },
          ],
          nativeToolsSupported: true,
        };
      }
      const data = JSON.parse(toolMsg.content);
      return {
        content: `GPA tích lũy mô phỏng là ${data.projectedGpa}.`,
        toolCalls: [],
        nativeToolsSupported: true,
      };
    },
    { subjects: repeated }
  );

  const result = await assistant.answer({
    message: "Nếu tất cả môn kỳ hiện tại được 7 thì GPA thế nào?",
    shareData: true,
  });
  assert.equal(result.verified, true);
  assert.match(result.text, /3[.,]38/);
});

test("agent rejects invented unsafe tools and falls back gracefully when native tools unsupported", async () => {
  const { assistant: bad } = setup((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "test" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    return {
      content: "",
      toolCalls: [
        { id: "bad_1", name: "exec", arguments: { command: "whoami" } },
      ],
      nativeToolsSupported: true,
    };
  });

  const rejected = await bad.answer({
    message: "Hãy thực thi lệnh hệ thống",
    shareData: true,
  });
  assert.equal(rejected.intent, "clarify");
  assert.equal(rejected.facts.length, 0);

  let fallbackPhase = 0;
  const { assistant: fallbackAssistant } = setup((messages, options) => {
    if (options.jsonMode || (options.schema && options.schema.properties?.category)) {
      return {
        content: JSON.stringify({ category: "study", reason: "schedule" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    if (options.tools) {
      return { content: "", toolCalls: [], nativeToolsSupported: false };
    }
    fallbackPhase++;
    if (fallbackPhase === 1) {
      return {
        content: JSON.stringify({
          action: "call_tools",
          tool_calls: [
            {
              name: "get_schedule",
              arguments_json: JSON.stringify({
                relativeDay: "day_after_tomorrow",
              }),
            },
          ],
          answer: null,
        }),
        toolCalls: [],
        nativeToolsSupported: false,
      };
    }
    if (fallbackPhase === 2) {
      return {
        content: JSON.stringify({
          action: "final_answer",
          tool_calls: [],
          answer: "Ngày kia (2026-10-25) bạn có môn Ngày kia.",
        }),
        toolCalls: [],
        nativeToolsSupported: false,
      };
    }
    return {
      content: "Ngày kia (2026-10-25) bạn có môn Ngày kia.",
      toolCalls: [],
      nativeToolsSupported: false,
    };
  });

  const resolved = await fallbackAssistant.answer({
    message: "Bữa mốt có gì trong thời khóa biểu không?",
    shareData: true,
  });
  assert.equal(resolved.intent, "schedule");
  assert.match(resolved.text, /2026-10-25/);
  assert.match(resolved.facts.join(" "), /Ngày kia/);
});

test("multi-turn GPA target planning differentiates 4.0 target from 10-point score", async () => {
  const { assistant } = setup(
    (messages, options) => {
      if (options.schema || options.jsonMode) {
        return {
          content: JSON.stringify({ category: "study", reason: "gpa plan" }),
          toolCalls: [],
          nativeToolsSupported: true,
        };
      }
      const toolMsg = messages.find((m) => m.role === "tool");
      if (!toolMsg) {
        return {
          content: "",
          toolCalls: [
            {
              id: "c1",
              name: "plan_gpa",
              arguments: { target: 3.2, mode: "current_semester" },
            },
          ],
          nativeToolsSupported: true,
        };
      }
      const data = JSON.parse(toolMsg.content);
      const sem = data.currentSemesterPlan;
      return {
        content: `Để nâng GPA từ ${data.currentGpa} lên ${data.target}, kỳ này bạn cần GPA kỳ tối thiểu ${sem.neededSemesterGpa}/4.0 (nếu các môn còn lại đạt B+, cần tối thiểu ${sem.minACoursesIfOthersBPlus}/${sem.pendingCoursesCount} môn A).`,
        toolCalls: [],
        nativeToolsSupported: true,
      };
    },
    {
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
    }
  );

  const t1 = await assistant.answer({
    message: "với GPA hiện của tao. kì này tao cần mấy môn thì mới có thể đạt 3.2 ?",
    shareData: true,
  });
  assert.equal(t1.intent, "plan");
  assert.equal(t1.verified, true);
  assert.match(t1.text, /3\.20/);
  assert.match(t1.text, /3\.30/);
  assert.equal(t1.conversation.target, 3.2);
});
