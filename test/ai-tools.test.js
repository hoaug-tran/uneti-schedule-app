import test from "node:test";
import assert from "node:assert/strict";
import { createStudyAssistant } from "../main/aiAssistant.js";
import {
  createToolRegistry,
  formatToolResultToFacts,
} from "../main/aiTools.js";
import { resolveDates } from "../main/aiDates.js";
import {
  coursesNamedIn,
  matchCourses,
  matchesName,
  resolveSemesters,
} from "../main/aiCourses.js";
import { verifyAcademicNumbers } from "../main/aiVerifier.js";
import { regulationChecks } from "../main/aiKnowledge.js";
import { planGpa, simulateGpa } from "../app/utils/gpa.js";
import { SCHEDULE_TYPES } from "../app/constants.js";

const NOW = new Date("2026-12-25T09:00:00+07:00");
const LAST = "2 (2025 - 2026)";
const CURRENT = "1 (2026 - 2027)";

const course = (courseId, subjectName, credits, finalScore, extra = {}) => ({
  courseId,
  subjectName,
  credits,
  finalScore,
  semester: LAST,
  ...extra,
});

const academic = {
  updated_at: NOW.getTime(),
  currentSemester: CURRENT,
  subjects: [
    course("c1", "Cơ sở dữ liệu", 3, 5.7, { letter: "C", gradePoint: 2 }),
    course("c2", "Lập trình web", 3, 9, { letter: "A", gradePoint: 4 }),
    course("c3", "Mạng máy tính", 3, 7.5, { letter: "B", gradePoint: 3 }),
    course("c4", "Hệ điều hành", 3, 8, { letter: "B+", gradePoint: 3.5 }),
    course("c5", "Mật mã học", 3, 3, { letter: "F", gradePoint: 0 }),
    course("c6", "Tư tưởng Hồ Chí Minh", 2, null, {
      isPending: true,
      semester: CURRENT,
    }),
  ],
  summary: { cumGpa4: 3.13, accumulatedCredits: 12 },
  semesterSummaries: {
    [LAST]: { semGpa4: 3.3, cumGpa4: 3.13, trainingPoint: 75 },
    [CURRENT]: { semGpa4: 0, cumGpa4: 3.13, trainingPoint: null },
  },
  attendance: [
    {
      semester: CURRENT,
      subjectName: "Tư tưởng Hồ Chí Minh",
      excused: 1,
      unexcused: 2,
      absentPeriods: 9,
      totalPeriods: 30,
    },
    {
      semester: LAST,
      subjectName: "Mạng máy tính",
      excused: 0,
      unexcused: 6,
      absentPeriods: 24,
      totalPeriods: 45,
    },
  ],
  curriculum: { totalRequiredCredits: 40, totalProgramCredits: 52 },
};

const lesson = (day, subject, extra = {}) => ({
  day,
  subject,
  type: SCHEDULE_TYPES.LECTURE,
  periods: [1, 2],
  session: "Sáng",
  room: "A1",
  teacher: "GV",
  ...extra,
});

const weeks = {
  "2026-12-21": {
    updated_at: NOW.getTime(),
    data: [lesson("2026-12-25", "Cơ sở dữ liệu")],
  },
  "2026-12-28": {
    updated_at: NOW.getTime(),
    data: [lesson("2026-12-28", "Mạng máy tính")],
  },
  // Saved empty because the user opened a week the school has not scheduled.
  "2027-02-15": { updated_at: NOW.getTime(), data: [] },
  "2027-01-18": {
    updated_at: NOW.getTime(),
    data: [
      lesson("2027-01-21", "Cơ sở dữ liệu", { type: SCHEDULE_TYPES.EXAM }),
    ],
  },
};

const registry = createToolRegistry({
  loadAcademic: async () => academic,
  loadSchedule: async () => null,
  loadAllSchedules: async () => weeks,
  runGpa: async (operation, ...args) =>
    ({ simulate: simulateGpa, plan: planGpa })[operation](...args),
  now: () => NOW,
});

const run = (name, args = {}, message = "") =>
  registry.execute(name, args, { message });

test("dates in a question resolve to calendar days", () => {
  for (const [question, from, to] of [
    ["Thứ 2 tuần sau học gì?", "2026-12-28", "2026-12-28"],
    ["mai co hoc khong", "2026-12-26", "2026-12-26"],
    ["Tuần sau có lịch gì?", "2026-12-28", "2027-01-03"],
    ["Tháng 1 thi môn gì?", "2027-01-01", "2027-01-31"],
    ["21/1 thi gì?", "2027-01-21", "2027-01-21"],
  ]) {
    const range = resolveDates(question, NOW);
    assert.deepEqual([range?.from, range?.to], [from, to], question);
  }
  for (const question of [
    "Cô Mai dạy môn gì?",
    "Được điểm 7/10 thì sao?",
    "Sinh viên năm thứ hai",
  ])
    assert.equal(resolveDates(question, NOW), null, question);
});

test("courses and semesters match how students write them", () => {
  assert.equal(matchCourses(academic.subjects, "CSDL")[0].courseId, "c1");
  assert.equal(
    matchCourses(academic.subjects, "mang may tinh")[0].courseId,
    "c3"
  );
  assert.deepEqual(matchCourses(academic.subjects, "Vật lý"), []);
  assert.deepEqual(resolveSemesters("kỳ trước", academic), [LAST]);
  assert.deepEqual(resolveSemesters("hk2 2025-2026", academic), [LAST]);
  assert.deepEqual(resolveSemesters("kỳ này", academic), [CURRENT]);
});

test("a week absent between synced weeks is free, a later one is unknown", async () => {
  const free = await run("get_schedule", {
    from: "2027-01-04",
    to: "2027-01-10",
  });
  assert.equal(free.cacheAvailable, true);
  assert.equal(free.totalFound, 0);

  const unknown = await run("get_schedule", {
    from: "2027-02-08",
    to: "2027-02-14",
  });
  assert.equal(unknown.cacheAvailable, false);
  assert.match(unknown.error, /chỉ có đến 2027-01-24/);

  const opened = await run("get_schedule", {
    from: "2027-02-15",
    to: "2027-02-21",
  });
  assert.equal(opened.cacheAvailable, false);

  const wide = await run("get_schedule", {
    from: "2026-12-21",
    to: "2027-01-24",
  });
  assert.equal(wide.totalFound, 3);
});

test("the question's date wins over a wrong planner date", async () => {
  const result = await run(
    "get_schedule",
    { relativeDay: "today" },
    "Thứ 2 tuần sau học gì?"
  );
  assert.equal(result.items[0].subject, "Mạng máy tính");
  assert.equal(result.items[0].weekday, "Thứ 2");
});

test("upcoming exams come first", async () => {
  const result = await run("search_exams");
  assert.equal(result.upcomingCount, 1);
  assert.equal(result.exams[0].daysFromToday, 27);
});

test("exam scores needed follow the 40/60 formula", async () => {
  const table = await run("simulate_gpa", {
    scope: "exam",
    processScore: 7,
    targetGrade: "B",
  });
  assert.equal(table.examScoreNeeded.B, 7);
  assert.equal(table.examScoreNeeded.A, 9.5);

  const failed = await run("simulate_gpa", {
    scope: "exam",
    processScore: 3,
    examScore: 4.5,
  });
  assert.equal(failed.finalScore, 3.9);
  assert.equal(failed.passed, false);

  const misread = await run(
    "simulate_gpa",
    { scope: "exam", processScore: 4.5, examScore: 3 },
    "Quá trình 3 thi 4.5 có qua môn không?"
  );
  assert.equal(misread.finalScore, 3.9);
});

test("an exam score is not mistaken for a course score", async () => {
  const result = await run(
    "simulate_gpa",
    { courseQuery: "Mạng máy tính", score: 7 },
    "Nếu thi mạng máy tính được 7 thì tổng kết mấy?"
  );
  assert.match(result.error, /chưa có điểm quá trình/);
});

test("remaining courses are simulated without touching published grades", async () => {
  const result = await run(
    "simulate_gpa",
    { courses: [{ courseQuery: "môn 1", letterGrade: "A" }] },
    "Nếu các môn còn lại kỳ này đều A thì GPA bao nhiêu?"
  );
  assert.deepEqual(result.simulatedCourses, ["Tư tưởng Hồ Chí Minh"]);
  assert.equal(result.simulatedCredits, 2);
});

test("abbreviated names match and generic words do not filter exams", async () => {
  assert.ok(matchesName("Tư tưởng HCM", "Tư tưởng Hồ Chí Minh"));
  assert.ok(!matchesName("Tư tưởng ABC", "Tư tưởng Hồ Chí Minh"));
  const exams = await run(
    "search_exams",
    { courseQuery: "lịch thi" },
    "lịch thi"
  );
  assert.equal(exams.totalFound, 1);
  assert.match(formatToolResultToFacts(exams)[1], /còn 27 ngày/);
  const ranged = await run(
    "search_exams",
    { courseQuery: "18/1 đến 24/1" },
    "Từ 18/1 đến 24/1 có mấy buổi thi?"
  );
  assert.equal(ranged.totalFound, 1);
  const [match] = matchCourses(academic.subjects, "mạng máy tính quá trình");
  assert.equal(match.courseId, "c3");
  assert.deepEqual(
    coursesNamedIn("điểm môn Hệ điều hành của tao", academic.subjects).map(
      (row) => row.courseId
    ),
    ["c4"]
  );
});

test("a named semester brings its own GPA and training score", async () => {
  const trend = await run(
    "get_learning_trend",
    {},
    "rèn luyện kỳ 2 năm 2025-2026"
  );
  assert.match(formatToolResultToFacts(trend)[0], /3\.30.*rèn luyện 75/);
});

test("amounts of money must come from the evidence", () => {
  const context = { facts: ["Học phí nộp theo kỳ, 3 tín chỉ."] };
  assert.equal(
    verifyAcademicNumbers("Một tín chỉ 3.000.000 đồng.", context).ok,
    false
  );
  assert.equal(
    verifyAcademicNumbers("Lệ phí 25.000 đồng.", {
      facts: ["Lệ phí 25.000 đồng"],
    }).ok,
    true
  );
});

test("extra credits project the cumulative GPA", async () => {
  const result = await run("simulate_gpa", {
    extraCredits: 12,
    letterGrade: "A",
  });
  assert.equal(result.currentGpa, "3.13");
  assert.equal(result.projectedGpa, "3.56");
});

test("graduation plan spreads the target over remaining credits", async () => {
  const { graduationPlan } = await run("plan_gpa", { target: 3.2 });
  assert.equal(graduationPlan.remainingCredits, 28);
  assert.equal(graduationPlan.averageNeededOverRemaining, "3.24");
  assert.equal(graduationPlan.possibleWithoutImprovingPast, true);
});

test("summary checks use the last completed semester", async () => {
  const summary = await run("get_academic_summary");
  assert.equal(summary.warningCheck.atRisk, false);
  assert.equal(summary.warningCheck.semester, LAST);
  // Study rank is Giỏi, but 75 training points cap the level at Khá.
  assert.equal(summary.scholarshipCheck.level, "Khá");
  assert.equal(summary.retakeLimit.limitCredits, 2);
  assert.equal(summary.retakeLimit.overLimitIfThoseAreRetaken, true);
});

test("scores in a rule question are compared in code", () => {
  const scholarship = regulationChecks(
    "Rèn luyện 78 với GPA 3.7 thì được học bổng loại gì?",
    ["scholarship-conditions"]
  ).join(" ");
  assert.match(scholarship, /3\.7: đạt/);
  assert.match(scholarship, /học bổng loại Khá/);
  assert.match(
    regulationChecks("GPA 1.95 có được tốt nghiệp không?", [
      "second-program-stop",
      "graduation",
    ]).join(" "),
    /không đạt mức tối thiểu 2,00/
  );
});

test("course lists filter by grade and semester", async () => {
  const best = await run(
    "find_courses",
    { sortBy: "score_desc" },
    "Kỳ trước môn nào cao nhất?"
  );
  assert.equal(best.items[0].subject, "Lập trình web");
  const letters = await run("find_courses", { letterGrade: "C,F" });
  assert.equal(letters.totalFound, 2);
});

test("attendance reports the current semester and the exam ban limit", async () => {
  const now = await run("get_attendance", {}, "Tao vắng mấy buổi rồi?");
  assert.equal(now.totalFound, 1);
  assert.equal(now.items[0].percent, 30);
  assert.equal(now.items[0].score, 4);
  assert.equal(now.items[0].periodsLeftBeforeBan, 6);
  const past = await run("get_attendance", { courseQuery: "mạng máy tính" });
  assert.equal(past.items[0].banned, true);
  assert.match(
    formatToolResultToFacts(past)[1],
    /24\/45 tiết = 53\.3%.*bị cấm thi/
  );
});

test("a past exam month reads the timetable, not the transcript", async () => {
  let turns = 0;
  const loads = [];
  const answer = await createStudyAssistant({
    client: {
      chat: async () =>
        turns++
          ? "Xong."
          : '{"action":"call_tools","tools":[{"name":"find_courses","semester":"tháng 12"}]}',
    },
    loadAcademic: async () => academic,
    loadSchedule: async () => null,
    loadAllSchedules: async () => {
      loads.push("schedule");
      return {};
    },
    runGpa: async () => null,
  }).answer({ message: "Tháng 12 tao thi những môn gì?", shareData: true });
  assert.ok(loads.length);
  assert.ok(!answer.facts?.some((fact) => fact.includes("Không có học kỳ")));
});

test("a course is recognised by a distinctive part of its name", () => {
  const courses = [
    { courseId: "1", subjectName: "Lịch sử Đảng cộng sản Việt Nam" },
    { courseId: "2", subjectName: "Mạng máy tính" },
    { courseId: "3", subjectName: "Kiến trúc máy tính" },
  ];
  const named = (text) => coursesNamedIn(text, courses).map((c) => c.courseId);
  assert.deepEqual(named("Lịch sử Đảng tao qua chưa?"), ["1"]);
  assert.deepEqual(named("Tao có hay dùng máy tính không?"), []);
});

test("names of lecturers and offices must come from the data", () => {
  const facts = ["Tư tưởng Hồ Chí Minh: giảng viên Trần Thị Bình."];
  const ok = (text) => verifyAcademicNumbers(text, { facts }).ok;
  assert.equal(ok("Môn này do cô Trần Thị Bình dạy."), true);
  assert.equal(ok("Môn này do thầy Nguyễn Văn A dạy."), false);
  assert.equal(ok("Bạn liên hệ Phòng Công nghệ thông tin."), false);
});

test("letter grade questions carry both scales", () => {
  const checks = regulationChecks("F với F+ khác gì nhau?", ["course-score"]);
  assert.equal(checks.length, 2);
  assert.match(checks[0], /3,0 đến 3,9.*0\.5 theo thang 4, không đạt/);
});
