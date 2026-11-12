import {
  gradeOfScore10,
  calculateGpa,
  isGpaSubject,
} from "../app/utils/gpa.js";
import { GRADE_BANDS } from "../app/constants.js";
import { fold } from "./aiKnowledge.js";

export function simulationScore(message, previous) {
  const text = fold(message);
  const numeric = text.match(
    /(?:len|thanh|duoc|dat|diem|deu|toan|at|score|gets?)\s*([+-]?\d+(?:[.,]\d+)?)(?![\d.,])/
  );
  if (numeric) return Number(numeric[1].replace(",", "."));
  if (previous?.intent === "simulate") {
    const followup = text.match(
      /^(?:(?:con|vay|the|neu)\s+)?([+-]?\d+(?:[.,]\d+)?)(?:\s|$)/
    );
    if (
      followup &&
      !/^\s*(?:mon|hoc phan|tin chi)\b/.test(text.slice(followup[0].length))
    )
      return Number(followup[1].replace(",", "."));
  }
  const letter = text
    .match(/(?:len|thanh|duoc|dat|to|at)\s*([abcdf]\+?)(?![a-z+])/i)?.[1]
    ?.toUpperCase();
  if (letter) return GRADE_BANDS.find((row) => row[2] === letter)?.[0];
  return previous?.intent === "simulate" ? previous.score : undefined;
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
