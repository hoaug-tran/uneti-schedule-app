import fs from "node:fs";
import { loadSource } from "../../test/helpers/load.js";
import * as session from "../../app/fetcher/sessionState.js";
import * as student from "./student.js";

const NOW = Date.parse("2025-11-12T03:30:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
};

const golden = new URL("../../src-tauri/tests/golden/", import.meta.url);
const shared = new URL("../../src-tauri/shared/", import.meta.url);
const silent = { debug() {}, info() {}, warn() {}, error() {} };
const electron = {
  app: { isPackaged: false, setPath() {}, getPath: () => ".", on() {} },
  session: {},
  net: {},
  BrowserWindow: class {},
  screen: {},
  Notification: class {},
  safeStorage: {},
};

const write = (name, value) =>
  fs.writeFileSync(new URL(name, golden), JSON.stringify(value));

const clone = (value) =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value));

function record(cases, name, fn, args) {
  const input = clone(args);
  try {
    cases.push({ name, args: input, result: clone(fn(...args)) ?? null });
  } catch (error) {
    cases.push({ name, args: input, error: error.message });
  }
}

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const rng = random(20251112);
const pick = (items) => items[Math.floor(rng() * items.length)];
const chance = (p) => rng() < p;

const SEMESTERS = [
  "Học kỳ 1 (2023 - 2024)",
  "HK2 (2023-2024)",
  "Học kỳ phụ (2023 – 2024)",
  "Học kỳ 1 (2024 - 2025)",
  "HK2 (2024-2025)",
  "Summer 2025",
  "",
  null,
];
const SCORES = [0, 2.95, 3, 3.95, 4, 4.8, 5.45, 5.5, 6.3, 7, 7.8, 8.45, 8.5, 9.25, 10, "7,5", "8.5", "abc", "", null];
const LETTERS = ["A", "b+", " B ", "C+", "C", "D+", "D", "F+", "F", "", null, "X"];

function randomSubject(index) {
  const code = `C${Math.floor(rng() * 9)}`;
  const row = {
    courseId: chance(0.9) ? code : "",
    subjectId: chance(0.5) ? `S${code}` : undefined,
    subjectName: chance(0.1) ? "Giáo dục thể chất 2" : `Môn ${code}`,
    credits: chance(0.9) ? pick([1, 2, 3, 4, "3", "2,5", 1.5]) : pick([null, 0, ""]),
    semester: pick(SEMESTERS),
  };
  if (chance(0.85)) row.finalScore = pick(SCORES.filter((score) => score !== "abc"));
  if (chance(0.5)) row.gradePoint = pick([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, null, "3,5"]);
  if (chance(0.6)) row.letter = pick(LETTERS);
  if (chance(0.1)) row.isPending = true;
  if (chance(0.1)) row.excludedFromGpa = true;
  if (chance(0.05)) row.khongTinhDiemTBC = pick([1, "1", "true", 0]);
  if (chance(0.05)) row.isTinhTBC = pick([0, "0", false, 1]);
  if (chance(0.3)) row.sourceIndex = index + 100;
  if (chance(0.4)) {
    row.raw = {
      TC_SV_KetQuaHocTap_DiemHeSo11: pick(SCORES),
      TC_SV_KetQuaHocTap_DiemHeSo21: pick(SCORES),
      DiemThucHanh1: pick(SCORES),
      TC_SV_KetQuaHocTap_DiemChuyenCan_LyThuyet: pick([10, 9, null]),
      TC_SV_KetQuaHocTap_DiemTBThuongKy: pick([7.25, null]),
      TC_SV_KetQuaHocTap_DiemThi: pick([6, null]),
      TC_SV_KetQuaHocTap_VangThi: pick([true, "0", null]),
      TC_SV_KetQuaHocTap_XetDuThi: pick(["true", 0, "x"]),
      TC_SV_KetQuaHocTap_TenLoaiMonHoc: pick(["Thực hành", "Lý thuyết"]),
      TC_SV_KetQuaHocTap_GhiChu1: pick(["Vắng thi", ""]),
      TC_SV_KetQuaHocTap_NamHoc: "2023-2024",
    };
  }
  return row;
}

async function exportFormat() {
  const format = await loadSource("app/utils/format.js");
  const cases = [];
  const numbers = [0, -1.5, 3.14159, "3,5", " 4.0 ", ".5", "5.", "+7", "1e5", "", " ", "abc", "1,2,3", null, true, "0x10", "NaN"];
  for (const value of numbers) record(cases, "numberOf", format.numberOf, [value]);
  for (const value of [0, 0.05, 0.15, 0.25, 0.35, 1.005, 1.45, 2.5, 7.25, 8.35, 8.45, 9.95, -2.5, 1234.5678, "7,25", null])
    for (const digits of [0, 1, 2]) record(cases, "formatScore", format.formatScore, [value, digits]);
  for (let gpa = 0; gpa <= 4.0001; gpa += 0.05)
    record(cases, "rankOf", format.rankOf, [Number(gpa.toFixed(3))]);
  for (const gpa of [1.994, 1.995, 1.996, 3.594999, 3.595, "3,2", null, "", "x"])
    record(cases, "rankOf", format.rankOf, [gpa]);
  for (const text of ["Cấu trúc dữ liệu & Giải thuật", "ĐẠI  học--Kinh_tế", " Tiếng Anh 1 ", "", null, 42, "ﬁnance Ǆ"])
    record(cases, "normalizeText", format.normalizeText, [text]);
  for (const row of [{ courseKey: "A1" }, { courseId: " B2 " }, { maHocPhan: 12 }, { subjectId: "", code: "Z" }, {}, null])
    record(cases, "courseKeyOf", format.courseKeyOf, [row]);
  write("format.json", cases);
}

async function exportGpa() {
  const gpa = await loadSource("app/utils/gpa.js");
  const cases = [];
  for (const name of [...SEMESTERS, "Kỳ hè 2024", "HK 3", "Semester 2 (2020-2021)", 5])
    record(cases, "parseSemesterOrder", gpa.parseSemesterOrder, [name]);
  for (const score of SCORES) record(cases, "gradeOfScore10", gpa.gradeOfScore10, [score]);
  for (const target of ["good", "fair", "excellent", "bad", 3.6, "3,2", 5, -1, null, {}, "toString"])
    record(cases, "targetOf", gpa.targetOf, [target]);
  for (let round = 0; round < 25; round++) {
    const subjects = Array.from({ length: 1 + Math.floor(rng() * 12) }, (_, index) => randomSubject(index));
    for (const name of ["calculateGpa", "calculateCumulativeGpa", "resolveCourseRecords"])
      record(cases, name, (rows) => {
        const { byKey, ...rest } = gpa[name](rows);
        return rest;
      }, [subjects]);
    const overrides = Object.fromEntries(
      Array.from({ length: Math.floor(rng() * 4) }, () => [`c${Math.floor(rng() * 9)}`, pick(SCORES)])
    );
    record(cases, "simulateGpa", gpa.simulateGpa, [subjects, overrides]);
    const target = pick(["good", "fair", "excellent", 2.8, 3.95]);
    record(cases, "planGpa", gpa.planGpa, [subjects, target]);
    const selected = Array.from({ length: Math.floor(rng() * 5) }, () => `C${Math.floor(rng() * 9)} `);
    const grades = Object.fromEntries(
      Array.from({ length: Math.floor(rng() * 3) }, () => [`c${Math.floor(rng() * 9)}`, pick(LETTERS)])
    );
    record(cases, "solveCustomGpaPlan", gpa.solveCustomGpaPlan, [subjects, target, selected, grades]);
    const details = gpa.extractCourseScoreDetails(subjects[0]);
    record(cases, "detectCourseGradingMode", gpa.detectCourseGradingMode, [details]);
    record(cases, "estimateProcessScore", gpa.estimateProcessScore, [details]);
  }
  for (const [proc, exam] of [[7, 8], ["7,5", 6.35], [0, 10], [10, 0], [11, 5], [null, 5], [6.25, 6.25], [4.1, 3.9]])
    record(cases, "computeCourseFinalScore", gpa.computeCourseFinalScore, [proc, exam]);
  for (const proc of [0, 3.3, 5, 7.7, 10, null])
    for (const target of [4, 5.5, 7, 8.5, null])
      record(cases, "requiredExamScoreForTarget", gpa.requiredExamScoreForTarget, [proc, target]);
  const tooMany = [{ courseId: "x", credits: 31, finalScore: 5 }];
  record(cases, "planGpa", gpa.planGpa, [tooMany, "good"]);
  record(cases, "calculateGpa", gpa.calculateGpa, [[{ courseId: "x", credits: 3, finalScore: 11 }]]);
  record(cases, "calculateGpa", gpa.calculateGpa, [
    Array.from({ length: 30 }, (_, index) => ({ courseId: `k${index}`, credits: 25, finalScore: 5 })),
  ]);
  write("gpa.json", cases);
}

async function exportLogger() {
  const { sanitizeLogText, Logger } = await loadSource("app/utils/logger.js", {
    electron,
    "fs/promises": { default: { mkdir: async () => {}, readdir: async () => [], appendFile: async () => {}, stat: async () => null } },
  });
  const cases = [];
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc_DEF-123";
  for (const text of [
    "plain message",
    `token=${jwt}`,
    "Cookie: a=b; c=d\nnext line",
    "Authorization: Bearer abc.def",
    'authorization: "Basic zzz"',
    '{"authorization":"Basic zzz","x":1}',
    "GET https://support.uneti.edu.vn/api/x?token=1&b=2 failed",
    "bad url http://[::1",
    "password=hunter2, user=me",
    "maSinhVien: 23000000001; next",
    "key sk-abcdefghijklmnop1234 and AIzaabcdefghijklmnopqrstu",
    "-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----tail",
    "Bearer xyz123",
    "secret = 'abc' api_key:zzz session=1",
    "tokenized text stays",
  ])
    record(cases, "sanitizeLogText", sanitizeLogText, [text]);
  const logger = new Logger({ logDir: "." });
  clearInterval(logger.cleanupTimer);
  for (const context of [
    null,
    {},
    { a: 1, password: "x", nested: { studentId: "1", list: ["token=abc", 2] } },
    ["Bearer q"],
    "cookie=abc",
    12,
  ])
    record(cases, "formatMessage", (value) => logger.formatMessage(1, "hello", value), [context]);
  write("logger.json", cases);
}

async function exportUneti() {
  const mocks = {
    electron,
    "./sessionState.js": session,
    "./supportApi.js": { callSupportApi: async (request) => clone(student.respond(request)) },
    "./userStore.js": {
      getStudentId: async () => student.STUDENT_ID,
      loadUser: async () => student.USER,
    },
    "../utils/logger.js": { logger: silent },
  };
  const academicModule = await loadSource("app/fetcher/getAcademicResults.js", {
    ...mocks,
    "./academicDb.js": { saveAcademicResults: async () => {}, loadAcademicResults: async () => null },
  });
  const academic = clone(await academicModule.getAcademicResults({ force: true }));

  let saved;
  const scheduleModule = await loadSource("app/fetcher/getSchedule.js", {
    ...mocks,
    "./scheduleDb.js": {
      saveAllSchedules: async (batch) => (saved = clone(batch)),
      loadScheduleAsync: async () => null,
      deleteAllSchedules: async () => {},
    },
  });
  const current = clone(await scheduleModule.getSchedule(0));
  const weeks = saved;
  const empty = clone(await scheduleModule.getSchedule(-3, "2025-12-24T10:00:00"));
  for (const week of [...Object.values(weeks), current, empty]) {
    delete week.week_start;
    delete week.weekStart;
  }

  const curriculum = [];
  const { computeCurriculumSummary } = academicModule;
  const { subjects } = academic;
  for (const input of [
    {},
    { ctkBody: student.CURRICULUM_ROWS },
    { majorCtkBody: student.MAJOR_ROWS },
    { majorCtkBody: student.MAJOR_ROWS, profile: { specialization: "an toàn thông tin" } },
    { ctkBody: student.CURRICULUM_ROWS, majorCtkBody: student.MAJOR_ROWS, subjects: [{ courseId: "x", subjectName: "Phân tích mã độc" }] },
    { ctkBody: [{ MaHocPhan: "Q1", TenHocPhan: "Kỹ năng mềm", SoTinChi: "2" }, { MaHocPhan: "Q2", TenMonHoc: "Giải tích", SoTinChi: "x", BatBuoc: 0 }] },
    { ctkBody: student.CURRICULUM_ROWS, majorCtkBody: student.MAJOR_ROWS, subjects },
  ])
    record(curriculum, "computeCurriculumSummary", computeCurriculumSummary, [input]);

  write("uneti.json", {
    now: NOW,
    user: student.USER,
    api: {
      grades: student.GRADE_ROWS,
      gpa: student.GPA_ROWS,
      schedule: student.SCHEDULE_ROWS,
      exams: student.EXAM_ROWS,
      attendance: student.ATTENDANCE_ROWS,
      curriculum: student.CURRICULUM_ROWS,
      major: student.MAJOR_ROWS,
    },
    academic,
    weeks,
    current,
    empty,
    curriculum,
  });
}

async function exportSecurity() {
  const security = await loadSource("main/security.js", {
    "./aiClient.js": { validateAiConfiguration() {} },
    "./aiAssistant.js": { validateAiQuestion() {} },
  });
  const cases = [];
  for (const url of [
    "https://uneti.edu.vn/a?b=1",
    "https://support.UNETI.edu.vn",
    "http://uneti.edu.vn",
    "https://evil.com/uneti.edu.vn",
    "https://uneti.edu.vn.evil.com",
    "https://user:pw@github.com",
    "https://us02web.zoom.us/j/1",
    "https://github.com/hoaug-tran/uneti-schedule-app/releases/latest",
    "mailto:a@b.c",
    "javascript:alert(1)",
  ])
    record(cases, "externalUrl", security.externalUrl, [url]);
  write("security.json", cases);
}

async function exportI18n() {
  const { i18nInstance: i18n } = await loadSource("app/utils/i18n.js", {}, {
    localStorage: { getItem: () => null, setItem() {} },
  });
  const source = fs.readFileSync(new URL("../../app/utils/i18n.js", import.meta.url), "utf8");
  const keys = [...new Set([...source.matchAll(/^\s{4}(\w+):/gm)].map((match) => match[1]))];
  const table = {};
  for (const lang of ["vi", "en"]) {
    i18n.setLanguage(lang);
    table[lang] = Object.fromEntries(keys.map((key) => [key, i18n.t(key)]));
  }
  fs.writeFileSync(new URL("i18n.json", shared), JSON.stringify(table, null, 2) + "\n");
}

await exportFormat();
await exportGpa();
await exportLogger();
await exportUneti();
await exportSecurity();
await exportI18n();
