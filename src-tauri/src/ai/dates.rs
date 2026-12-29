use std::{collections::BTreeSet, sync::LazyLock};

use chrono::{Datelike, Days, Months, NaiveDate, TimeDelta};
use regress::{Match, Regex};

use super::text::normalize_query;
use crate::core::{
    date::start_of_week,
    js::{RegexExt, regex},
};

const DAYS_PER_WEEK: i64 = 7;
const SATURDAY: u32 = 6;
const SUNDAY: u32 = 7;
const CENTURY: i32 = 2000;
const HALF_MONTH_DAYS: i64 = 15;

const ENGLISH_MONTHS: [(&str, u32); 11] = [
    ("january", 1),
    ("february", 2),
    ("march", 3),
    ("april", 4),
    ("june", 6),
    ("july", 7),
    ("august", 8),
    ("september", 9),
    ("october", 10),
    ("november", 11),
    ("december", 12),
];

const LUNAR_NEW_YEARS: [(i32, u32, u32); 5] = [
    (2027, 2, 6),
    (2028, 1, 26),
    (2029, 2, 13),
    (2030, 2, 2),
    (2031, 1, 23),
];

static ENGLISH_DATE: LazyLock<Regex> = LazyLock::new(|| {
    let names = ENGLISH_MONTHS.map(|(name, _)| name).join("|");
    Regex::new(&format!(r"\b({names}) (\d{{1,2}})\b")).expect("valid pattern")
});

#[derive(Debug, Clone, PartialEq)]
pub struct DateRange {
    pub from: NaiveDate,
    pub to: NaiveDate,
    pub days: Option<Vec<NaiveDate>>,
}

impl DateRange {
    pub fn includes(&self, day: NaiveDate) -> bool {
        match &self.days {
            Some(days) => days.contains(&day),
            None => (self.from..=self.to).contains(&day),
        }
    }
}

pub fn shift(day: NaiveDate, days: i64) -> NaiveDate {
    day.checked_add_signed(TimeDelta::days(days)).unwrap_or(day)
}

fn number<T: std::str::FromStr>(found: &Match, text: &str, index: usize) -> Option<T> {
    text[found.group(index)?].parse().ok()
}

fn first_of_month(day: NaiveDate) -> NaiveDate {
    day - Days::new(day.day0().into())
}

fn month_of(day: NaiveDate) -> (NaiveDate, NaiveDate) {
    let first = first_of_month(day);
    (first, shift(first + Months::new(1), -1))
}

fn calendar_date(day: u32, month: u32, year: Option<i32>, today: NaiveDate) -> Option<NaiveDate> {
    let on = |year| NaiveDate::from_ymd_opt(year, month, day);
    match year {
        Some(year) if year != 0 => on(if year < 100 { CENTURY + year } else { year }),
        _ => [-1, 0, 1]
            .iter()
            .filter_map(|offset| on(today.year() + offset))
            .min_by_key(|date| (*date - today).num_days().abs()),
    }
}

fn next_lunar_new_year(today: NaiveDate) -> Option<NaiveDate> {
    LUNAR_NEW_YEARS
        .iter()
        .filter_map(|(year, month, day)| NaiveDate::from_ymd_opt(*year, *month, *day))
        .find(|date| *date > today)
}

fn week_offset(text: &str) -> Option<i64> {
    if regex!(r"\btuan (?:sau|toi) nua\b").test(text) {
        Some(2)
    } else if regex!(r"\btuan (?:sau|toi|ke tiep)\b").test(text) {
        Some(1)
    } else if regex!(r"\btuan (?:truoc|vua roi|vua qua)\b").test(text) {
        Some(-1)
    } else {
        regex!(r"\btuan nay\b").test(text).then_some(0)
    }
}

fn month_offset(text: &str) -> Option<i32> {
    if regex!(r"\bthang (?:sau|toi)\b").test(text) {
        Some(1)
    } else if regex!(r"\bthang truoc\b").test(text) {
        Some(-1)
    } else {
        regex!(r"\bthang nay\b").test(text).then_some(0)
    }
}

fn weekday_number(word: &str) -> Option<u32> {
    ["hai", "ba", "tu", "nam", "sau", "bay"]
        .iter()
        .position(|name| *name == word)
        .map(|index| index as u32 + 1)
}

fn weekdays_in(text: &str) -> BTreeSet<u32> {
    let named = regex!(
        r"(?<!\b(?:lan|nam|chuong trinh|nganh|ky|mon|bang) )\bthu (?:([2-7])\b(?!\s*[%/]|\s*(?:tin|mon|ky))|(hai|ba|tu|nam|sau|bay)\b)"
    );
    let mut days: BTreeSet<u32> = named
        .find_iter(text)
        .filter_map(|found| match number::<u32>(&found, text, 1) {
            Some(digit) => Some(digit - 1),
            None => weekday_number(&text[found.group(2)?]),
        })
        .collect();
    if regex!(r"\bchu nhat\b|\bcn\b").test(text) {
        days.insert(SUNDAY);
    }
    if regex!(r"\bcuoi tuan\b").test(text) {
        days.extend([SATURDAY, SUNDAY]);
    }
    days
}

struct Reader {
    text: String,
    today: NaiveDate,
    ranges: Vec<(NaiveDate, NaiveDate)>,
}

impl Reader {
    fn new(message: &str, today: NaiveDate) -> Self {
        let query = normalize_query(message);
        let text = ENGLISH_DATE.replace_all_with(&query, |found| {
            let name = &query[found.group(1).expect("month name")];
            let month = ENGLISH_MONTHS.iter().find(|(month, _)| *month == name);
            format!(
                "{}/{}",
                &query[found.group(2).expect("day")],
                month.map_or(0, |(_, number)| *number)
            )
        });
        Self {
            text,
            today,
            ranges: Vec::new(),
        }
    }

    fn says(&self, pattern: &Regex) -> bool {
        pattern.test(&self.text)
    }

    fn add_day(&mut self, day: NaiveDate) {
        self.ranges.push((day, day));
    }

    fn take_dates(&mut self, pattern: &Regex, read: impl Fn(&Match, &str) -> Option<NaiveDate>) {
        let mut rest = String::with_capacity(self.text.len());
        let mut end = 0;
        let mut found_days = Vec::new();
        for found in pattern.find_iter(&self.text) {
            let Some(day) = read(&found, &self.text) else {
                continue;
            };
            found_days.push((day, day));
            rest.push_str(&self.text[end..found.start()]);
            rest.push(' ');
            end = found.end();
        }
        rest.push_str(&self.text[end..]);
        self.text = rest;
        self.ranges.extend(found_days);
    }

    fn read_explicit_dates(&mut self) {
        let today = self.today;
        self.take_dates(regex!(r"\b(\d{4})-(\d{2})-(\d{2})\b"), |found, text| {
            calendar_date(
                number(found, text, 3)?,
                number(found, text, 2)?,
                number(found, text, 1),
                today,
            )
        });
        self.take_dates(
            regex!(
                r"(?<!\b(?:diem|duoc|dat) )\b(\d{1,2})\s*(?:\/|-|thang)\s*(\d{1,2})(?:\s*(?:\/|-|nam)\s*(\d{4}|\d{2}))?\b(?!\s*(?:%|tin|mon|diem|cau))"
            ),
            |found, text| {
                let raw = &text[found.range()];
                (raw.contains('/') || raw.contains("thang"))
                    .then(|| {
                        calendar_date(
                            number(found, text, 1)?,
                            number(found, text, 2)?,
                            number(found, text, 3),
                            today,
                        )
                    })
                    .flatten()
            },
        );
    }

    fn read_months(&mut self) {
        let named = regex!(r"\bthang (\d{1,2})(?:\s*(?:\/|nam)\s*(\d{4}))?\b").find(&self.text);
        if let Some(found) = named {
            let near = shift(self.today, -HALF_MONTH_DAYS);
            let first = number(&found, &self.text, 1)
                .and_then(|month| calendar_date(1, month, number(&found, &self.text, 2), near));
            self.ranges.extend(first.map(month_of));
        }
        if let Some(offset) = month_offset(&self.text) {
            let first = first_of_month(self.today);
            let month = if offset < 0 {
                first - Months::new(offset.unsigned_abs())
            } else {
                first + Months::new(offset.unsigned_abs())
            };
            self.ranges.push(month_of(month));
        }
    }

    fn read_deadlines(&mut self) {
        let until = regex!(r"\b(?:den|toi|cho den) (?:het|cuoi) (thang|tuan)\b(?! (?:sau|toi|\d))")
            .group(&self.text, 1);
        if let Some(unit) = until {
            let last = if unit == "thang" {
                month_of(self.today).1
            } else {
                shift(start_of_week(self.today), DAYS_PER_WEEK - 1)
            };
            self.add_day(last);
            if !self.says(regex!(r"\btu\b")) {
                self.add_day(self.today);
            }
        }
        if self.says(regex!(r"\btet\b"))
            && !self.says(regex!(r"\btet (?:duong|tay)\b"))
            && let Some(new_year) = next_lunar_new_year(self.today)
        {
            self.ranges.push((self.today, shift(new_year, -1)));
        }
    }

    fn read_relative_days(&mut self) {
        let relative = [
            (regex!(r"\bhom nay\b|\b(?:sang|chieu|toi) nay\b"), 0),
            (
                regex!(r"\b(?:ngay|sang|chieu|toi) mai\b|(?<!\b(?:co|thay|ten) )\bmai\b"),
                1,
            ),
            (regex!(r"\b(?:ngay kia|ngay mot|mot nua)\b"), 2),
            (regex!(r"\bhom qua\b"), -1),
            (regex!(r"\bhom kia\b"), -2),
        ];
        for (pattern, offset) in relative {
            if self.says(pattern) {
                self.add_day(shift(self.today, offset));
            }
        }
        let ahead = regex!(r"\b(\d{1,2}) (ngay|tuan) (?:toi|sap toi|tiep theo)\b").find(&self.text);
        if let Some(found) = ahead {
            let count: i64 = number(&found, &self.text, 1).unwrap_or(0);
            let is_weeks = &self.text[found.group(2).expect("unit")] == "tuan";
            let days = count * if is_weeks { DAYS_PER_WEEK } else { 1 };
            self.ranges.push((self.today, shift(self.today, days - 1)));
        }
    }

    fn named_weekdays(&self, weekdays: &BTreeSet<u32>, offset: Option<i64>) -> DateRange {
        let monday = shift(
            start_of_week(self.today),
            offset.unwrap_or(0) * DAYS_PER_WEEK,
        );
        let is_past = self.says(regex!(r"\b(?:vua roi|vua qua|da hoc|truoc)\b"));
        let days: BTreeSet<NaiveDate> = weekdays
            .iter()
            .map(|weekday| shift(monday, i64::from(*weekday) - 1))
            .map(|date| {
                if offset.is_none() && !is_past && date < self.today {
                    shift(date, DAYS_PER_WEEK)
                } else {
                    date
                }
            })
            .collect();
        let days = Vec::from_iter(days);
        DateRange {
            from: days[0],
            to: days[days.len() - 1],
            days: Some(days),
        }
    }

    fn read_weeks(&mut self, offset: i64) {
        let this_monday = start_of_week(self.today);
        let week_at = |monday| (monday, shift(monday, DAYS_PER_WEEK - 1));
        self.ranges
            .push(week_at(shift(this_monday, offset * DAYS_PER_WEEK)));
        if offset != 0 && self.says(regex!(r"\btuan nay\b")) {
            self.ranges.push(week_at(this_monday));
        }
    }
}

pub fn resolve_dates(message: &str, today: NaiveDate) -> Option<DateRange> {
    let mut reader = Reader::new(message, today);
    reader.read_explicit_dates();
    reader.read_months();
    reader.read_deadlines();
    reader.read_relative_days();

    let offset = week_offset(&reader.text);
    if reader.ranges.is_empty() {
        let weekdays = weekdays_in(&reader.text);
        if !weekdays.is_empty() {
            return Some(reader.named_weekdays(&weekdays, offset));
        }
    }
    if let Some(offset) = offset {
        reader.read_weeks(offset);
    }
    if !reader.ranges.is_empty()
        && reader.says(regex!(
            r"\b(?:tu (?:gio|nay|hom nay)|(?:den|toi) het|con lai)\b"
        ))
    {
        reader.add_day(today);
    }
    Some(DateRange {
        from: reader.ranges.iter().map(|(from, _)| *from).min()?,
        to: reader.ranges.iter().map(|(_, to)| *to).max()?,
        days: None,
    })
}
