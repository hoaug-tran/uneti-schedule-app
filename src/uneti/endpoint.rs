use reqwest::Url;

const RESULTS_API: &str = "https://apiv3.uneti.edu.vn/api/SP_TC_SV_KetQuaHocTap_TiepNhan/";
const MAJOR_API: &str = "https://apiv3.uneti.edu.vn/api/SP_MC_DT_ChuyenNganh/";
pub const STUDENT_PARAM: &str = "TC_SV_KetQuaHocTap_MaSinhVien";
pub const CURRICULUM_STUDENT_PARAM: &str = "MaSinhVien";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Endpoint {
    Schedule,
    Exams,
    Grades,
    SemesterGpa,
    Attendance,
    Curriculum,
    EquivalentCurriculum,
    MajorCurriculum,
}

impl Endpoint {
    pub fn label(self) -> &'static str {
        match self {
            Self::Schedule => "schedule-classes",
            Self::Exams => "schedule-exams",
            Self::Grades => "academic-grades",
            Self::SemesterGpa => "academic-gpa",
            Self::Attendance => "academic-attendance",
            Self::Curriculum => "academic-curriculum-fallback",
            Self::EquivalentCurriculum => "academic-curriculum",
            Self::MajorCurriculum => "academic-major-curriculum",
        }
    }

    fn address(self) -> (&'static str, &'static str) {
        match self {
            Self::Schedule => (RESULTS_API, "EDU_Load_Para_MaSinhVien_LichHocSinhVien"),
            Self::Exams => (RESULTS_API, "EDU_Load_Para_MaSinhVien_LichThiSinhVien"),
            Self::Grades => (RESULTS_API, "EDU_Load_Para_MaSinhVien_ChiTiet"),
            Self::SemesterGpa => (RESULTS_API, "EDU_Load_Para_MaSinhVien_DiemTrungBinhHocKy"),
            Self::Attendance => (RESULTS_API, "EDU_Load_Para_MaSinhVien_DiemDanhSinhVien"),
            Self::Curriculum => (RESULTS_API, "ChuongTrinhKhung_Load_ByMaSinhVien"),
            Self::EquivalentCurriculum => (
                RESULTS_API,
                "ChuongTrinhKhung_MonTuongDuong_Load_ByMaSinhVien",
            ),
            Self::MajorCurriculum => (MAJOR_API, "ChuongTrinhKhung_Load_ByKhoaNganh"),
        }
    }

    pub fn url(self, params: &[(&str, &str)]) -> Url {
        let (base, operation) = self.address();
        let mut url = Url::parse(base)
            .and_then(|base| base.join(operation))
            .expect("valid endpoint");
        url.query_pairs_mut().extend_pairs(params);
        let query = url.query().unwrap_or_default().replace('+', "%20");
        url.set_query(Some(&query));
        url
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_parameters_like_encode_uri_component() {
        let url = Endpoint::MajorCurriculum.url(&[("KhoaHoc", "2023"), ("NganhHoc", "Mạng + dữ")]);
        assert_eq!(
            url.as_str(),
            "https://apiv3.uneti.edu.vn/api/SP_MC_DT_ChuyenNganh/ChuongTrinhKhung_Load_ByKhoaNganh?KhoaHoc=2023&NganhHoc=M%E1%BA%A1ng%20%2B%20d%E1%BB%AF"
        );
    }
}
