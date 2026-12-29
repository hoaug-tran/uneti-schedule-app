use chrono::{Days, NaiveDate};
use indexmap::IndexMap;
use serde_json::{Value, json};

use crate::core::{
    date::{self, local_midnight_iso},
    js::{self, regex},
};

const DATE_CHARS: usize = 10;
const MAX_PERIOD: i64 = 30;
const DAYS_PER_WEEK: u64 = 7;
const DEFAULT_SHIFT: &str = "Sáng";
const EXAM_PREFIX: &str = "TC_SV_KetQuaHocTap_LichThiSinhVien_";

pub const TYPE_LECTURE: &str = "LT";
pub const TYPE_PRACTICE: &str = "TH";
pub const TYPE_ONLINE: &str = "Online";
pub const TYPE_EXAM: &str = "Thi";

pub type Weeks = IndexMap<String, Value>;

pub fn group_by_week(classes: &[Value], exams: &[Value], now: i64) -> Weeks {
    let mut grouped: IndexMap<NaiveDate, Vec<Value>> = IndexMap::new();
    for item in classes
        .iter()
        .map(class_item)
        .chain(exams.iter().map(exam_item))
    {
        if let Some(day) = item["day"].as_str().and_then(date::parse_ymd) {
            grouped
                .entry(date::start_of_week(day))
                .or_default()
                .push(item);
        }
    }
    grouped
        .into_iter()
        .map(|(monday, items)| (date::ymd(monday), week_entry(monday, items, now)))
        .collect()
}

pub fn week_entry(monday: NaiveDate, items: Vec<Value>, now: i64) -> Value {
    json!({
        "week_start": local_midnight_iso(monday),
        "data": items,
        "offsets": {
            "prev": dmy(monday - Days::new(DAYS_PER_WEEK)),
            "current": dmy(monday),
            "next": dmy(monday + Days::new(DAYS_PER_WEEK)),
        },
        "updated_at": now,
    })
}

fn dmy(day: NaiveDate) -> String {
    day.format("%d/%m/%Y").to_string()
}

fn day_of(value: &Value) -> String {
    js::text_or_empty(value).chars().take(DATE_CHARS).collect()
}

fn text_or(value: &Value, fallback: &str) -> Value {
    if js::truthy(value) {
        value.clone()
    } else {
        fallback.into()
    }
}

fn joined(parts: [&Value; 2]) -> String {
    parts
        .into_iter()
        .filter(|part| js::truthy(part))
        .map(js::text)
        .collect::<Vec<_>>()
        .join(" - ")
}

fn room_name(room: &str) -> String {
    regex!(r"^Phòng học\/", "i")
        .replace(room, "")
        .trim()
        .to_owned()
}

fn periods(from: &Value, to: &Value) -> Vec<i64> {
    let bound = |value: &Value| {
        let number = js::to_number(value);
        (number.fract() == 0.0).then_some(number as i64)
    };
    let to = if to.is_null() { from } else { to };
    match (bound(from), bound(to)) {
        (Some(from), Some(to)) if from >= 1 && to <= MAX_PERIOD => (from..=to).collect(),
        _ => Vec::new(),
    }
}

fn class_type(subject: &str, room: &str) -> &'static str {
    let (subject, room) = (subject.to_lowercase(), room.to_lowercase());
    let room_has = |words: &[&str]| words.iter().any(|word| room.contains(word));
    if subject.contains("thực hành") || room_has(&["th", "lab"]) {
        TYPE_PRACTICE
    } else if room_has(&["online", "zoom", "meet"]) {
        TYPE_ONLINE
    } else {
        TYPE_LECTURE
    }
}

fn class_item(item: &Value) -> Value {
    let subject = js::text_or_empty(&item["TenMonHoc"]);
    let room = js::text_or_empty(&item["TenPhong"]);
    json!({
        "day": day_of(&item["NgayBatDau"]),
        "session": text_or(&item["CaHoc"], DEFAULT_SHIFT),
        "subject": subject,
        "classInfo": joined([&item["TenLopHoc"], &item["MaLopHocPhan"]]),
        "periods": periods(&item["TuTiet"], &item["DenTiet"]),
        "room": room_name(&room),
        "teacher": text_or(&item["TenGiangVien"], ""),
        "type": class_type(&subject, &room),
        "raw": item,
    })
}

fn exam_item(item: &Value) -> Value {
    let field = |suffix: &str| &item[format!("{EXAM_PREFIX}{suffix}")];
    let kind = text_or(field("LoaiThi"), TYPE_EXAM);
    json!({
        "day": day_of(field("NgayThi")),
        "session": text_or(field("CaThi"), DEFAULT_SHIFT),
        "subject": text_or(field("TenMonHoc"), ""),
        "classInfo": joined([field("MaLopHocPhan"), &kind]),
        "periods": periods(field("TuTiet"), field("DenTiet")),
        "room": room_name(&js::text_or_empty(field("TenPhong"))),
        "teacher": "",
        "type": TYPE_EXAM,
        "raw": item,
    })
}
