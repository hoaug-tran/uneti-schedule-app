use serde_json::{Value, json};

use super::fields::attendance;
use crate::core::{format::number_of, js};

pub fn clean_text(value: &Value) -> Option<String> {
    if value.is_null() {
        return None;
    }
    let text = js::text(value).trim().to_owned();
    (!text.is_empty()).then_some(text)
}

pub fn safe_profile(user: &Value) -> Value {
    let profile = json!({
        "cohort": clean_text(&user["KhoaHoc"]),
        "faculty": clean_text(&user["Khoa"]),
        "major": clean_text(js::first_truthy(user, &["ChuyenNganh", "NganhHoc"])),
        "specialization": clean_text(&user["HT_DM_SinhVien_ChuyenNganh"]),
        "degreeLevel": clean_text(&user["BacDaoTao"]),
        "trainingType": clean_text(&user["LoaiHinhDaoTao"]),
        "campus": clean_text(&user["CoSo"]),
        "academicStatus": clean_text(&user["TrangThaiHocTap"]),
    });
    let has_details = profile
        .as_object()
        .is_some_and(|fields| fields.values().any(Value::is_string));
    if has_details { profile } else { Value::Null }
}

pub fn attendance_rows(rows: &Value) -> Value {
    let Some(rows) = rows.as_array() else {
        return Value::Null;
    };
    rows.iter()
        .filter_map(|row| {
            let count = |field: &str| js::num(number_of(&row[field]).unwrap_or(0.0));
            Some(json!({
                "semester": clean_text(&row[attendance::SEMESTER]),
                "classSectionId": clean_text(&row[attendance::CLASS_SECTION_ID]),
                "subjectName": clean_text(&row[attendance::SUBJECT_NAME])?,
                "lecturer": clean_text(&row[attendance::LECTURER]),
                "excused": count(attendance::EXCUSED),
                "unexcused": count(attendance::UNEXCUSED),
                "absentPeriods": count(attendance::ABSENT_PERIODS),
                "totalPeriods": count(attendance::TOTAL_PERIODS),
            }))
        })
        .collect()
}
