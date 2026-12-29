use chrono::NaiveDate;
use indexmap::IndexSet;
use serde_json::{Value, json};

use super::{
    rows::{
        Today, count_by, course_asked, day_label, day_of, describe, distance_text, has_ended,
        is_exam, kind_of, line_of, rows_of_course, sort_by_time, weekday_of,
    },
    weeks::{all_rows, last_saved_day, read_weeks},
};
use crate::{
    ai::{
        dates::{DateRange, resolve_dates, shift},
        text::fold,
        tools::{
            Context, Records,
            common::{has, joined, show},
        },
    },
    core::{
        date::{parse_ymd, start_of_week, week_key, ymd},
        error::Result,
        js::{self, RegexExt, regex, text_or_empty},
    },
};

const DAYS_PER_WEEK: i64 = 7;
const MAX_RANGE_DAYS: i64 = 370;
const MAX_FREE_DAYS_RANGE: i64 = 13;
const MAX_ITEMS: usize = 30;
const MAX_LISTED: usize = 17;
const MAX_MISSING_WEEKS: usize = 8;

const BAD_RELATIVE_DAY: &str = "Tham số ngày tương đối không hợp lệ.";
const BAD_RANGE: &str = "Khoảng ngày không hợp lệ (cần định dạng YYYY-MM-DD, ngày bắt đầu ≤ ngày kết thúc và không quá một năm).";

fn relative_range(name: &str, today: NaiveDate) -> Option<DateRange> {
    let day = |offset| {
        let day = shift(today, offset);
        (day, day)
    };
    let week = |offset| {
        let monday = shift(start_of_week(today), offset * DAYS_PER_WEEK);
        (monday, shift(monday, DAYS_PER_WEEK - 1))
    };
    let (from, to) = match name {
        "yesterday" => day(-1),
        "today" => day(0),
        "tomorrow" => day(1),
        "day_after_tomorrow" => day(2),
        "last_week" => week(-1),
        "this_week" => week(0),
        "next_week" => week(1),
        _ => return None,
    };
    Some(DateRange {
        from,
        to,
        days: None,
    })
}

fn default_end(from: NaiveDate, today: NaiveDate, last_day: Option<NaiveDate>) -> NaiveDate {
    last_day
        .filter(|last| *last >= today)
        .unwrap_or_else(|| shift(from, DAYS_PER_WEEK - 1))
}

fn asked_range(
    args: &Value,
    context: &Context,
    today: NaiveDate,
    last_day_of_course: Option<NaiveDate>,
) -> Result<DateRange, &'static str> {
    if let Some(range) = context
        .is_only_call
        .then(|| resolve_dates(context.message, today))
        .flatten()
    {
        return Ok(range);
    }
    let relative = text_or_empty(&args["relativeDay"]);
    if !relative.is_empty() {
        return relative_range(&relative, today).ok_or(BAD_RELATIVE_DAY);
    }
    let (from, to) = match text_or_empty(&args["from"]) {
        from if from.is_empty() => (
            Some(today),
            Some(default_end(today, today, last_day_of_course)),
        ),
        from => {
            let to = text_or_empty(&args["to"]);
            let to = if to.is_empty() { &from } else { &to };
            (parse_ymd(&from), parse_ymd(to))
        }
    };
    match (from, to) {
        (Some(from), Some(to)) if from <= to && (to - from).num_days() <= MAX_RANGE_DAYS => {
            Ok(DateRange {
                from,
                to,
                days: None,
            })
        }
        _ => Err(BAD_RANGE),
    }
}

fn week_keys(range: &DateRange) -> Vec<String> {
    let first = start_of_week(range.from);
    (0..)
        .map(|week| shift(first, week * DAYS_PER_WEEK))
        .take_while(|monday| *monday <= range.to)
        .map(week_key)
        .collect()
}

fn missing_message(missing: &[&str], last_day: Option<NaiveDate>) -> String {
    match last_day.map(ymd).filter(|last| missing[0] > last.as_str()) {
        Some(last) => format!(
            "Lịch đã tải từ cổng trường chỉ có đến {last}, chưa có lịch tuần {}. Không thể kết luận là nghỉ học; Trường có thể chưa xếp lịch, hãy làm mới lịch để kiểm tra lại.",
            missing[0]
        ),
        None => format!(
            "Chưa có dữ liệu lịch học tuần {} trong bộ nhớ đệm. Không thể kết luận là nghỉ học; hãy mở và làm mới lịch tuần này.",
            missing[..missing.len().min(MAX_MISSING_WEEKS)].join(", ")
        ),
    }
}

fn past_teachers(records: &Records, course: &str) -> IndexSet<String> {
    rows_of_course(all_rows(&records.weeks), course)
        .into_iter()
        .map(|row| text_or_empty(&row["teacher"]))
        .filter(|teacher| !teacher.is_empty())
        .collect()
}

fn free_days(range: &DateRange, busy: &[&Value]) -> Vec<String> {
    if (range.to - range.from).num_days() > MAX_FREE_DAYS_RANGE {
        return Vec::new();
    }
    range
        .from
        .iter_days()
        .take_while(|day| *day <= range.to)
        .filter(|day| range.includes(*day))
        .filter(|day| !busy.iter().any(|row| day_of(row) == ymd(*day)))
        .map(day_label)
        .collect()
}

pub fn lookup(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let today = Today::new(context.now.local);
    let course = course_asked(&args["courseQuery"], today.date);
    let last_day = last_saved_day(&records.weeks);
    let range = match asked_range(
        args,
        context,
        today.date,
        last_day.filter(|_| course.is_some()),
    ) {
        Ok(range) => range,
        Err(message) => return Ok(json!({ "error": message })),
    };
    if (range.to - range.from).num_days() > MAX_RANGE_DAYS {
        return Ok(json!({ "error": BAD_RANGE }));
    }

    let keys = week_keys(&range);
    let saved = read_weeks(&records.weeks, &keys);
    let missing = &saved.missing[..saved.missing.len().min(MAX_MISSING_WEEKS)];
    if saved.missing.len() == keys.len() {
        return Ok(json!({
            "cacheAvailable": false,
            "from": ymd(range.from),
            "to": ymd(range.to),
            "week": missing[0],
            "missingWeeks": missing,
            "error": missing_message(&saved.missing, last_day),
        }));
    }

    let wanted = args["type"].as_str().unwrap_or_default();
    let typed: Vec<&Value> = saved
        .rows
        .iter()
        .copied()
        .filter(|row| parse_ymd(day_of(row)).is_some_and(|day| range.includes(day)))
        .filter(|row| match wanted {
            "exam" => is_exam(row),
            "class" => !is_exam(row),
            _ => true,
        })
        .collect();
    let mut found = match &course {
        Some(course) => rows_of_course(typed.clone(), course),
        None => typed.clone(),
    };
    sort_by_time(&mut found);

    let with_link = regex!(r"\b(link|meet|zoom|online|truc tuyen)\b").test(&fold(context.message));
    let next = found.iter().find(|row| !has_ended(row, &today));
    let items: Vec<Value> = found
        .iter()
        .take(MAX_ITEMS)
        .map(|row| describe(row, &today, with_link))
        .collect();
    let mut result = json!({
        "cacheAvailable": true,
        "today": format!("{}, {}", today.label(), today.clock),
        "from": ymd(range.from),
        "to": ymd(range.to),
        "totalFound": found.len(),
        "countByKind": count_by(&found, kind_of),
        "next": next.map(|row| describe(row, &today.at_midnight(), with_link)),
        "items": items,
        "stale": saved.is_stale,
        "updatedAt": saved.updated_at,
    });
    if range.from == range.to {
        result["weekday"] = weekday_of(range.from).into();
    }
    if let Some(days) = &range.days {
        result["days"] = days.iter().copied().map(ymd).collect();
    }
    if found.len() > 1 {
        result["countBySubject"] = json!(count_by(&found, |row| show(row, "subject")));
    }
    if found.len() > MAX_ITEMS {
        result["itemsShown"] = MAX_ITEMS.into();
    }
    if !missing.is_empty() {
        result["missingWeeks"] = json!(missing);
    }
    match course {
        Some(course) => {
            let teachers = if found.is_empty() {
                past_teachers(records, &course)
            } else {
                IndexSet::new()
            };
            if !teachers.is_empty() {
                result["pastTeachers"] = json!(teachers);
            }
            result["query"] = course.into();
        }
        None => result["daysWithoutClass"] = free_days(&range, &typed).into(),
    }
    Ok(result)
}

fn counts_text(counts: &Value) -> String {
    counts
        .as_object()
        .into_iter()
        .flatten()
        .map(|(name, count)| format!("{name}: {}", js::text(count)))
        .collect::<Vec<_>>()
        .join("; ")
}

pub fn facts(result: &Value) -> Vec<String> {
    if has(result, "error") {
        return vec![show(result, "error")];
    }
    let is_one_day = result["from"] == result["to"];
    let span = if is_one_day {
        format!("{} {}", show(result, "weekday"), show(result, "from"))
    } else {
        format!("Từ {} đến {}", show(result, "from"), show(result, "to"))
    };
    let items = js::items(&result["items"]);
    let mut facts = Vec::new();
    if items.is_empty() {
        let course = if has(result, "query") {
            format!(" khớp \"{}\"", show(result, "query"))
        } else {
            String::new()
        };
        facts.push(format!(
            "{span} không có tiết học hay lịch thi nào{course}."
        ));
        if has(result, "pastTeachers") {
            facts.push(format!(
                "Giảng viên từng dạy {}: {}.",
                show(result, "query"),
                joined(&result["pastTeachers"], ", ")
            ));
        }
    } else {
        facts.push(format!(
            "{span}: {} buổi ({}).",
            show(result, "totalFound"),
            counts_text(&result["countByKind"])
        ));
        if has(result, "countBySubject") {
            facts.push(format!(
                "Số buổi theo môn: {}.",
                counts_text(&result["countBySubject"])
            ));
        }
        if has(result, "next") {
            let next = &result["next"];
            facts.push(format!(
                "Buổi sắp tới gần nhất: {}, {}.",
                line_of(next),
                distance_text(&next["daysFromToday"])
            ));
        }
        let listed = items.iter().take(MAX_LISTED);
        facts.extend(listed.map(|row| format!("{}.", line_of(row))));
    }
    if items.len() > MAX_LISTED {
        facts.push(format!(
            "Danh sách trên mới gồm {MAX_LISTED} buổi đầu trong {} buổi.",
            show(result, "totalFound")
        ));
    }
    if !js::items(&result["daysWithoutClass"]).is_empty() && !is_one_day {
        facts.push(format!(
            "Ngày trống lịch: {}.",
            joined(&result["daysWithoutClass"], ", ")
        ));
    }
    if has(result, "missingWeeks") {
        facts.push(format!(
            "Chưa có dữ liệu lịch các tuần: {}.",
            joined(&result["missingWeeks"], ", ")
        ));
    }
    facts
}
