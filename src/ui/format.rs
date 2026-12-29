use chrono::{DateTime, Datelike, Local, NaiveDate, Timelike, Weekday};

use crate::core::{
    date::vietnam_at,
    i18n::{Lang, lang},
};

const NOON: u32 = 12;

pub fn date(day: NaiveDate) -> String {
    date_in(lang(), day)
}

fn date_in(lang: Lang, day: NaiveDate) -> String {
    let (year, month, day) = (day.year(), day.month(), day.day());
    match lang {
        Lang::Vi => format!("{day}/{month}/{year}"),
        Lang::En => format!("{month}/{day}/{year}"),
    }
}

pub fn date_time(time: DateTime<Local>) -> String {
    date_time_in(lang(), time.naive_local())
}

fn date_time_in(lang: Lang, time: chrono::NaiveDateTime) -> String {
    let day = date_in(lang, time.date());
    match lang {
        Lang::Vi => format!("{} {day}", time.format("%H:%M:%S")),
        Lang::En => {
            let (is_afternoon, hour) = time.hour12();
            let half = if is_afternoon { "PM" } else { "AM" };
            let hour = if hour == 0 { NOON } else { hour };
            format!("{day}, {hour}:{} {half}", time.format("%M:%S"))
        }
    }
}

pub fn short_time(ms: i64) -> String {
    short_time_in(lang(), vietnam_at(ms))
}

fn short_time_in(lang: Lang, time: chrono::NaiveDateTime) -> String {
    let pattern = match lang {
        Lang::Vi => "%H:%M %d-%m",
        Lang::En => "%m/%d, %I:%M %p",
    };
    time.format(pattern).to_string()
}

pub fn week_day(day: NaiveDate) -> String {
    week_day_in(lang(), day)
}

fn week_day_in(lang: Lang, day: NaiveDate) -> String {
    let name = weekday_name(lang, day.weekday());
    match lang {
        Lang::Vi => format!("{name}, {}", day.format("%d/%m")),
        Lang::En => format!("{name}, {}", day.format("%m/%d")),
    }
}

fn weekday_name(lang: Lang, weekday: Weekday) -> &'static str {
    let (vi, en) = match weekday {
        Weekday::Mon => ("Thứ Hai", "Monday"),
        Weekday::Tue => ("Thứ Ba", "Tuesday"),
        Weekday::Wed => ("Thứ Tư", "Wednesday"),
        Weekday::Thu => ("Thứ Năm", "Thursday"),
        Weekday::Fri => ("Thứ Sáu", "Friday"),
        Weekday::Sat => ("Thứ Bảy", "Saturday"),
        Weekday::Sun => ("Chủ Nhật", "Sunday"),
    };
    match lang {
        Lang::Vi => vi,
        Lang::En => en,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(hour: u32) -> chrono::NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, 9)
            .unwrap()
            .and_hms_opt(hour, 4, 5)
            .unwrap()
    }

    #[test]
    fn writes_dates_the_way_each_language_does() {
        assert_eq!(date_time_in(Lang::Vi, at(15)), "15:04:05 9/12/2026");
        assert_eq!(date_time_in(Lang::En, at(15)), "12/9/2026, 3:04:05 PM");
        assert_eq!(date_time_in(Lang::En, at(0)), "12/9/2026, 12:04:05 AM");
        assert_eq!(short_time_in(Lang::Vi, at(15)), "15:04 09-12");
        assert_eq!(short_time_in(Lang::En, at(15)), "12/09, 03:04 PM");
        assert_eq!(week_day_in(Lang::Vi, at(0).date()), "Thứ Tư, 09/12");
        assert_eq!(week_day_in(Lang::En, at(0).date()), "Wednesday, 12/09");
    }
}
