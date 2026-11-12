import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createStudyAssistant,
  quickRoute,
  scheduleRange,
  resolveCourse,
  validateAiQuestion,
} from "../main/aiAssistant.js";
import { createAiClient, validateAiSettings } from "../main/aiClient.js";
import { searchKnowledge } from "../main/aiKnowledge.js";
import { knowledge, knowledgeSources } from "../app/knowledge/uneti.js";
import {
  calculateGpa,
  simulateGpa,
  planGpa,
  gradeOfScore10,
} from "../app/utils/gpa.js";
import { rankOf } from "../app/utils/format.js";
import { validateIpc } from "../main/security.js";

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
function fixture(overrides = {}) {
  const calls = [];
  return {
    calls,
    assistant: createStudyAssistant({
      client: {
        async chat(messages) {
          calls.push(messages);
          return "Giải thích dựa trên dữ liệu đã cung cấp.";
        },
      },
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
  const { assistant, calls } = fixture({
    loadAcademic: () => {
      throw new Error("must not read");
    },
  });
  const result = await assistant.answer({
    message: "GPA của tôi?",
    shareData: false,
  });
  assert.equal(calls.length, 0);
  assert.ok(result.text.trim());
});
test("personal summaries send allowlisted facts without owner, raw payloads or whole transcript", async () => {
  const { assistant, calls } = fixture();
  const result = await assistant.answer({
    message: "Tóm tắt GPA và tín chỉ",
    shareData: true,
  });
  assert.match(result.facts[0], /3.00/);
  assert.match(result.facts[1], /6/);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE|COOKIE|cs03/);
});
test("simulation uses deterministic GPA, supports B+ and preserves original grades", async () => {
  const { assistant } = fixture();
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
test("simulation refuses excluded and ambiguous courses", async () => {
  const { assistant } = fixture();
  assert.match(
    (
      await assistant.answer({
        message: "Môn Giáo dục thể chất lên A",
        shareData: true,
      })
    ).text,
    /không được tính/
  );
  const duplicate = fixture({
    loadAcademic: async () => ({
      subjects: [...subjects, { ...subjects[0], courseId: "cs99" }],
    }),
  });
  assert.match(
    (
      await duplicate.assistant.answer({
        message: "Môn Cơ sở dữ liệu lên A",
        shareData: true,
      })
    ).text,
    /nhiều môn/
  );
  assert.equal(resolveCourse(subjects, "cs01 lên A").length, 1);
});
test("GPA plan uses actual solver and rejects missing/out-of-range targets", async () => {
  const { assistant } = fixture();
  const result = await assistant.answer({
    message: "Cần cải thiện môn nào để đạt Giỏi?",
    shareData: true,
  });
  assert.equal(result.intent, "plan");
  assert.match(result.facts.join(" "), /3.20/);
  assert.match(
    (
      await assistant.answer({
        message: "Lập mục tiêu GPA 9.0",
        shareData: true,
      })
    ).text,
    /0[-–]4/
  );
});
test("policy retrieval prioritizes exact graduation downgrade and warning rules", () => {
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
  assert.equal(searchKnowledge("Quy định học phí và miễn giảm?").length, 0);
  assert.ok(
    knowledge.every(
      (row) =>
        new URL(row.url).hostname.endsWith("uneti.edu.vn") &&
        row.page &&
        row.scope
    )
  );
  assert.equal(knowledgeSources.length, 2);
});
test("regulations never read student records or silently assert graduation eligibility", async () => {
  const { assistant, calls } = fixture({
    loadAcademic: () => {
      throw new Error("must not read");
    },
  });
  const result = await assistant.answer({
    message: "Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?",
    shareData: true,
  });
  assert.equal(result.intent, "policy");
  assert.match(result.sources[0].text, /5%/);
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE/);
});
test("schedule dates handle Vietnam Sunday boundary and precise day/month", () => {
  const now = new Date(2026, 9, 25, 12);
  assert.deepEqual(scheduleRange("Ngày mai học gì?", now), {
    from: "2026-10-26",
    to: "2026-10-26",
    key: "2026-10-26",
    examOnly: false,
    free: false,
  });
  assert.equal(scheduleRange("Lịch thứ 2 tuần sau", now).from, "2026-10-26");
  assert.equal(scheduleRange("Lịch 25/10/2026", now).from, "2026-10-25");
  assert.throws(() => scheduleRange("Lịch 31/02/2026", now), /không hợp lệ/);
});
test("missing cache does not become a claim of no classes", async () => {
  const { assistant } = fixture({ loadSchedule: async () => null });
  const result = await assistant.answer({
    message: "Ngày mai học gì?",
    shareData: true,
  });
  assert.match(result.text, /Không thể kết luận/);
});
test("AI failure preserves deterministic facts and cancellation rejects", async () => {
  const { assistant } = fixture({
    client: {
      chat: async () => {
        throw new Error("offline");
      },
    },
  });
  const result = await assistant.answer({
    message: "GPA của tôi",
    shareData: true,
  });
  assert.match(result.warning, /offline/);
  assert.match(result.facts[0], /3.00/);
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
  assert.equal(
    quickRoute("Điều kiện tốt nghiệp GPA bao nhiêu?").intent,
    "policy"
  );
});
test("Ollama client preserves Vietnamese across chunk boundaries and rejects redirects/errors", async () => {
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

test("regulatory answers retain applicable groups and exact qualifiers instead of free paraphrases", async () => {
  const { assistant } = fixture({
    client: {
      chat: async () => {
        throw new Error("Policy must not require inference");
      },
    },
  });
  const result = await assistant.answer({
    message: "Học lại bao nhiêu tín chỉ bị hạ bậc tốt nghiệp?",
    shareData: true,
  });
  assert.equal(result.model, null);
  assert.equal(result.sources.length, 1);
  assert.match(result.facts[0], /Xuất sắc hoặc Giỏi/);
  assert.match(result.facts[0], /vượt quá 5%/);
  assert.match(result.facts[0], /Không tự đồng nhất/);
});

test("evidence arrives before model response and unsupported numeric output is withheld", async () => {
  const seen = [];
  const { assistant } = fixture({
    client: {
      chat: async (_, options) => {
        seen.push("model");
        options.onDelta?.("GPA sẽ là 9.99");
        return "GPA sẽ là 9.99";
      },
    },
  });
  const result = await assistant.answer(
    { message: "GPA của tôi?", shareData: true },
    {
      onEvidence: (evidence) => {
        seen.push("evidence");
        assert.match(evidence.facts[0], /3.00/);
      },
      onDelta: () =>
        assert.fail("Unverified numeric output must not flash in the UI"),
    }
  );
  assert.deepEqual(seen, ["evidence", "model"]);
  assert.equal(result.model, null);
  assert.match(result.warning, /số không có/);
});

test("short follow-up keeps course context and applies the new grade", async () => {
  const { assistant } = fixture();
  const result = await assistant.answer(
    { message: "Còn lên A thì sao?", shareData: true },
    { previous: { question: "Môn Cơ sở dữ liệu lên B+ thì GPA bao nhiêu?" } }
  );
  assert.match(result.facts.join(" "), /4.00/);
});

test("simulation rejects invalid numeric scores without truncation and exact codes disambiguate names", async () => {
  const { assistant } = fixture();
  assert.match(
    (
      await assistant.answer({
        message: "Môn Cơ sở dữ liệu lên 10.5",
        shareData: true,
      })
    ).text,
    /0[-–]10/
  );
  assert.match(
    (
      await assistant.answer({
        message: "Môn Cơ sở dữ liệu lên -1",
        shareData: true,
      })
    ).text,
    /0[-–]10/
  );
  assert.equal(
    resolveCourse(
      [...subjects, { ...subjects[0], courseId: "cs99" }],
      "Môn Cơ sở dữ liệu (cs01) lên A"
    )[0].courseId,
    "cs01"
  );
});

test("open questions use the selected app context in one call and keep bounded conversation history", async () => {
  const { assistant, calls } = fixture();
  const result = await assistant.answer(
    { message: "Hôm nay thế nào", shareData: true, view: "schedule" },
    {
      history: [
        { role: "user", content: "Xin chào" },
        { role: "assistant", content: "Chào bạn" },
      ],
    }
  );
  assert.equal(result.intent, "conversation");
  assert.equal(calls.length, 1);
  const supplied = JSON.parse(calls[0].at(-1).content);
  assert.equal(supplied.question, "Hôm nay thế nào");
  assert.match(supplied.context.facts[0], /2026-10-23/);
  assert.equal(calls[0][1].content, "Xin chào");
  assert.doesNotMatch(JSON.stringify(supplied), /PRIVATE|COOKIE/);
  const academic = fixture();
  await academic.assistant.answer({
    message: "Tình hình thế nào",
    shareData: true,
    view: "academic",
  });
  assert.match(
    JSON.parse(academic.calls[0].at(-1).content).context.facts[0],
    /GPA/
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
