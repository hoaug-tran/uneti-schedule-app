import {
  gradeOfScore10,
  calculateGpa,
  isGpaSubject,
} from "../app/utils/gpa.js";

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

// Grades already published stay as they are.
export function pendingFirst(courses) {
  const pending = courses.filter((row) => row.isPending);
  return pending.length ? pending : courses;
}

export async function simulateSemester(data, selection, score, runGpa) {
  const grade = gradeOfScore10(score);
  if (!grade) throw new Error("Invalid simulation grade");
  const selected = new Set(pendingFirst(selection.courses));
  const inTerm = new Set(selection.courses);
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
    predicted.filter((_, index) => inTerm.has(data.subjects[index]))
  );
  return { result, term, simulated: [...selected] };
}
