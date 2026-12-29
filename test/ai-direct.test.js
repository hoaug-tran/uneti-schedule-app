import test from "node:test";
import assert from "node:assert/strict";
import { directAnswer } from "../main/aiDirect.js";
import { resolveDates } from "../main/aiDates.js";
import { resolveSemesters } from "../main/aiCourses.js";

const search = (id) => [
  { name: "search_regulations", result: { sources: [{ id }] } },
];

test("thresholds in the question are answered by code", () => {
  assert.match(
    directAnswer("Rèn luyện 49 điểm xếp loại gì?", search("training-rank")),
    /xếp loại Yếu/
  );
  assert.match(
    directAnswer("Vắng 55% có được thi không?", search("attendance")),
    /bị cấm thi/
  );
  assert.equal(
    directAnswer("Bảo lưu cần điều kiện gì?", search("leave-of-absence")),
    null
  );
});

test("degree drop answer counts credits that must be retaken", () => {
  const retakeLimit = {
    limitCredits: 7.75,
    retakenCredits: 5,
    overLimit: false,
    failedNotYetRetaken: ["Mạng máy tính"],
    creditsIfThoseAreRetaken: 8,
    overLimitIfThoseAreRetaken: true,
  };
  const text = directAnswer("Học lại Mạng máy tính có bị hạ bằng không?", [
    { name: "get_academic_summary", result: { retakeLimit } },
  ]);
  assert.match(text, /Hiện bạn chưa bị hạ/);
  assert.match(text, /8 tín chỉ, vượt mốc/);
});

test("two semesters are compared by their own GPA", () => {
  const askedSemesters = [
    { semester: "2 (2025 - 2026)", gpa: "3.81" },
    { semester: "1 (2025 - 2026)", gpa: "3.41" },
  ];
  assert.match(
    directAnswer("So sánh GPA kỳ trước với kỳ trước nữa", [
      { name: "get_learning_trend", result: { askedSemesters } },
    ]),
    /Kỳ 2 \(2025 - 2026\) cao hơn 0\.40/
  );
  const row = { semGpa4: 3 };
  const data = {
    currentSemester: "1 (2026 - 2027)",
    semesterSummaries: {
      "1 (2025 - 2026)": row,
      "2 (2025 - 2026)": row,
      "1 (2026 - 2027)": row,
    },
  };
  assert.deepEqual(resolveSemesters("kỳ trước nữa", data), ["1 (2025 - 2026)"]);
  assert.equal(resolveSemesters("kỳ trước với kỳ trước nữa", data).length, 2);
});

test("Tết is resolved to the lunar new year", () => {
  assert.deepEqual(resolveDates("Từ giờ tới Tết", new Date(2026, 11, 28)), {
    from: "2026-12-28",
    to: "2027-02-05",
    days: null,
  });
});
