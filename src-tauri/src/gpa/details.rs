use serde_json::{Value, json};

use super::{
    scale::grade_of_score,
    subject::{
        credits_of, final_score_of, grade_point_field, is_attempt_failed, is_attempt_pending,
        is_blank, is_gpa_subject,
    },
};
use crate::core::{
    format::number_of,
    js::{self, num, opt_num},
};

const RAW_PREFIX: &str = "TC_SV_KetQuaHocTap_";
const MAX_COMPONENT_SCORES: usize = 9;
const MAX_SKILL_EXAMS: usize = 4;

fn raw_field<'a>(raw: &'a Value, suffix: &str) -> &'a Value {
    let full = &raw[format!("{RAW_PREFIX}{suffix}")];
    if !is_blank(full) {
        return full;
    }
    match &raw[suffix] {
        value if is_blank(value) => &Value::Null,
        value => value,
    }
}

fn raw_number(raw: &Value, suffix: &str) -> Option<f64> {
    number_of(raw_field(raw, suffix))
}

fn raw_bool(raw: &Value, suffix: &str) -> Option<bool> {
    let value = raw_field(raw, suffix);
    if value.is_null() {
        return None;
    }
    if js::is_yes(value) {
        return Some(true);
    }
    let is_no = value.as_f64() == Some(0.0)
        || value.as_str() == Some("0")
        || js::text(value).eq_ignore_ascii_case("false");
    is_no.then_some(false)
}

fn indexed_scores(raw: &Value, prefix: &str, max: usize) -> Vec<Value> {
    (1..=max)
        .filter_map(|index| {
            let value = raw_number(raw, &format!("{prefix}{index}"))?;
            Some(json!({ "index": index, "value": num(value) }))
        })
        .collect()
}

pub fn extract_course_score_details(subject: &Value) -> Value {
    let raw = &subject["raw"];
    let final_score =
        number_of(final_score_of(subject)).or_else(|| raw_number(raw, "DiemTongKet"));
    let banded = final_score.and_then(grade_of_score);
    let grade_point = number_of(grade_point_field(subject))
        .or_else(|| raw_number(raw, "DiemTinChi"))
        .or(banded.map(|grade| grade.point));
    let label = |key: &str, suffix: &str| {
        let own = &subject[key];
        let value = if js::truthy(own) {
            own
        } else {
            raw_field(raw, suffix)
        };
        js::text_or_empty(value).trim().to_owned()
    };
    let raw_text = |suffix: &str| js::text_or_empty(raw_field(raw, suffix)).trim().to_owned();
    let letter = match label("letter", "DiemChu") {
        letter if letter.is_empty() && !js::truthy(&subject["letter"]) => {
            banded.map_or("", |grade| grade.letter).to_owned()
        }
        letter => letter.to_uppercase(),
    };
    let mut notes = vec![raw_text("GhiChu1"), raw_text("GhiChu2")];
    notes.retain(|note| !note.is_empty());
    notes.dedup();

    json!({
        "courseId": label("courseId", "MaHocPhan"),
        "subjectId": label("subjectId", "MaMonHoc"),
        "classSectionId": label("classSectionId", "MaLopHocPhan"),
        "className": label("className", "TenLopHoc"),
        "subjectName": label("subjectName", "TenMonHoc"),
        "credits": num(credits_of(subject).or_else(|| raw_number(raw, "SoTinChi")).unwrap_or(0.0)),
        "semester": label("semester", "HocKy"),
        "academicYear": raw_text("NamHoc"),
        "courseType": raw_text("TenLoaiMonHoc"),
        "excludedFromGpa": !is_gpa_subject(subject),
        "isPending": is_attempt_pending(subject),
        "isFailed": is_attempt_failed(subject),
        "attendance": {
            "theory": opt_num(raw_number(raw, "DiemChuyenCan_LyThuyet")),
            "practice": opt_num(raw_number(raw, "DiemChuyenCan_ThucHanh")),
            "rollCall": opt_num(raw_number(raw, "DiemDanh")),
        },
        "coef1": indexed_scores(raw, "DiemHeSo1", MAX_COMPONENT_SCORES),
        "coef2": indexed_scores(raw, "DiemHeSo2", MAX_COMPONENT_SCORES),
        "practice": indexed_scores(raw, "DiemThucHanh", MAX_COMPONENT_SCORES),
        "avgPractice": opt_num(raw_number(raw, "DiemTBThucHanh")),
        "avgProcess": opt_num(raw_number(raw, "DiemTBThuongKy")),
        "exam1": opt_num(raw_number(raw, "DiemThi1")),
        "exam2": opt_num(raw_number(raw, "DiemThi2")),
        "examFinal": opt_num(raw_number(raw, "DiemThi")),
        "skillExams": indexed_scores(raw, "DiemThiKyNang", MAX_SKILL_EXAMS),
        "final1": opt_num(raw_number(raw, "DiemTongKet1")),
        "final2": opt_num(raw_number(raw, "DiemTongKet2")),
        "finalScore": opt_num(final_score),
        "gradePoint": opt_num(grade_point),
        "letter": letter,
        "rank": raw_text("XepLoai"),
        "absent": raw_bool(raw, "VangThi") == Some(true),
        "examEligible": raw_bool(raw, "XetDuThi"),
        "notes": notes,
    })
}
