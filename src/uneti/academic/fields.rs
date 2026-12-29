pub const SUBJECT_ID: &str = "TC_SV_KetQuaHocTap_MaMonHoc";
pub const COURSE_ID: &str = "TC_SV_KetQuaHocTap_MaHocPhan";
pub const CLASS_SECTION_ID: &str = "TC_SV_KetQuaHocTap_MaLopHocPhan";
pub const SUBJECT_NAME: &str = "TC_SV_KetQuaHocTap_TenMonHoc";
pub const CREDITS: &str = "TC_SV_KetQuaHocTap_SoTinChi";
pub const LETTER: &str = "TC_SV_KetQuaHocTap_DiemChu";
pub const GRADE_POINT: &str = "TC_SV_KetQuaHocTap_DiemTinChi";
pub const FINAL_SCORE: &str = "TC_SV_KetQuaHocTap_DiemTongKet";
pub const EXCLUDED_FROM_GPA: &str = "TC_SV_KetQuaHocTap_KhongTinhDiemTBC";
pub const SEMESTER: &str = "TC_SV_KetQuaHocTap_HocKy";
pub const CLASS_NAME: &str = "TC_SV_KetQuaHocTap_TenLopHoc";

pub mod gpa {
    pub const SEMESTER_NAME: &str = "TC_SV_KetQuaHocTap_TenDot";
    pub const SEMESTER_10: &str = "TC_SV_KetQuaHocTap_DiemTrungBinhHocKy";
    pub const SEMESTER_4: &str = "TC_SV_KetQuaHocTap_DiemTrungBinhHocKy_He4";
    pub const CUMULATIVE_10: &str = "TC_SV_KetQuaHocTap_DiemTrungBinhTichLuy";
    pub const CUMULATIVE_4: &str = "TC_SV_KetQuaHocTap_DiemTrungBinhTichLuy_He4";
    pub const REGISTERED_CREDITS: &str = "TC_SV_KetQuaHocTap_TongTinChi_DangKy";
    pub const ACCUMULATED_CREDITS: &str = "TC_SV_KetQuaHocTap_TongTinChi_TichLuy";
    pub const DEBT_CREDITS: &str = "TC_SV_KetQuaHocTap_TongTinChi_No";
    pub const ACADEMIC_RANK: &str = "TC_SV_KetQuaHocTap_XepLoaiHocLuc_TichLuy";
    pub const TRAINING_POINT: &str = "TC_SV_KetQuaHocTap_DiemRenLuyen";
    pub const TRAINING_RANK: &str = "TC_SV_KetQuaHocTap_DiemRenLuyen_XepLoai";
}

pub mod attendance {
    pub const SEMESTER: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_TenDot";
    pub const CLASS_SECTION_ID: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_MaLopHocPhan";
    pub const SUBJECT_NAME: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_TenLopHocPhan";
    pub const LECTURER: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_TenGiangVien";
    pub const EXCUSED: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_CoPhep";
    pub const UNEXCUSED: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_KhongPhep";
    pub const ABSENT_PERIODS: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_SoTietNghi";
    pub const TOTAL_PERIODS: &str = "TC_SV_KetQuaHocTap_DiemDanhSinhVien_SoTiet";
}

pub mod curriculum {
    pub const COURSE_ID: &str = "TC_SV_ChuongTrinhKhung_MaHocPhan";
    pub const COURSE_NAME: &str = "TC_SV_ChuongTrinhKhung_TenHocPhan";
    pub const CREDITS: &str = "TC_SV_ChuongTrinhKhung_SoTinChi";
    pub const IN_GPA: &str = "TC_SV_ChuongTrinhKhung_IsTinhTBC";
    pub const COHORT: &str = "TC_SV_ChuongTrinhKhung_KhoaHoc";
    pub const MAJOR: &str = "TC_SV_ChuongTrinhKhung_NganhHoc";
    pub const CATEGORY: &str = "TC_SV_ChuongTrinhKhung_LoaiHocPhan";
    pub const TRACK: &str = "TC_SV_ChuongTrinhKhung_LoaiNganhHoc";
    pub const ROLE: &str = "TC_SV_ChuongTrinhKhung_LoaiMonHoc";
    pub const MANDATORY: &str = "TC_SV_ChuongTrinhKhung_BatBuoc";
}
