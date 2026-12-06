import {
  gradeOfScore10,
  calculateGpa,
  isGpaSubject,
} from "../app/utils/gpa.js";
import { GRADE_BANDS } from "../app/constants.js";
import { fold } from "./aiKnowledge.js";

export function simulationScore(message, previous) {
  const text = fold(message);

  if (
    /can (?:may|bao nhieu)|(?:can|may|bao nhieu)\s+mon\s+(?:duoc\s+|dat\s+)?a\b|may mon|bao nhieu mon|mon nao|de dat|lam sao|may mon a/i.test(
      text
    )
  )
    return undefined;

  if (
    /tai sao|vi sao|sao lai|giai thich|ngao a|sai roi|nham roi|y tao la|tao dang hoi/i.test(
      text
    )
  )
    return undefined;

  if (
    /(?:gpa|muc tieu).*(?:dat|duoc|len|thanh)\s*[234]\.\d|(?:dat|duoc|len|thanh)\s*(?:gpa\s*)?[234]\.[0-9]/i.test(
      text
    )
  ) {
    if (!/\bmon\s+[a-z0-9_-]+\s+(?:len|thanh|duoc|dat)\b/i.test(text)) {
      return undefined;
    }
  }

  const numeric = text.match(
    /(?:len|thanh|duoc|dat|diem|deu|toan|at|score|gets?)\s*([+-]?\d+(?:[.,]\d+)?)(?![\d.,])/
  );
  if (numeric) {
    const val = Number(numeric[1].replace(",", "."));
    if (/(?:gpa|muc tieu|xep loai)/i.test(text) && val <= 4.0) return undefined;
    return val;
  }
  if (previous?.intent === "simulate") {
    const followup = text.match(
      /^(?:(?:con|vay|the|neu)\s+)?([+-]?\d+(?:[.,]\d+)?)(?:\s|$)/
    );
    if (
      followup &&
      !/^\s*(?:mon|hoc phan|tin chi)\b/.test(text.slice(followup[0].length))
    )
      return Number(followup[1].replace(",", "."));

    if (
      previous.score != null &&
      (/^(?:toan bo|tat ca|ca ky|ca ki)\b/i.test(text) ||
        (/^(?:toan bo|tat ca|ca ky|ca ki|cac mon|hoc phan)\b/i.test(text) &&
          isSemesterScope(text)) ||
        text === "toan bo mon o ki hien tai" ||
        (isSemesterScope(text) && /toan bo|tat ca/.test(text)))
    ) {
      return previous.score;
    }
  }
  const letter = text
    .match(/(?:len|thanh|duoc|dat|to|at)\s*([abcdf]\+?)(?![a-z+])/i)?.[1]
    ?.toUpperCase();
  if (letter) return GRADE_BANDS.find((row) => row[2] === letter)?.[0];
  return undefined;
}

export function isSemesterScope(message) {
  return /(?:hoc\s*)?(?:ky|ki)\s*(?:hien tai|nay|dang hoc)|current\s+(?:semester|term)|this\s+(?:semester|term)/.test(
    fold(message)
  );
}

export function semesterCourses(data) {
  const subjects = data.subjects || [];
  const names = [
    ...new Set(
      subjects
        .filter((row) => row.isPending && row.semester)
        .map((row) => row.semester)
    ),
  ];
  const semester =
    data.currentSemester || (names.length === 1 ? names[0] : null);
  if (!semester) return { semester: null, courses: [], choices: names };
  return {
    semester,
    courses: subjects.filter(
      (row) => row.semester === semester && isGpaSubject(row)
    ),
    choices: names,
  };
}

export async function simulateSemester(data, selection, score, runGpa) {
  const grade = gradeOfScore10(score);
  if (!grade) throw new Error("Invalid simulation grade");
  const selected = new Set(selection.courses);
  const predicted = data.subjects.map((row) =>
    selected.has(row)
      ? {
          ...row,
          finalScore: grade.score,
          gradePoint: grade.point,
          letter: grade.letter,
          isPending: false,
        }
      : row
  );
  const result = await runGpa("simulate", predicted, {});
  const term = calculateGpa(
    predicted.filter((_, index) => selected.has(data.subjects[index]))
  );
  return { result, term };
}
