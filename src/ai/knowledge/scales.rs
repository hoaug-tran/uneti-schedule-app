const FULL_ATTENDANCE_SCORE: f64 = 10.0;
const MAX_ABSENCE_PERCENT: f64 = 50.0;
const MAX_TRAINING_SCORE: f64 = 100.0;

const ATTENDANCE_BANDS: [(f64, f64); 4] = [(10.0, 8.0), (20.0, 6.0), (35.0, 4.0), (50.0, 2.0)];

const TRAINING_BANDS: [(f64, &str); 6] = [
    (90.0, "Xuất sắc"),
    (80.0, "Tốt"),
    (65.0, "Khá"),
    (50.0, "Trung bình"),
    (35.0, "Yếu"),
    (0.0, "Kém"),
];

struct ScholarshipLevel {
    name: &'static str,
    gpa: f64,
    training: f64,
}

const SCHOLARSHIP_LEVELS: [ScholarshipLevel; 3] = [
    ScholarshipLevel {
        name: "Xuất sắc",
        gpa: 3.6,
        training: 90.0,
    },
    ScholarshipLevel {
        name: "Giỏi",
        gpa: 3.2,
        training: 80.0,
    },
    ScholarshipLevel {
        name: "Khá",
        gpa: 2.5,
        training: 65.0,
    },
];

pub struct AttendanceResult {
    pub score: f64,
    pub is_banned: bool,
}

pub fn attendance_result(absent_percent: f64) -> AttendanceResult {
    let score = if absent_percent == 0.0 {
        FULL_ATTENDANCE_SCORE
    } else {
        ATTENDANCE_BANDS
            .iter()
            .find(|(limit, _)| absent_percent < *limit)
            .map_or(0.0, |(_, score)| *score)
    };
    AttendanceResult {
        score,
        is_banned: absent_percent > MAX_ABSENCE_PERCENT,
    }
}

pub fn scholarship_level(gpa: f64, training: f64) -> Option<&'static str> {
    SCHOLARSHIP_LEVELS
        .iter()
        .find(|level| gpa >= level.gpa && training >= level.training)
        .map(|level| level.name)
}

pub fn training_rank(score: f64) -> Option<&'static str> {
    (0.0..=MAX_TRAINING_SCORE)
        .contains(&score)
        .then(|| TRAINING_BANDS.iter().find(|(minimum, _)| score >= *minimum))
        .flatten()
        .map(|(_, name)| *name)
}
