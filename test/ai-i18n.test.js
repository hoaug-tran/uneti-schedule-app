import { test } from "node:test";
import assert from "node:assert/strict";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import {
  quickRoute,
  scheduleRange,
  createStudyAssistant,
} from "../main/aiAssistant.js";
import { searchKnowledge } from "../main/aiKnowledge.js";
test("English prompts resolve the same schedule dates and policy sources", () => {
  const now = new Date(2026, 9, 23, 12);
  assert.equal(
    quickRoute("What classes do I have tomorrow?").intent,
    "schedule"
  );
  assert.equal(
    scheduleRange("What classes do I have tomorrow?", now).from,
    "2026-10-24"
  );
  assert.equal(scheduleRange("Exams next Monday", now).from, "2026-10-26");
  assert.equal(
    quickRoute("What are the rules for retakes and grade improvement?").intent,
    "policy"
  );
  assert.equal(
    searchKnowledge("Graduation downgrade after retakes")[0].id,
    "degree-rank"
  );
});
test("localized messages interpolate values and English records preserve exam classification", async () => {
  i18n.setLanguage("en");
  try {
    assert.equal(
      i18n.t("aiSourcePage", { page: 19, scope: "Scope" }),
      "Page 19 - Scope"
    );
    const assistant = createStudyAssistant({
      now: () => new Date(2026, 9, 23, 12),
      client: { chat: async () => "Your exam is saved in the app." },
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
    assert.match(result.facts.join(" "), /Exam Test subject/);
    assert.match(result.notice, /outdated/);
    assert.doesNotMatch(result.facts.join(" "), /phòng|tiết/);
  } finally {
    i18n.setLanguage("vi");
  }
});
