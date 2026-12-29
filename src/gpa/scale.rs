pub const MAX_SCORE: f64 = 10.0;
pub const MAX_POINT: f64 = 4.0;
pub const PASS_SCORE: f64 = 4.0;
pub const PASS_POINT: f64 = 1.0;

const LETTER_POINTS: [(&str, f64); 10] = [
    ("A+", 4.0),
    ("A", 4.0),
    ("B+", 3.5),
    ("B", 3.0),
    ("C+", 2.5),
    ("C", 2.0),
    ("D+", 1.5),
    ("D", 1.0),
    ("F+", 0.5),
    ("F", 0.0),
];

pub const GRADE_BANDS: [Grade; 9] = [
    band(8.5, 4.0, "A"),
    band(7.8, 3.5, "B+"),
    band(7.0, 3.0, "B"),
    band(6.3, 2.5, "C+"),
    band(5.5, 2.0, "C"),
    band(4.8, 1.5, "D+"),
    band(4.0, 1.0, "D"),
    band(3.0, 0.5, "F+"),
    band(0.0, 0.0, "F"),
];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Grade {
    pub score: f64,
    pub point: f64,
    pub letter: &'static str,
}

impl Grade {
    pub fn is_passed(&self) -> bool {
        self.score >= PASS_SCORE
    }
}

const fn band(score: f64, point: f64, letter: &'static str) -> Grade {
    Grade {
        score,
        point,
        letter,
    }
}

pub fn letter_point(letter: &str) -> Option<f64> {
    LETTER_POINTS
        .iter()
        .find(|(name, _)| *name == letter)
        .map(|(_, point)| *point)
}

pub fn grade_of_score(score: f64) -> Option<Grade> {
    if !(0.0..=MAX_SCORE).contains(&score) {
        return None;
    }
    GRADE_BANDS
        .iter()
        .find(|band| score >= band.score)
        .map(|band| Grade { score, ..*band })
}
