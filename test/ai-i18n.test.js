import { test } from "node:test";
import assert from "node:assert/strict";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import { scheduleRange, createStudyAssistant } from "../main/aiAssistant.js";
import { searchKnowledge } from "../main/aiKnowledge.js";

test("English prompts resolve the same schedule dates and policy sources", () => {
  const now = new Date(2026, 9, 23, 12);
  assert.equal(
    scheduleRange("What classes do I have tomorrow?", now).from,
    "2026-10-24"
  );
  assert.equal(scheduleRange("Exams next Monday", now).from, "2026-10-26");
  assert.equal(
    searchKnowledge("Graduation downgrade after retakes")[0].id,
    "degree-rank"
  );
  assert.equal(
    searchKnowledge("What are the rules for retakes and grade improvement?")[0]
      .id,
    "retake"
  );
});

test("localized messages interpolate values and English agent answers preserve exam classification", async () => {
  i18n.setLanguage("en");
  try {
    assert.equal(
      i18n.t("aiSourcePage", { page: 19, scope: "Scope" }),
      "Page 19 - Scope"
    );
    assert.match(i18n.t("aiOutOfScope"), /UNETI schedules/);

    let step = 0;
    const assistant = createStudyAssistant({
      now: () => new Date(2026, 9, 23, 12),
      client: {
        async chatTurn(messages, options) {
          if (options?.schema || options?.jsonMode) {
            return {
              content: JSON.stringify({ category: "study", reason: "exam query" }),
              toolCalls: [],
              nativeToolsSupported: true,
            };
          }
          step++;
          if (step === 1) {
            return {
              content: "",
              toolCalls: [
                {
                  id: "call_1",
                  name: "get_schedule",
                  arguments: { relativeDay: "tomorrow", type: "exam" },
                },
              ],
              nativeToolsSupported: true,
            };
          }
          return {
            content: "You have an exam for Test subject on 2026-10-24.",
            toolCalls: [],
            nativeToolsSupported: true,
          };
        },
      },
      loadAcademic: async () => null,
      loadSchedule: async () => ({
        stale: true,
        data: [
          {
            day: "2026-10-24",
            type: "Thi",
            subject: "Test subject",
            periods: [1, 2],
          },
        ],
      }),
      runGpa: async () => {
        throw Error("not used");
      },
    });
    const result = await assistant.answer({
      message: "Exams tomorrow",
      shareData: true,
    });
    assert.equal(result.intent, "schedule");
    assert.match(result.facts.join(" "), /Test subject/);
    assert.match(result.text, /2026-10-24/);
    assert.match(result.notice, /outdated/);
  } finally {
    i18n.setLanguage("vi");
  }
});
