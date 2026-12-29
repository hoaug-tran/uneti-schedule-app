use std::{collections::HashSet, ops::ControlFlow};

use serde_json::{Value, json};

use super::{
    Topic,
    question::{Question, course_ref, has_accents},
};
use crate::{
    ai::{
        answers::simulation::simulation,
        rules::rank_asked,
        text::{single_spaced, words_of},
        tools::{Call, Tool},
    },
    core::{
        format::{parse_decimal, strip_marks},
        js::{self, RegexExt, num, regex},
    },
};

const PASSING_LETTER: &str = "D";

struct Mention {
    at: usize,
    grade: String,
}

impl Mention {
    fn is_letter(&self) -> bool {
        self.grade
            .starts_with(|first: char| first.is_ascii_uppercase())
    }

    fn args(&self) -> Value {
        if self.is_letter() {
            json!({ "letterGrade": self.grade })
        } else {
            json!({ "score": parse_decimal(&self.grade).map(num) })
        }
    }
}

struct Reader<'a> {
    question: &'a Question<'a>,
    text: String,
    grades: Vec<Mention>,
}

fn without_accents(message: &str) -> String {
    let text = strip_marks(message).replace('đ', "d").replace('Đ', "D");
    single_spaced(&regex!(r"\btriet\b(?! h)", "i").replace_all(&text, "triet hoc"))
}

fn position_of(name: &str, text: &str) -> Option<usize> {
    let words = words_of(name);
    (1..=words.len())
        .rev()
        .flat_map(|size| words.windows(size))
        .find_map(|run| text.find(&run.join(" ")))
        .or_else(|| {
            let initials: String = words
                .iter()
                .filter_map(|word| word.chars().next())
                .collect();
            text.find(&initials)
        })
}

impl<'a> Reader<'a> {
    fn new(question: &'a Question<'a>) -> Self {
        let text = without_accents(question.message);
        let grades = regex!(
            r"(?<![\p{L}\d])([ABCDF]\+?)(?![\p{L}\d+])|\b(?:duoc|dat|len|deu|toan)\s+(?:diem\s+)?([abcdf]\+?|\d+(?:[.,]\d+)?)(?![\p{L}\d+]|[.,]\d| (?:mon|tin|lan))",
            "u"
        )
        .find_iter(&text)
        .filter_map(|found| {
            let grade = found.group(1).or_else(|| found.group(2))?;
            Some(Mention {
                at: found.start(),
                grade: text[grade].to_uppercase(),
            })
        })
        .collect();
        Self {
            question,
            text,
            grades,
        }
    }

    fn letter(&self) -> Option<&str> {
        self.grades
            .iter()
            .find(|mention| mention.is_letter())
            .map(|mention| mention.grade.as_str())
    }

    fn target_letter(&self) -> Option<&str> {
        self.letter().or_else(|| {
            self.question
                .says(regex!(r"\bqua (?:mon|duoc)\b|\bde qua\b"))
                .then_some(PASSING_LETTER)
        })
    }

    fn only_course(&self) -> Option<&Value> {
        match self.question.courses[..] {
            [course] => Some(course_ref(course)),
            _ => None,
        }
    }

    fn number(&self, pattern: &regress::Regex) -> Option<f64> {
        self.question.finds(pattern).and_then(parse_decimal)
    }

    fn exam_with_process_score(&self) -> Option<Value> {
        let process = self
            .number(regex!(
                r"\bqua trinh (?:la |duoc |cua tao )?(\d+(?:[.,]\d+)?)"
            ))
            .or_else(|| self.number(regex!(r"\b(\d+(?:[.,]\d+)?) (?:diem )?qua trinh\b")))?;
        let exam = self.number(regex!(r"\bthi (?:duoc |dat )?(\d+(?:[.,]\d+)?)\b"));
        self.question
            .says(regex!(r"\bthi\b|\bcuoi ky\b|\blen\b"))
            .then(|| {
                json!({
                    "scope": "exam",
                    "processScore": num(process),
                    "examScore": exam.map(num),
                    "targetGrade": self.target_letter(),
                })
            })
    }

    fn exam_score_needed(&self) -> Option<Value> {
        let course = self.only_course()?;
        let asks_needed = self.question.says(regex!(r"\bthi\b"))
            && self.question.says(regex!(
                r"\b(?:can|phai|thi) (?:thi |duoc |dat |it nhat )*(?:may|bao nhieu)(?! (?:mon|buoi|lan))"
            ));
        asks_needed.then(|| {
            json!({
                "scope": "exam",
                "courseQuery": course,
                "targetGrade": self.target_letter().unwrap_or(PASSING_LETTER),
            })
        })
    }

    fn has_exam_verb(&self) -> bool {
        if has_accents(self.question.message) {
            regex!(r"(?:^|\s)thi(?=\s)", "i").test(self.question.message)
        } else {
            self.question.says(regex!(
                r"\bthi (?!gpa|tao|co|duoc|sao|len|bao|tong|toi|minh)"
            ))
        }
    }

    fn names_one_exam_result(&self) -> bool {
        self.only_course().is_some()
            && self.has_exam_verb()
            && self.question.says(regex!(r"\bthi\b.*\b(?:duoc|dat)\b"))
    }

    fn known_exam_score(&self) -> Option<Value> {
        let score = self.grades.iter().find(|mention| !mention.is_letter())?;
        let asks_outcome = self.question.is_hypothetical
            || self.question.says(regex!(
                r"\btong ket\b|\bhoc phan\b|\b(?:qua|dau)\b.*\bkhong\b"
            ));
        asks_outcome.then(|| {
            json!({
                "scope": "exam",
                "courseQuery": self.only_course(),
                "examScore": parse_decimal(&score.grade).map(num),
            })
        })
    }

    fn gpa_goal(&self) -> Option<Value> {
        let question = self.question;
        let counts_letters =
            question.says(regex!(r"\b(?:may|bao nhieu) (?:mon |diem |con )?[a-d]\b"));
        let is_about_later = !question.says(regex!(r"\bky (?:nay|sau|toi)\b"))
            || question.says(regex!(
                r"\b(?:can|muon|phai (?:duoc|dat)|ra truong|tot nghiep|bang (?:gioi|kha|xuat sac))\b"
            ));
        let is_possible = question.courses.is_empty()
            && (self.letter().is_none() || counts_letters)
            && !question.says(regex!(r"\btin\b"))
            && is_about_later
            && (question.is_hypothetical || question.says(regex!(r"\bkhong\b")));
        if !is_possible {
            return None;
        }
        let goal = self
            .number(regex!(
                r"\bgpa (?:len |duoc |dat |tich luy |toi )*([1-4](?:[.,]\d+)?)\b"
            ))
            .or_else(|| self.number(regex!(r"\b(?:len|dat|duoc) (?:duoc )?([1-4][.,]\d+)\b")));
        let (target, is_wanted) = match goal {
            Some(goal) => (goal, question.says(regex!(r"\b(?:muon|len|dat|can|toi)\b"))),
            None => (
                rank_asked(&question.text)?.minimum,
                question.says(regex!(
                    r"\b(?:muon|len|dat|can|ra truong|tot nghiep|bang)\b"
                )),
            ),
        };
        is_wanted.then(|| json!({ "target": num(target) }))
    }

    fn extra_credits(&self) -> Option<Value> {
        let credits = self.number(regex!(r"\b(\d{1,3}) tin\b"))?;
        Some(json!({ "extraCredits": num(credits), "letterGrade": self.letter()? }))
    }

    fn semester_gpa(&self) -> Option<Value> {
        let gpa = self
            .number(regex!(r"\bky nay\b.*?\b([0-4](?:[.,]\d+)?)\b(?! mon)"))
            .or_else(|| {
                self.number(regex!(
                    r"\bgpa ky (?:nay )?(?:duoc |la |dat )?([0-4](?:[.,]\d+)?)\b"
                ))
            })?;
        let is_asked = self.question.says(regex!(r"\bgpa\b")) && self.letter().is_none();
        is_asked.then(|| json!({ "semesterGpa": num(gpa) }))
    }

    fn same_grade_everywhere(&self) -> Option<Value> {
        let letter = self.letter()?;
        let grades: HashSet<&str> = self.grades.iter().map(|m| m.grade.as_str()).collect();
        let is_asked = grades.len() == 1
            && self
                .question
                .says(regex!(r"\b(?:con lai|cho diem|chua co diem|ky nay)\b"))
            && self
                .question
                .says(regex!(r"\b(?:toan|deu|tat ca|het|ca \d mon)\b"));
        is_asked.then(|| json!({ "scope": "currentSemester", "letterGrade": letter }))
    }

    fn course_grades(&self) -> Option<Value> {
        let named = &self.question.courses;
        if named.is_empty() || self.grades.is_empty() || self.has_exam_verb() {
            return None;
        }
        let text = self.text.to_lowercase();
        let grade_of = |row: &Value| {
            if named.len() == 1 && self.grades.len() == 1 {
                return self.grades.first();
            }
            let at = position_of(&js::text_or_empty(&row["subjectName"]), &text)?;
            self.grades.iter().find(|mention| mention.at > at)
        };
        let courses: Vec<Value> = named
            .iter()
            .map(|row| {
                let query = json!({ "courseQuery": course_ref(row) });
                Some(Value::Object(js::merged(&query, grade_of(row)?.args())))
            })
            .collect::<Option<_>>()?;
        let outcome = regex!(r"\b(?:thi (?:gpa|tao|co|duoc|sao|len|bao|tong|toi|minh)|gpa)\b")
            .find(&self.question.text);
        let assumption =
            &self.question.text[..outcome.map_or(self.question.text.len(), |found| found.start())];
        let mentioned = regex!(r"\b(?:va|voi|cung)\b|,")
            .replace_all(assumption, "\n")
            .split('\n')
            .filter(|part| !part.trim().is_empty())
            .count();
        (mentioned <= courses.len()).then(|| json!({ "scope": "multi_course", "courses": courses }))
    }

    fn call(&self) -> Option<Call> {
        let simulate = |args| Call::new(Tool::Simulate, args);
        if let Some(args) = self
            .exam_with_process_score()
            .or_else(|| self.exam_score_needed())
        {
            return Some(simulate(args));
        }
        if self.names_one_exam_result() {
            return self.known_exam_score().map(simulate);
        }
        if let Some(args) = self.gpa_goal() {
            return Some(Call::new(Tool::Plan, args));
        }
        let question = self.question;
        let has_courses = !question.courses.is_empty();
        let is_assumed = question.is_hypothetical
            || question.says(regex!(r"\b(?:them|con lai)\b"))
            || (has_courses && !self.grades.is_empty() && question.says(regex!(r"\bgpa\b")));
        if !is_assumed || question.says(regex!(r"\bnen\b")) {
            return None;
        }
        let args = if has_courses {
            self.course_grades()
        } else {
            self.extra_credits()
                .or_else(|| self.semester_gpa())
                .or_else(|| self.same_grade_everywhere())
        };
        args.map(simulate)
    }
}

pub fn add(question: &Question, topics: &mut Vec<Topic>) -> ControlFlow<()> {
    let has_figures =
        !question.records.subjects().is_empty() || question.says(regex!(r"\bqua trinh\b"));
    let needs_reasoning = question.says(regex!(
        r"\b(?:hoc bong|vi sao|tai sao|canh bao|ren luyen)\b"
    ));
    if !topics.is_empty() || !has_figures || needs_reasoning {
        return ControlFlow::Continue(());
    }
    let Some(call) = Reader::new(question).call() else {
        return ControlFlow::Continue(());
    };
    let text = question.text.clone();
    let tool = call.tool;
    topics.push(Topic::new(vec![call], move |results| {
        Some(simulation(tool, &results[0], &text))
    }));
    ControlFlow::Break(())
}
