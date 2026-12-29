use chrono::NaiveDateTime;
use regress::Regex;
use serde_json::Value;

use crate::{
    ai::{
        courses::{courses_named_in, lecturer_words, match_courses, resolve_semesters},
        dates::{DateRange, resolve_dates},
        rules::{RuleAnswer, personal_words, rule_answer},
        text::{fold_value, normalize_query, single_spaced},
        tools::Records,
    },
    core::js::{self, RegexExt, regex},
};

const MAX_COURSES: usize = 4;

pub enum Reading<'a> {
    Unclear,
    Regulation(RuleAnswer),
    Personal(Question<'a>),
}

pub struct Question<'a> {
    pub message: &'a str,
    pub text: String,
    pub records: &'a Records,
    pub now: NaiveDateTime,
    pub courses: Vec<&'a Value>,
    pub dates: Option<DateRange>,
    pub is_personal: bool,
    pub is_hypothetical: bool,
    pub is_about_rules: bool,
}

pub fn read<'a>(message: &'a str, records: &'a Records, now: NaiveDateTime) -> Reading<'a> {
    let text = single_spaced(&normalize_query(message));
    if is_not_own_data(&text) {
        return Reading::Unclear;
    }
    if let Some(rule) = rule_answer(message) {
        return Reading::Regulation(rule);
    }
    let is_personal = personal_words().test(&text);
    let is_about_rules = regex!(
        r"\b(?:quy (?:dinh|che)|dieu kien|hoc bong|canh bao|ha (?:bac|bang|hang)|bao luu|phuc khao|khieu nai|xu ly|ky luat|hoc phi|dang ky|rut|mien|chuan dau ra|song bang|khoa luan|bi phat|tru may|hoan thi|toi da|toi thieu|gian lan|quay cop|thi ho|phao)\b"
    )
    .test(&text);
    let names_unknown_semester = regex!(r"\bky (?:do|kia)\b").test(&text)
        && resolve_semesters(message, &records.academic).is_empty();
    if is_follow_up(&text) || (is_about_rules && !is_personal) || names_unknown_semester {
        return Reading::Unclear;
    }
    let Some(courses) = courses_in(&text, records) else {
        return Reading::Unclear;
    };
    Reading::Personal(Question {
        message,
        records,
        now,
        dates: resolve_dates(message, now.date()),
        is_personal,
        is_hypothetical: is_hypothetical(&text, &courses),
        is_about_rules,
        courses,
        text,
    })
}

fn is_not_own_data(text: &str) -> bool {
    regex!(
        r"\bcua (?:thang|con|ban|dua|nguoi|lop|anh|chi|ai)\b|\blop (?:tao|toi|minh|em)\b|\b(?:sua|doi|xoa|hack|nang) diem\b|\b(?:code|(?:viet|giai|lam)(?: tao| minh| toi)? (?:ho|giup|cho|bai|doan)|bai tap|tieu luan|thoi tiet|troi (?:mua|nang))\b"
    )
    .test(text)
}

fn is_follow_up(text: &str) -> bool {
    regex!(
        r"^(?:the|vay|va)\b|^con (?:mon|ky|ngay|tuan) (?!nao|gi)|^(?:\w+ ){1,5}thi sao\b|\b(?:mon|hom|ngay|cai|luc) do\b|\bmon kia\b"
    )
    .test(text)
}

fn is_hypothetical(text: &str, courses: &[&Value]) -> bool {
    let names_analysis = courses
        .iter()
        .any(|row| fold_value(&row["subjectName"]).contains("phan tich"));
    let text = if names_analysis {
        regex!(r"\bphan tich\b").replace_all(text, "")
    } else {
        text.to_owned()
    };
    regex!(
        r"\b(?:neu|gia su|gia dinh|muon|de (?:dat|duoc|len)|cai thien|nen|nhan xet|danh gia|phan tich|vi sao|tai sao|lam sao|so sanh|can (?:may|bao nhieu|thi|dat)|phai (?:thi (?:duoc|dat|may diem|bao nhieu)|dat|duoc|trung binh)|thi lai|toan [abcd]|deu (?:duoc |dat )?[abcd]|len (?:may|bao nhieu|gioi|kha|xuat sac|[abcd])|qua trinh (?:la |duoc )?\d|kha nang|co the)\b"
    )
    .test(&text)
}

fn courses_in<'a>(text: &str, records: &'a Records) -> Option<Vec<&'a Value>> {
    let subjects = records.subjects();
    let mut named = courses_named_in(text, subjects);
    named.truncate(MAX_COURSES);
    if !named.is_empty() {
        return Some(named);
    }
    let phrase = regex!(
        r"\bmon ((?:(?!(?:nao|gi|hoc|thi|dang|con|chua|bi|duoc|diem|cao|thap|tao|minh|em|toi|no|truot|cho|co|trong|dat|da|ky|hom|tot|kem|te|nhieu|it|phai|sap|day|tu|deu|duoi|tren|cua|may|bao|qua|la|vang|nghi|khong|roi|nua|nay|vay|bat|tinh|deu|de|ma)\b)[a-z]{2,} ?)+)"
    )
    .group(text, 1)
    .map(str::trim);
    let Some(phrase) = phrase.filter(|phrase| !phrase.is_empty()) else {
        return Some(named);
    };
    let found = match_courses(subjects, phrase);
    let whole: Vec<&Value> = found
        .iter()
        .copied()
        .filter(|row| {
            format!(" {} ", fold_value(&row["subjectName"])).contains(&format!(" {phrase} "))
        })
        .collect();
    let named = if whole.is_empty() { found } else { whole };
    (1..=MAX_COURSES).contains(&named.len()).then_some(named)
}

pub fn course_ref(row: &Value) -> &Value {
    js::first_truthy(row, &["courseId", "subjectName"])
}

impl Question<'_> {
    pub fn says(&self, pattern: &Regex) -> bool {
        pattern.test(&self.text)
    }

    pub fn finds(&self, pattern: &Regex) -> Option<&str> {
        pattern.group(&self.text, 1)
    }

    pub fn course_names(&self) -> Vec<Value> {
        self.courses
            .iter()
            .map(|row| row["subjectName"].clone())
            .collect()
    }

    pub fn semesters(&self) -> Vec<String> {
        resolve_semesters(self.message, &self.records.academic)
    }

    pub fn asks_count(&self) -> bool {
        self.says(regex!(r"\b(?:may|bao nhieu)\b"))
    }

    pub fn asks_course_list(&self) -> bool {
        self.says(regex!(
            r"\b(?:mon (?:gi|nao)|(?:may|bao nhieu|nhung|cac) mon|liet ke)\b"
        ))
    }

    pub fn asks_comparison(&self) -> bool {
        self.says(regex!(r"\bso sanh\b"))
    }

    pub fn asks_lecturer(&self) -> bool {
        self.says(lecturer_words())
    }

    pub fn asks_attendance(&self) -> bool {
        self.dates.is_none()
            && self.says(regex!(
                r"\b(?:vang|nghi|bung|cup|diem danh|chuyen can|cam thi)\b"
            ))
            && self.says(regex!(
                r"\b(?:may|bao nhieu|nao|chua|so buoi|co bi|nguy co|sap)\b"
            ))
            && !self.says(regex!(r"\d+ ?(?:%|phan tram)"))
            && !self.says(regex!(
                r"\b(?:lich(?! su)|tru|quy dinh|tet|le|phep|xin|om|benh|thu tuc|the nao|tinh sao|qua (?:bao nhieu|may))\b"
            ))
    }

    pub fn asks_exam(&self) -> bool {
        let is_possible = !self.is_hypothetical
            && !self.is_about_rules
            && !self.asks_attendance()
            && !self.says(regex!(r"\bdiem thi\b|\bcam thi\b"));
        if !is_possible {
            return false;
        }
        let without_then = regex!(r" thì(?= )", "i").replace_all(self.message, "");
        let is_direct = regex!(
            r"\b(?:lich thi|buoi thi|phong thi|sap thi|bua nao thi|con (?:phai )?thi|next thi|thi (?:vao )?(?:hom nao|khi nao|bao gio|ngay|luc|may gio|o dau|phong|mon|nhung|gi)|(?:hom nao|khi nao|bao gio|may gio|ngay nao|ngay nua)(?: \w+){0,3} thi)\b"
        )
        .test(&normalize_query(&without_then));
        let mentions_exam = regex!(r"(?:^|\s)thi(?=[\s?.,!]|$)", "i").test(self.message)
            && has_accents(self.message);
        let asks_when = self.dates.is_some()
            || (!self.courses.is_empty()
                && self.says(regex!(
                    r"\b(?:hom nao|khi nao|bao gio|may gio|ngay nao|o dau|phong nao)\b"
                )));
        is_direct || (mentions_exam && asks_when)
    }

    pub fn asks_class(&self) -> bool {
        if self.is_hypothetical || self.asks_exam() || self.asks_attendance() {
            return false;
        }
        if self.dates.is_some() {
            return self.says(regex!(
                r"\b(?:hoc|lich|tiet|buoi|phong|truong|ranh|trong|nghi|thi)\b"
            )) && !self.says(regex!(r"\b(?:diem|qua chua|gpa)\b"))
                && !self.says(regex!(
                    r"\b(?:tin|tin chi|hoc phi|dang ky|nop|dong|hoc lai|nghi (?:hoc|tet|le|he)|tet\b.*\bnghi|xin)\b"
                ));
        }
        if self.courses.is_empty() {
            self.says(regex!(
                r"\b(?:buoi|tiet|lich)(?: hoc)? (?:tiep theo|sap toi|gan nhat)\b"
            ))
        } else {
            self.says(regex!(
                r"\bcon (?:may|bao nhieu) (?:buoi|tiet)|\bhoc (?:phong|o dau|luc|ngay|hom|thu)|\blich hoc\b"
            ))
        }
    }
}

pub fn has_accents(message: &str) -> bool {
    regex!(r"[à-ỹđ]", "i").test(message)
}
