import { API_FIELDS as F } from "./api-fields.js";

export const STUDENT_ID = "23000000001";

export const USER = {
  MaSinhVien: STUDENT_ID,
  HoDem: "Nguyễn Văn",
  Ten: "An",
  KhoaHoc: "2023",
  Khoa: "Công nghệ thông tin",
  ChuyenNganh: "Mạng máy tính và truyền thông dữ liệu",
  HT_DM_SinhVien_ChuyenNganh: "Quản trị mạng",
  BacDaoTao: "Đại học",
  LoaiHinhDaoTao: "Chính quy",
  CoSo: "Hà Nội",
  TrangThaiHocTap: "Đang học",
};

const TERMS = [
  "Học kỳ 1 (2023 - 2024)",
  "Học kỳ 2 (2023 - 2024)",
  "Học kỳ phụ (2023 - 2024)",
  "Học kỳ 1 (2024 - 2025)",
  "Học kỳ 2 (2024 - 2025)",
  "Học kỳ 1 (2025 - 2026)",
];

const COURSES = [
  ["001535", "Triết học Mác - Lênin", 3, 0, 7.2],
  ["001101", "Toán cao cấp 1", 3, 0, 3.4],
  ["001201", "Tin học cơ sở", 3, 0, 8.6],
  ["001301", "Tiếng Anh 1", 3, 0, 6.1],
  ["000718", "Giáo dục thể chất 1", 1, 0, 7],
  ["000801", "Giáo dục quốc phòng - an ninh", 8, 0, 8],
  ["001102", "Toán cao cấp 2", 3, 1, 5.4],
  ["001401", "Vật lý đại cương", 3, 1, 4.2],
  ["001302", "Tiếng Anh 2", 3, 1, 5.5],
  ["001536", "Kinh tế chính trị Mác - Lênin", 2, 1, 7.9],
  ["001202", "Kỹ thuật lập trình", 4, 1, 8.5],
  ["001101", "Toán cao cấp 1", 3, 2, 6.3],
  ["001203", "Cấu trúc dữ liệu và giải thuật", 3, 3, 3.9],
  ["001204", "Cơ sở dữ liệu", 3, 3, 7.7],
  ["001205", "Mạng máy tính", 3, 3, 9.1],
  ["001537", "Chủ nghĩa xã hội khoa học", 2, 3, 6.9],
  ["001206", "Hệ điều hành", 3, 4, 7],
  ["001207", "Lập trình hướng đối tượng", 3, 4, 8.2],
  ["001208", "Thực hành mạng máy tính", 2, 4, 8.8],
  ["001401", "Vật lý đại cương", 3, 4, 7.1],
  ["001538", "Tư tưởng Hồ Chí Minh", 2, 5, 0],
  ["001209", "An toàn thông tin", 3, 5, 6.2],
  ["001210", "Quản trị hệ thống", 3, 5, null],
  ["001203", "Cấu trúc dữ liệu và giải thuật", 3, 5, null],
];

const BANDS = [
  [8.5, 4, "A"],
  [7.8, 3.5, "B+"],
  [7, 3, "B"],
  [6.3, 2.5, "C+"],
  [5.5, 2, "C"],
  [4.8, 1.5, "D+"],
  [4, 1, "D"],
  [3, 0.5, "F+"],
  [0, 0, "F"],
];

function gradeRow([code, name, credits, term, score], index) {
  const band = score === null ? null : BANDS.find(([min]) => score >= min);
  const row = {
    [F.GRADES_STUDENT_ID]: STUDENT_ID,
    [F.GRADES_COURSE_ID]: code,
    [F.GRADES_SUBJECT_ID]: `M${code}`,
    [F.GRADES_CLASS_SECTION_ID]: `0101${code}${String(index).padStart(2, "0")}`,
    [F.GRADES_SUBJECT_NAME]: name,
    [F.GRADES_CREDITS]: index % 3 ? credits : String(credits),
    [F.GRADES_LETTER]: band ? ` ${band[2]} ` : null,
    [F.GRADES_GRADE_POINT]: band ? band[1] : null,
    [F.GRADES_FINAL_SCORE]: score,
    [F.GRADES_EXCLUDED_GPA]: /Giáo dục/.test(name) ? 1 : 0,
    [F.GRADES_SEMESTER]: TERMS[term],
    [F.GRADES_CLASS_NAME]: "DHMT17A1HN",
    TC_SV_KetQuaHocTap_XetDuThi: "true",
    TC_SV_KetQuaHocTap_VangThi: code === "001538",
  };
  if (/Thực hành/.test(name)) {
    row.TC_SV_KetQuaHocTap_TenLoaiMonHoc = "Thực hành";
    row.TC_SV_KetQuaHocTap_DiemChuyenCan_ThucHanh = 9;
    row.TC_SV_KetQuaHocTap_DiemThucHanh1 = 8.5;
    row.TC_SV_KetQuaHocTap_DiemThucHanh2 = "8,9";
    row.TC_SV_KetQuaHocTap_DiemTBThucHanh = 8.8;
  } else {
    row.TC_SV_KetQuaHocTap_TenLoaiMonHoc = "Lý thuyết";
    row.TC_SV_KetQuaHocTap_DiemChuyenCan_LyThuyet = 10 - (index % 4);
    row.TC_SV_KetQuaHocTap_DiemHeSo11 = 7 + (index % 3);
    row.TC_SV_KetQuaHocTap_DiemHeSo12 = index % 2 ? "6,5" : null;
    row.TC_SV_KetQuaHocTap_DiemHeSo21 = 6 + (index % 4);
    if (score !== null) {
      row.TC_SV_KetQuaHocTap_DiemTBThuongKy = Math.min(10, score + 0.4);
      row.TC_SV_KetQuaHocTap_DiemThi1 = Math.max(0, score - 0.3);
    }
  }
  if (code === "001538") row.TC_SV_KetQuaHocTap_GhiChu1 = "Vắng thi";
  return row;
}

const SEMESTER_GPA = [
  [5, 6.1, 2.2, 7.05, 2.75, 57, 50, 5, "Khá", 86, "Tốt"],
  [4, 7.75, 3.1, 7.1, 2.8, 46, 41, 3, "Khá", 90, "Xuất sắc"],
  [3, 6.98, 2.7, 6.9, 2.62, 35, 27, 6, "Khá", 81, "Tốt"],
  [2, 6.3, 2.5, 6.75, 2.5, 27, 24, 0, "Khá", null, null],
  [1, 6.4, 2.45, 6.52, 2.41, 27, 24, 3, "Trung bình khá", 78, "Khá"],
  [0, 6.55, 2.2, 6.55, 2.2, 12, 9, 3, "Trung bình khá", 75, "Khá"],
];

export const GPA_ROWS = SEMESTER_GPA.map(
  ([term, s10, s4, c10, c4, reg, acc, debt, rank, point, trainingRank]) => ({
    [F.GPA_SEMESTER_NAME]: TERMS[term],
    [F.GPA_SEMESTER_10]: s10,
    [F.GPA_SEMESTER_4]: s4,
    [F.GPA_CUMULATIVE_10]: c10,
    [F.GPA_CUMULATIVE_4]: c4,
    [F.GPA_REGISTERED_CREDITS]: reg,
    [F.GPA_ACCUMULATED_CREDITS]: acc,
    [F.GPA_DEBT_CREDITS]: debt,
    [F.GPA_ACADEMIC_RANK]: rank,
    [F.GPA_TRAINING_POINT]: point,
    [F.GPA_TRAINING_RANK]: trainingRank,
  })
);

export const GRADE_ROWS = COURSES.map(gradeRow);

function curriculumRow(code, name, credits, isGpa, extra = {}) {
  return {
    [F.CURRICULUM_KHOA_HOC]: "2023",
    [F.CURRICULUM_NGANH_HOC]: "Mạng máy tính và truyền thông dữ liệu",
    [F.CURRICULUM_COURSE_ID]: code,
    [F.CURRICULUM_COURSE_NAME]: name,
    [F.CURRICULUM_CREDITS]: credits,
    [F.CURRICULUM_IS_GPA]: isGpa,
    [F.CURRICULUM_CATEGORY]: "Đại cương",
    [F.CURRICULUM_TRACK]: "Bắt buộc",
    [F.CURRICULUM_ROLE]: "Bắt buộc",
    [F.CURRICULUM_MANDATORY]: true,
    ...extra,
  };
}

const track = (name, role, semester) => ({
  [F.CURRICULUM_CATEGORY]: "Chuyên ngành riêng",
  [F.CURRICULUM_TRACK]: name,
  [F.CURRICULUM_ROLE]: role,
  HocKy: semester,
});

export const CURRICULUM_ROWS = [
  ...[...new Map(COURSES.map((course) => [course[0], course])).values()].map(
    ([code, name, credits, term], index) =>
      curriculumRow(code, name, credits, !/Giáo dục/.test(name), {
        HocKy: Math.min(8, term + 1),
        [F.CURRICULUM_MANDATORY]: index % 5 ? 1 : "true",
      })
  ),
  curriculumRow("001539", "Lịch sử Đảng Cộng sản Việt Nam", 2, true, {
    HocKy: 7,
  }),
  curriculumRow("001303", "Tiếng Anh chuyên ngành", 3, true, {
    HocKy: 6,
    [F.CURRICULUM_MANDATORY]: false,
  }),
  curriculumRow("000719", "Giáo dục thể chất 2", 1, false, { HocKy: 6 }),
];

export const MAJOR_ROWS = [
  curriculumRow("009001", "Khóa luận tốt nghiệp", 9, true, track("Quản trị mạng", "Khóa luận tốt nghiệp", 8)),
  curriculumRow("009002", "Học phần thay thế 1", 3, true, track("Quản trị mạng", "Môn học thay thế", 8)),
  curriculumRow("009003", "Quản trị mạng nâng cao", 3, true, track("Quản trị mạng", "Bắt buộc", 7)),
  curriculumRow("009010", "Phân tích mã độc", 3, true, track("An toàn thông tin", "Bắt buộc", 7)),
  curriculumRow("009011", "Khóa luận tốt nghiệp ATTT", 9, true, track("An toàn thông tin", "Khóa luận tốt nghiệp", 8)),
];

export const ATTENDANCE_ROWS = [
  ["Quản trị hệ thống", 1, 2, 9, 45],
  ["An toàn thông tin", 0, 0, 0, 45],
  ["Cấu trúc dữ liệu và giải thuật", 2, 4, "13,5", 45],
  ["", 0, 0, 0, 30],
].map(([name, excused, unexcused, absent, total]) => ({
  [F.ATTENDANCE_SEMESTER]: TERMS[5],
  [F.ATTENDANCE_CLASS_SECTION_ID]: "010100121022",
  [F.ATTENDANCE_SUBJECT_NAME]: name,
  [F.ATTENDANCE_LECTURER]: "Trần Thị B",
  [F.ATTENDANCE_EXCUSED]: excused,
  [F.ATTENDANCE_UNEXCUSED]: unexcused,
  [F.ATTENDANCE_ABSENT_PERIODS]: absent,
  [F.ATTENDANCE_TOTAL_PERIODS]: total,
}));

const day = (date) => `${date}T00:00:00`;
const lesson = (date, name, code, from, to, room, shift, extra = {}) => ({
  NgayBatDau: day(date),
  TenMonHoc: name,
  MaLopHocPhan: `0101${code}22`,
  TenLopHoc: "DHMT17A1HN",
  TuTiet: from,
  DenTiet: to,
  TenPhong: room,
  CaHoc: shift,
  TenGiangVien: "Trần Thị B",
  TenDot: TERMS[5],
  ...extra,
});

const weekly = (start, count, make) =>
  Array.from({ length: count }, (_, index) => {
    const date = new Date(`${start}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index * 7);
    return make(date.toISOString().slice(0, 10));
  });

export const SCHEDULE_ROWS = [
  lesson("2025-02-03", "Mạng máy tính", "001205", 1, 3, "Phòng học/A101", "Sáng", { TenDot: TERMS[4] }),
  ...weekly("2025-11-03", 6, (date) =>
    lesson(date, "Quản trị hệ thống", "001210", 1, 3, "Phòng học/HA8.201", "Sáng")
  ),
  ...weekly("2025-11-04", 6, (date) =>
    lesson(date, "Cấu trúc dữ liệu và giải thuật", "001203", 7, 9, "Phòng học/HA9.305", "Chiều")
  ),
  ...weekly("2025-11-05", 4, (date) =>
    lesson(date, "Thực hành quản trị hệ thống", "001211", "7", "11", "Lab 3", "Chiều", { SoTinChi: 2 })
  ),
  ...weekly("2025-11-06", 5, (date) =>
    lesson(date, "An toàn thông tin", "001209", 4, 6, "Online Zoom", "Sáng")
  ),
  ...weekly("2025-11-08", 3, (date) =>
    lesson(date, "Tiếng Anh chuyên ngành", "001303", 13, 15, "HA10.102", "Tối", { TenPhong: null })
  ),
  lesson("2025-11-22", "Thực hành phân tích thiết kế hệ thống thông tin quản lý doanh nghiệp vừa và nhỏ (học phần tự chọn chuyên ngành)", "001999", 5, 2, "HA1", "Sáng", { TenDot: TERMS[5] }),
  lesson("", "Không có ngày", "001998", 1, 2, "HA1", "Sáng", { NgayBatDau: "" }),
];

const exam = (date, name, code, from, to, room, kind) => ({
  TC_SV_KetQuaHocTap_LichThiSinhVien_NgayThi: date ? day(date) : null,
  TC_SV_KetQuaHocTap_LichThiSinhVien_TenMonHoc: name,
  TC_SV_KetQuaHocTap_LichThiSinhVien_MaLopHocPhan: `0101${code}22`,
  TC_SV_KetQuaHocTap_LichThiSinhVien_TuTiet: from,
  TC_SV_KetQuaHocTap_LichThiSinhVien_DenTiet: to,
  TC_SV_KetQuaHocTap_LichThiSinhVien_TenPhong: room,
  TC_SV_KetQuaHocTap_LichThiSinhVien_LoaiThi: kind,
  TC_SV_KetQuaHocTap_LichThiSinhVien_CaThi: null,
});

export const EXAM_ROWS = [
  exam("2025-11-20", "An toàn thông tin", "001209", 1, 2, "Phòng học/HA8.301", "Giữa kỳ"),
  exam("2025-12-15", "Quản trị hệ thống", "001210", 3, 4, "Phòng học/HA8.302", "Cuối kỳ"),
  exam("2025-12-18", "Cấu trúc dữ liệu và giải thuật", "001203", 7, 8, "HA9.101", null),
  exam(null, "Không có ngày", "001997", 1, 2, "HA1", null),
];

export function respond({ endpoint }) {
  const path = new URL(endpoint).pathname;
  if (path.endsWith("_ChiTiet")) return { body: GRADE_ROWS };
  if (path.endsWith("_DiemTrungBinhHocKy")) return { body: GPA_ROWS };
  if (path.endsWith("_LichHocSinhVien")) return { body: SCHEDULE_ROWS };
  if (path.endsWith("_LichThiSinhVien")) return { body: EXAM_ROWS };
  if (path.endsWith("_DiemDanhSinhVien")) return { body: ATTENDANCE_ROWS };
  if (path.endsWith("_ByKhoaNganh")) return { body: MAJOR_ROWS };
  return { body: CURRICULUM_ROWS };
}
