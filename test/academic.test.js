import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load.js";
import { API_FIELDS as F } from "../app/constants.js";
import * as session from "../app/fetcher/sessionState.js";
const logger = { info() {}, warn() {}, debug() {}, error() {} };
function mocks(call, save = async () => {}) {
  return {
    "./sessionState.js": session,
    "./supportApi.js": { callSupportApi: call },
    "./userStore.js": {
      getStudentId: async () => "STUDENT-A",
      loadUser: async () => ({ MaSinhVien: "STUDENT-A", Khoa: "CNTT" }),
    },
    "./academicDb.js": {
      loadAcademicResults: async () => null,
      saveAcademicResults: save,
    },
    "../utils/logger.js": { logger },
  };
}
test("academic preserves mapped course/grade rules, owner and deduplicated active requests", async () => {
  let writes = 0,
    calls = 0;
  const row = {
    [F.GRADES_COURSE_ID]: "C1",
    [F.GRADES_SUBJECT_NAME]: "Subject",
    [F.GRADES_CREDITS]: "3",
    [F.GRADES_LETTER]: "A",
    [F.GRADES_FINAL_SCORE]: 9,
    [F.GRADES_GRADE_POINT]: 4,
  };
  const mod = await loadSource(
    "app/fetcher/getAcademicResults.js",
    mocks(
      async ({ label }) => {
        calls++;
        return { body: label === "academic-grades" ? [row] : [] };
      },
      async (payload, options) => {
        writes++;
        assert.equal(options.owner, "STUDENT-A");
        assert.equal(payload.subjects[0].credits, 3);
      }
    )
  );
  const [first, second] = await Promise.all([
    mod.getAcademicResults(),
    mod.getAcademicResults(),
  ]);
  assert.equal(first, second);
  assert.equal(writes, 1);
  assert.equal(calls, 5);
  assert.equal(first.subjects[0].letter, "A");
  assert.equal(first.profile.faculty, "CNTT");
});

test("academic profile strips all PII and curriculum deduplicates retakes, extra specializations, and replacement courses", async () => {
  const mod = await loadSource(
    "app/fetcher/getAcademicResults.js",
    mocks(async () => ({ body: [] }))
  );

  const safeProfile = mod.extractSafeStudentProfile({
    MaSinhVien: "23100000001",
    HoDem: "Nguyen Van",
    Ten: "A",
    SoCMND: "001205000001",
    SoDienThoai: "0912345678",
    Email_TruongCap: "a@uneti.edu.vn",
    SoTaiKhoan: "123456789",
    KhoaHoc: "2023",
    Khoa: "Công nghệ thông tin",
    ChuyenNganh: "Mạng máy tính và truyền thông dữ liệu",
    HT_DM_SinhVien_ChuyenNganh: "Quản trị mạng",
    BacDaoTao: "Đại học",
    LoaiHinhDaoTao: "Chính quy",
    CoSo: "Hà Nội",
    TrangThaiHocTap: "Đang học",
  });
  assert.deepEqual(safeProfile, {
    cohort: "2023",
    faculty: "Công nghệ thông tin",
    major: "Mạng máy tính và truyền thông dữ liệu",
    specialization: "Quản trị mạng",
    degreeLevel: "Đại học",
    trainingType: "Chính quy",
    campus: "Hà Nội",
    academicStatus: "Đang học",
  });
  assert.equal("MaSinhVien" in safeProfile, false);
  assert.equal("SoCMND" in safeProfile, false);
  assert.equal("HoDem" in safeProfile, false);

  const summary = mod.computeCurriculumSummary({
    profile: safeProfile,
    ctkBody: [
      {
        [F.CURRICULUM_KHOA_HOC]: "2023",
        [F.CURRICULUM_NGANH_HOC]: "Mạng máy tính và truyền thông dữ liệu",
        [F.CURRICULUM_COURSE_ID]: "001535",
        [F.CURRICULUM_COURSE_NAME]: "Triết học",
        [F.CURRICULUM_CREDITS]: 3,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Đại cương",
        [F.CURRICULUM_TRACK]: "Bắt buộc",
        [F.CURRICULUM_ROLE]: "Bắt buộc",
      },
      {
        [F.CURRICULUM_COURSE_ID]: "001535",
        [F.CURRICULUM_COURSE_NAME]: "Triết học",
        [F.CURRICULUM_CREDITS]: 3,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Đại cương",
        [F.CURRICULUM_TRACK]: "Bắt buộc",
        [F.CURRICULUM_ROLE]: "Bắt buộc",
      },
      {
        [F.CURRICULUM_COURSE_ID]: "000718",
        [F.CURRICULUM_COURSE_NAME]: "Giáo dục thể chất 1",
        [F.CURRICULUM_CREDITS]: 1,
        [F.CURRICULUM_IS_GPA]: false,
        [F.CURRICULUM_CATEGORY]: "Đại cương",
        [F.CURRICULUM_TRACK]: "Bắt buộc",
        [F.CURRICULUM_ROLE]: "Bắt buộc",
      },
    ],
    majorCtkBody: [
      {
        [F.CURRICULUM_COURSE_ID]: "009001",
        [F.CURRICULUM_COURSE_NAME]: "Khóa luận tốt nghiệp",
        [F.CURRICULUM_CREDITS]: 9,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Chuyên ngành riêng",
        [F.CURRICULUM_TRACK]: "Quản trị mạng",
        [F.CURRICULUM_ROLE]: "Khóa luận tốt nghiệp",
      },
      {
        [F.CURRICULUM_COURSE_ID]: "009002",
        [F.CURRICULUM_COURSE_NAME]: "Học phần thay thế 1",
        [F.CURRICULUM_CREDITS]: 3,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Chuyên ngành riêng",
        [F.CURRICULUM_TRACK]: "Quản trị mạng",
        [F.CURRICULUM_ROLE]: "Môn học thay thế",
      },
      {
        [F.CURRICULUM_COURSE_ID]: "009010",
        [F.CURRICULUM_COURSE_NAME]: "Phân tích mã độc",
        [F.CURRICULUM_CREDITS]: 3,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Chuyên ngành riêng",
        [F.CURRICULUM_TRACK]: "An toàn thông tin",
        [F.CURRICULUM_ROLE]: "Bắt buộc",
      },
    ],
  });
  assert.equal(summary.totalRequiredCredits, 12);
  assert.equal(summary.nonGpaCredits, 1);
  assert.equal(summary.totalProgramCredits, 13);
  assert.equal(summary.specialization, "Quản trị mạng");
  assert.deepEqual(summary.availableSpecializations, [
    "Quản trị mạng",
    "An toàn thông tin",
  ]);

  const otherMajor = mod.computeCurriculumSummary({
    profile: {
      cohort: "2021",
      faculty: "Kế toán",
      major: "Kế toán doanh nghiệp",
      degreeLevel: "Đại học",
      trainingType: "Chính quy",
    },
    ctkBody: [
      {
        [F.CURRICULUM_KHOA_HOC]: "2021",
        [F.CURRICULUM_NGANH_HOC]: "Kế toán doanh nghiệp",
        [F.CURRICULUM_COURSE_ID]: "KT101",
        [F.CURRICULUM_COURSE_NAME]: "Nguyên lý kế toán",
        [F.CURRICULUM_CREDITS]: 3,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Chuyên ngành cơ sở",
      },
      {
        [F.CURRICULUM_COURSE_ID]: "KT901",
        [F.CURRICULUM_COURSE_NAME]: "Khóa luận kế toán",
        [F.CURRICULUM_CREDITS]: 7,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Chuyên ngành riêng",
        [F.CURRICULUM_TRACK]: "Kế toán kiểm toán",
        [F.CURRICULUM_ROLE]: "Khóa luận tốt nghiệp",
      },
    ],
    majorCtkBody: [
      {
        [F.CURRICULUM_COURSE_ID]: "KT_EXTRA",
        [F.CURRICULUM_COURSE_NAME]: "Học phần tự chọn ngoài khung SV",
        [F.CURRICULUM_CREDITS]: 30,
        [F.CURRICULUM_IS_GPA]: true,
        [F.CURRICULUM_CATEGORY]: "Tự chọn",
      },
    ],
  });
  assert.equal(otherMajor.cohort, "2021");
  assert.equal(otherMajor.major, "Kế toán doanh nghiệp");
  assert.equal(otherMajor.totalRequiredCredits, 10);
  assert.equal(otherMajor.totalProgramCredits, 10);
});
test("academic response after session change cannot persist", async () => {
  let release, entered;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  let writes = 0;
  const mod = await loadSource(
    "app/fetcher/getAcademicResults.js",
    mocks(
      async () => {
        entered();
        await gate;
        return { body: [] };
      },
      async () => {
        writes++;
      }
    )
  );
  const request = mod.getAcademicResults();
  await started;
  session.invalidateSession();
  release();
  await assert.rejects(request, /Session changed/);
  assert.equal(writes, 0);
});
test("invalid academic payload rejects without overwriting cached data", async () => {
  let writes = 0;
  const mod = await loadSource(
    "app/fetcher/getAcademicResults.js",
    mocks(
      async () => ({ body: "not an array" }),
      async () => {
        writes++;
      }
    )
  );
  await assert.rejects(mod.getAcademicResults(), /Invalid academic response/);
  assert.equal(writes, 0);
});

test("attendance rows keep counts and drop rows without a course", async () => {
  const { normalizeAttendance } = await loadSource(
    "app/fetcher/getAcademicResults.js",
    mocks(async () => ({ body: [] }))
  );
  assert.equal(normalizeAttendance(undefined), null);
  assert.deepEqual(
    normalizeAttendance([
      {
        [F.ATTENDANCE_SEMESTER]: "1 (2026 - 2027)",
        [F.ATTENDANCE_SUBJECT_NAME]: "Mạng máy tính",
        [F.ATTENDANCE_UNEXCUSED]: 3,
        [F.ATTENDANCE_ABSENT_PERIODS]: 15,
        [F.ATTENDANCE_TOTAL_PERIODS]: 30,
      },
      {},
    ]),
    [
      {
        semester: "1 (2026 - 2027)",
        classSectionId: null,
        subjectName: "Mạng máy tính",
        lecturer: null,
        excused: 0,
        unexcused: 3,
        absentPeriods: 15,
        totalPeriods: 30,
      },
    ]
  );
});
