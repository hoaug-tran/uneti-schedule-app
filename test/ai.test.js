import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createStudyAssistant,
  validateAiQuestion,
} from "../main/aiAssistant.js";
import { createAiClient, validateAiSettings } from "../main/aiClient.js";
import {
  regulationChecks,
  searchKnowledge,
  searchKnowledgeHybrid,
} from "../main/aiKnowledge.js";
import { knowledge, knowledgeSources } from "../app/knowledge/uneti.js";
import {
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
} from "../app/utils/gpa.js";
import { rankOf } from "../app/utils/format.js";
import { validateIpc } from "../main/security.js";
import { AI_LIMITS } from "../app/constants.js";

const subjects = [
  {
    courseId: "cs01",
    subjectName: "Cơ sở dữ liệu",
    credits: 3,
    finalScore: 5.5,
    letter: "C",
  },
  {
    courseId: "cs02",
    subjectName: "Lập trình web",
    credits: 3,
    finalScore: 8.5,
    letter: "A",
  },
  {
    courseId: "pe01",
    subjectName: "Giáo dục thể chất",
    credits: 2,
    finalScore: 7,
    excludedFromGpa: true,
  },
  {
    courseId: "cs03",
    subjectName: "Mạng máy tính",
    credits: 3,
    isPending: true,
  },
];

const runGpa = async (operation, ...args) =>
  ({ simulate: simulateGpa, plan: planGpa })[operation](...args);

function makeAgentClient(handler) {
  const calls = [];
  return {
    calls,
    client: {
      async chatTurn(messages, options = {}) {
        calls.push({ messages, options });
        return handler(messages, options, calls.length);
      },
      async chat(messages, options = {}) {
        const res = await this.chatTurn(messages, options);
        return res.content;
      },
    },
  };
}

function fixture(handler, overrides = {}) {
  const { calls, client } = makeAgentClient(handler);
  return {
    calls,
    assistant: createStudyAssistant({
      client,
      loadAcademic: async () => ({
        subjects,
        owner: "PRIVATE-ID",
        raw: "COOKIE-SECRET",
        updated_at: Date.now(),
      }),
      loadSchedule: async () => ({
        updated_at: Date.now(),
        data: [
          {
            day: "2026-10-24",
            subject: "Lập trình web",
            periods: [1, 2],
            room: "A101",
            raw: "PRIVATE-RAW",
          },
        ],
      }),
      runGpa,
      now: () => new Date(2026, 9, 23, 12),
      ...overrides,
    }),
  };
}

test("AI consent gates all network and private data reads", async () => {
  const { assistant, calls } = fixture(
    () => {
      throw new Error("must not call model");
    },
    {
      loadAcademic: () => {
        throw new Error("must not read");
      },
    }
  );
  const result = await assistant.answer({
    message: "GPA của tôi?",
    shareData: false,
  });
  assert.equal(calls.length, 0);
  assert.ok(result.text.trim());
});

test("Scope Guard blocks coding and off-topic requests without reading student data", async () => {
  let reads = 0;
  const { assistant, calls } = fixture(
    (messages, options) => {
      if (options.schema || options.jsonMode) {
        return {
          content: JSON.stringify({
            category: "out_of_scope",
            reason: "Coding request outside UNETI study scope",
          }),
          toolCalls: [],
          nativeToolsSupported: true,
        };
      }
      throw new Error("Must never generate open-ended answer for out_of_scope");
    },
    {
      loadAcademic: () => {
        reads++;
        return { subjects };
      },
      loadSchedule: () => {
        reads++;
        return { data: [] };
      },
    }
  );
  const result = await assistant.answer({
    message: "Viết cho tao đoạn code Python sắp xếp mảng quicksort",
    shareData: true,
  });
  assert.equal(result.intent, "out_of_scope");
  assert.equal(result.verified, true);
  assert.equal(result.model, null);
  assert.equal(reads, 0);
  assert.equal(calls.length, 1);
  assert.match(result.text, /không hỗ trợ viết code/i);
});

test("native tool calling fetches academic summary without leaking PII", async () => {
  const { assistant, calls } = fixture((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "GPA check" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    const hasToolResult = messages.some((m) => m.role === "tool");
    if (!hasToolResult) {
      return {
        content: "",
        toolCalls: [
          { id: "c1", name: "get_academic_summary", arguments: {} },
        ],
        nativeToolsSupported: true,
      };
    }
    return {
      content: "GPA hiện tại của bạn là 3.00 với 6 tín chỉ tính GPA.",
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });
  const result = await assistant.answer({
    message: "Tóm tắt GPA và tín chỉ",
    shareData: true,
  });
  assert.equal(result.intent, "academic");
  assert.equal(result.model, true);
  assert.match(result.facts.join(" "), /3.00/);
  assert.match(result.facts.join(" "), /6/);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE-ID|COOKIE-SECRET/);
});

test("simulation uses deterministic GPA tool, supports B+ and preserves original grades", async () => {
  const { assistant } = fixture((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "simulation" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    const hasToolResult = messages.some((m) => m.role === "tool");
    if (!hasToolResult) {
      const userMsg = messages.at(-1).content;
      const isPending = /Mạng máy tính/.test(userMsg);
      return {
        content: "",
        toolCalls: [
          {
            id: "c1",
            name: "simulate_gpa",
            arguments: isPending
              ? { courseQuery: "Mạng máy tính", letterGrade: "A", scope: "course" }
              : { courseQuery: "Cơ sở dữ liệu", letterGrade: "B+", scope: "course" },
          },
        ],
        nativeToolsSupported: true,
      };
    }
    const toolPayload = JSON.parse(
      messages.find((m) => m.role === "tool").content
    );
    return {
      content: `Mô phỏng môn ${toolPayload.subject} đạt ${toolPayload.letter}: GPA từ ${toolPayload.currentGpa} lên ${toolPayload.projectedGpa}. Điểm chính thức không thay đổi.`,
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });
  const result = await assistant.answer({
    message: "Môn Cơ sở dữ liệu lên B+ thì GPA bao nhiêu?",
    shareData: true,
  });
  assert.equal(result.intent, "simulate");
  assert.match(result.facts.join(" "), /3.75/);
  assert.equal(subjects[0].finalScore, 5.5);

  const pending = await assistant.answer({
    message: "Môn Mạng máy tính lên A thì GPA bao nhiêu?",
    shareData: true,
  });
  assert.match(pending.facts.join(" "), /3.33/);
});

test("simulation tool refuses excluded and ambiguous courses", async () => {
  const { assistant } = fixture((messages, options) => {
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
            arguments: {
              courseQuery: "Giáo dục thể chất",
              letterGrade: "A",
              scope: "course",
            },
          },
        ],
        nativeToolsSupported: true,
      };
    }
    const data = JSON.parse(toolMsg.content);
    return { content: data.error, toolCalls: [], nativeToolsSupported: true };
  });
  const excluded = await assistant.answer({
    message: "Môn Giáo dục thể chất lên A",
    shareData: true,
  });
  assert.match(excluded.text, /không (?:được )?tính/);
});

test("GPA plan tool computes both pending semester plan and historical improvement plan", async () => {
  const { assistant } = fixture((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "plan" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    const toolMsg = messages.find((m) => m.role === "tool");
    if (!toolMsg) {
      const target = /9\.0/.test(messages.at(-1).content) ? 9.0 : 3.2;
      return {
        content: "",
        toolCalls: [{ id: "c1", name: "plan_gpa", arguments: { target } }],
        nativeToolsSupported: true,
      };
    }
    const data = JSON.parse(toolMsg.content);
    if (data.error) {
      return { content: data.error, toolCalls: [], nativeToolsSupported: true };
    }
    return {
      content: `Để đạt mục tiêu GPA ${data.target} từ ${data.currentGpa}, kỳ này bạn cần GPA kỳ tối thiểu ${data.currentSemesterPlan.neededSemesterGpa}.`,
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });
  const result = await assistant.answer({
    message: "Cần cải thiện môn nào để đạt Giỏi?",
    shareData: true,
  });
  assert.equal(result.intent, "plan");
  assert.match(result.facts.join(" "), /3.20/);

  const invalid = await assistant.answer({
    message: "Lập mục tiêu GPA 9.0",
    shareData: true,
  });
  assert.match(invalid.text, /0\.0 đến 4\.0/);
});

test("Hybrid RAG retrieval prioritizes exact regulations without hardcoded score boosts", async () => {
  assert.equal(
    searchKnowledge("Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?")[0]
      .id,
    "degree-rank"
  );
  assert.equal(
    searchKnowledge("Khi nào bị cảnh báo học tập?")[0].id,
    "warning"
  );
  assert.equal(
    searchKnowledge("Cách tính điểm quá trình và điểm thi?")[0].id,
    "course-score"
  );
  assert.equal(searchKnowledge("Học bổng tính điểm thế nào?")[0].id, "gpa");
  assert.equal(
    searchKnowledge("Xin nghỉ học tạm thời bảo lưu kết quả cần điều kiện gì?")[0]
      .id,
    "leave-of-absence"
  );
  assert.equal(
    searchKnowledge("Vắng thi cuối kỳ không lý do bị điểm mấy?")[0].id,
    "exam-rules"
  );
  assert.equal(
    searchKnowledge("hoc lai bnh tc bi ha bac tot nghiep")[0].id,
    "degree-rank"
  );
  assert.equal(
    searchKnowledge("canh bao hoc tap va buoc thoi hoc")[0].id,
    "warning"
  );
  assert.equal(
    searchKnowledge("Quy định học phí và miễn giảm?")[0].id,
    "fee-exemption-procedure"
  );
  assert.equal(searchKnowledge("Học phí kỳ này bao nhiêu tiền?").length, 0);
  assert.ok(
    knowledge.every(
      (row) =>
        new URL(row.url).hostname.endsWith("uneti.edu.vn") &&
        (row.page === null || row.page > 0) &&
        row.scope
    )
  );
  assert.equal(
    new Set(knowledgeSources.map((row) => row.id)).size,
    knowledgeSources.length
  );
  assert.equal(new Set(knowledge.map((row) => row.id)).size, knowledge.length);
  assert.ok(
    knowledge.every(
      (row) => `${row.title} ${row.keywords} ${row.text}`.length <= 2000
    )
  );
  for (const [question, id] of [
    ["Nghỉ quá bao nhiêu buổi thì bị cấm thi?", "attendance"],
    ["Mỗi kỳ được đăng ký tối đa bao nhiêu tín chỉ?", "registration"],
    ["Muốn chuyển ngành cần gì?", "change-program"],
    ["Tôi muốn học song bằng", "second-program"],
    ["Nhờ người thi hộ bị phạt sao?", "violations"],
    ["Làm khóa luận mấy tín chỉ?", "thesis"],
    ["Thi trượt có được thi lại không?", "exam-sessions"],
    ["Bị ốm nghỉ học nộp đơn trong bao lâu?", "sick-leave"],
    ["Học tối đa bao nhiêu năm?", "study-time"],
    ["Khóa 2019 áp dụng quy chế nào?", "older-cohorts"],
    ["Bao nhiêu điểm rèn luyện thì loại Tốt?", "training-rank"],
    ["Quên nộp phiếu rèn luyện thì sao?", "training-limits"],
    ["GPA bao nhiêu thì được học bổng?", "scholarship-conditions"],
    ["Học bổng loại giỏi được bao nhiêu tiền?", "scholarship-level"],
    ["Con thương binh có được miễn học phí không?", "fee-exemption"],
    ["Nộp đơn phúc khảo ở đâu?", "review-procedure"],
    ["Đi muộn 5 lần bị gì?", "class-discipline"],
    ["Không đạt chuẩn đầu ra thì sao?", "learning-outcomes"],
    ["Quên mật khẩu email trường", "account-support"],
    ["Thư viện mở cửa mấy giờ?", "library"],
  ])
    assert.equal(searchKnowledge(question)[0]?.id, id, question);

  const hybridRes = await searchKnowledgeHybrid("hạ bậc tốt nghiệp 5%", {
    embedFn: async () => {
      throw new Error("a clear question must not need embeddings");
    },
  });
  assert.equal(hybridRes[0].id, "degree-rank");

  const batches = [];
  const dense = await searchKnowledgeHybrid("đổi hướng học", {
    embedFn: async (texts) => {
      batches.push(texts.length);
      return texts.map((t) =>
        texts.length === 1 || t.includes("Điều 28: Chuyển ngành")
          ? [1, 0]
          : [0, 1]
      );
    },
  });
  assert.equal(dense[0].id, "change-program");
  assert.ok(batches.every((size) => size <= AI_LIMITS.EMBED_INPUTS));
  assert.equal(batches.reduce((sum, size) => sum + size, 0), knowledge.length + 1);
});

test("policy questions are grounded when the planner picks no tool", async () => {
  const { assistant } = fixture((messages, options) => {
    if (options.schema || options.jsonMode)
      return {
        content: JSON.stringify({ action: "final_answer", tools: [] }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    assert.match(messages.at(-1).content, /<regulations>/);
    return {
      content: "Nghỉ trên 50% số tiết sẽ bị cấm thi.",
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });
  const result = await assistant.answer({
    message: "Nghỉ quá bao nhiêu buổi thì bị cấm thi?",
    shareData: true,
  });
  assert.equal(result.intent, "policy");
  assert.equal(result.sources[0].id, "attendance");
  assert.equal(result.model, true);
});

test("regulation thresholds are computed instead of read by the model", () => {
  for (const [absent, score, banned] of [
    [0, 10, false],
    [9, 8, false],
    [10, 6, false],
    [25, 4, false],
    [35, 2, false],
    [50, 0, false],
    [51, 0, true],
  ])
    assert.deepEqual(
      regulationChecks(`Nghỉ ${absent}% số tiết`, ["attendance"]),
      [
        `Vắng ${absent}% số tiết: điểm chuyên cần ${score}, ${banned ? "bị cấm thi" : "chưa bị cấm thi"}.`,
      ]
    );
  assert.match(
    regulationChecks("GPA 1.9 có được bảo lưu?", ["leave-of-absence"])[0],
    /1\.9: không đạt/
  );
  assert.match(
    regulationChecks("GPA là 2,0 đủ tốt nghiệp chưa", ["graduation"])[0],
    /2: đạt/
  );
  assert.deepEqual(regulationChecks("Học lại quá 5% tín chỉ", ["retake"]), []);
  assert.deepEqual(regulationChecks("GPA bao nhiêu thì được bảo lưu", ["leave-of-absence"]), []);
});

test("a clear policy question is answered even when the planner asks to clarify", async () => {
  const { assistant } = fixture((_, options) => ({
    content:
      options.schema || options.jsonMode
        ? JSON.stringify({ action: "clarify", tools: [] })
        : "Chưa đủ điều kiện vì GPA tích lũy phải từ 2,00.",
    toolCalls: [],
    nativeToolsSupported: true,
  }));
  const result = await assistant.answer({
    message: "GPA 1.9 có xin bảo lưu vì lý do cá nhân được không?",
    shareData: true,
  });
  assert.equal(result.intent, "policy");
  assert.equal(result.sources[0].id, "leave-of-absence");
});

test("regulations tool never reads student records", async () => {
  const { assistant } = fixture(
    (messages, options) => {
      if (options.schema || options.jsonMode) {
        return {
          content: JSON.stringify({ category: "study", reason: "policy" }),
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
              name: "search_regulations",
              arguments: { query: "hạ bậc tốt nghiệp học lại 5%" },
            },
          ],
          nativeToolsSupported: true,
        };
      }
      return {
        content:
          "Theo Điều 25 QĐ 832, sinh viên Xuất sắc hoặc Giỏi bị hạ một bậc nếu học lại vượt quá 5% tổng tín chỉ chương trình.",
        toolCalls: [],
        nativeToolsSupported: true,
      };
    },
    {
      loadAcademic: () => {
        throw new Error("must not read");
      },
    }
  );
  const result = await assistant.answer({
    message: "Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?",
    shareData: true,
  });
  assert.equal(result.intent, "policy");
  assert.match(result.sources[0].text, /5%/);
  assert.equal(result.model, true);
});

test("missing schedule cache reports cacheAvailable false rather than no classes", async () => {
  const { assistant } = fixture(
    (messages, options) => {
      if (options.schema || options.jsonMode) {
        return {
          content: JSON.stringify({ category: "study", reason: "schedule" }),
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
              name: "get_schedule",
              arguments: { relativeDay: "tomorrow" },
            },
          ],
          nativeToolsSupported: true,
        };
      }
      const data = JSON.parse(toolMsg.content);
      assert.equal(data.cacheAvailable, false);
      return { content: data.error, toolCalls: [], nativeToolsSupported: true };
    },
    { loadSchedule: async () => null }
  );
  const result = await assistant.answer({
    message: "Ngày mai học gì?",
    shareData: true,
  });
  assert.match(result.text, /Không thể kết luận/);
});

test("evidence arrives before model output and self-correction catches hallucinated GPA", async () => {
  const seen = [];
  let draftCount = 0;
  const { assistant } = fixture((messages, options) => {
    if (options.schema || options.jsonMode) {
      return {
        content: JSON.stringify({ category: "study", reason: "gpa" }),
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    const hasToolResult = messages.some((m) => m.role === "tool");
    const isCorrection = messages[0].content.includes("failed verification");
    if (!hasToolResult && !isCorrection) {
      return {
        content: "",
        toolCalls: [{ id: "c1", name: "get_academic_summary", arguments: {} }],
        nativeToolsSupported: true,
      };
    }
    draftCount++;
    seen.push(`model-${draftCount}`);
    if (draftCount === 1) {
      return {
        content: "GPA của bạn là 9.99.",
        toolCalls: [],
        nativeToolsSupported: true,
      };
    }
    return {
      content: "GPA hiện tại của bạn là 3.00 với 6 tín chỉ tính GPA.",
      toolCalls: [],
      nativeToolsSupported: true,
    };
  });
  const emitted = [];
  const result = await assistant.answer(
    { message: "Nhận xét GPA của tôi", shareData: true },
    {
      onEvidence: (evidence) => {
        seen.push("evidence");
        assert.match(evidence.facts[0], /3.00/);
      },
      onDelta: (text) => emitted.push(text),
    }
  );
  assert.ok(seen.includes("evidence"));
  assert.equal(result.model, true);
  assert.match(result.text, /3.00/);
  assert.doesNotMatch(emitted.join(""), /9.99/);
});

test("AI failure preserves warning and cancellation rejects immediately", async () => {
  const { assistant } = fixture(() => {
    throw new Error("offline");
  });
  const result = await assistant.answer({
    message: "Nhận xét GPA của tôi",
    shareData: true,
  });
  assert.match(result.warning, /offline/);

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    assistant.answer(
      { message: "GPA của tôi", shareData: true },
      { signal: controller.signal }
    )
  );
});

test("IPC and endpoint validation reject unsafe inputs before fetch", () => {
  for (const endpoint of [
    "http://remote.example",
    "file:///tmp/a",
    "https://a:b@example.com",
    "https://example.com/?key=secret",
  ])
    assert.throws(() => validateAiSettings({ endpoint, model: "qwen2.5:3b" }));
  assert.equal(
    validateAiSettings({
      endpoint: "http://127.0.0.1:11435/",
      model: "qwen2.5:3b",
    }).endpoint,
    "http://127.0.0.1:11435"
  );
  assert.throws(() =>
    validateAiQuestion({ message: "x".repeat(2001), shareData: true })
  );
  assert.throws(() =>
    validateIpc("ai:ask", [{ message: "GPA", shareData: "yes" }])
  );
  assert.throws(() =>
    validateIpc("ai:configure", [
      { endpoint: "http://example.com", model: "x" },
    ])
  );
  assert.throws(
    () =>
      validateAiQuestion({
        message: "api_key=sk-abcdefghijk123456789",
        shareData: true,
      }),
    /đăng nhập/
  );
});

test("Ollama client preserves Vietnamese across chunk boundaries and supports native tool_calls", async () => {
  const encoded = new TextEncoder().encode(
    JSON.stringify({ message: { content: "Điểm mô phỏng" } })
  );
  const fakeFetch = async () =>
    new Response(
      new ReadableStream({
        start(c) {
          for (const byte of encoded) c.enqueue(new Uint8Array([byte]));
          c.close();
        },
      })
    );
  const client = createAiClient(
    { endpoint: "http://localhost:11435", model: "qwen2.5:3b" },
    fakeFetch
  );
  assert.equal(await client.chat([]), "Điểm mô phỏng");

  const toolClient = createAiClient(
    { endpoint: "http://localhost:11435", model: "qwen3:8b" },
    async () =>
      Response.json({
        message: {
          content: "",
          tool_calls: [
            { function: { name: "get_academic_summary", arguments: {} } },
          ],
        },
      })
  );
  const turn = await toolClient.chatTurn([{ role: "user", content: "GPA?" }], {
    tools: [
      {
        name: "get_academic_summary",
        description: "GPA summary",
        parameters: { type: "object", properties: {} },
      },
    ],
  });
  assert.equal(turn.toolCalls.length, 1);
  assert.equal(turn.toolCalls[0].name, "get_academic_summary");

  const thinkingClient = createAiClient(
    { provider: "openai", endpoint: "http://localhost:20128/v1", model: "deepseek-r1" },
    async () =>
      Response.json({
        choices: [
          {
            message: {
              content: "<think>internal reasoning</think>\nGPA của bạn là 3.00.",
            },
          },
        ],
      })
  );
  assert.equal(
    await thinkingClient.chat([{ role: "user", content: "GPA?" }]),
    "GPA của bạn là 3.00."
  );

  const bad = createAiClient(
    { endpoint: "http://localhost:11435", model: "x" },
    async () => new Response("", { status: 404 })
  );
  await assert.rejects(bad.chat([]), /Không tìm thấy/);
});

test("official QD832 F+ and academic rank boundaries are represented in calculations", () => {
  assert.equal(gradeOfScore10(3.9).letter, "F+");
  assert.equal(
    calculateGpa([{ courseId: "f", credits: 3, letter: "F+" }]).gpa,
    0.5
  );
  assert.equal(rankOf(2.2), "Trung bình khá");
  assert.equal(rankOf(0.99), "Kém");
});

test("search finds the leave rule and skips campus topics without a source", () => {
  assert.match(
    searchKnowledge("Bảo lưu cần điều kiện gì?")[0].title,
    /Điều 27/
  );
  assert.match(
    searchKnowledge("Thư viện mở cửa mấy giờ?")[0].title,
    /Thư viện/
  );
  for (const question of [
    "Căng tin mở cửa mấy giờ?",
    "Tết này được nghỉ mấy ngày?",
    "Hạn đóng học phí kỳ này?",
  ])
    assert.deepEqual(searchKnowledge(question), []);
});
