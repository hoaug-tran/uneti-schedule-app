import {
  calculateGpa,
  isGpaSubject,
  parseSemesterOrder,
} from "../app/utils/gpa.js";
import { courseKeyOf, numberOf } from "../app/utils/format.js";
import { fold, normalizeQuery } from "./aiKnowledge.js";

const wordsOf = (text) => fold(text).match(/[a-z0-9+#]+/g) ?? [];

const initialsOf = (name) =>
  wordsOf(name)
    .map((word) => (/^\d/.test(word) ? word : word[0]))
    .join("");

// "tư tưởng HCM" covers "Tư tưởng Hồ Chí Minh".
function coversWords(words, nameWords) {
  const initials = nameWords.map((word) => word[0]).join("");
  return words.every(
    (word) =>
      nameWords.includes(word) || (word.length > 2 && initials.includes(word))
  );
}

export function matchesName(query, name) {
  const words = wordsOf(query);
  const q = words.join(" ");
  const target = wordsOf(name).join(" ");
  if (q.length < 2 || !target) return false;
  return (
    target.includes(q) ||
    (target.length > 3 && q.includes(target)) ||
    coversWords(words, target.split(" ")) ||
    (words.length === 1 && q.length > 2 && initialsOf(name).startsWith(q))
  );
}

// Words the planner copies into a course query along with the name.
export const LECTURER_WORDS =
  /\b(?:giang vien|giao vien|thay co|thay giao|co giao|ai day|gv|(?:thay|co) nao day)\b/;

const SCORE_WORDS =
  /\b(?:diem|qua trinh|thuong ky|cuoi ky|ket thuc|tong ket|thi lai|hoc lai|thi)\b/g;

const uniqueByKey = (rows) => [
  ...new Map(rows.map((row) => [courseKeyOf(row), row])).values(),
];

export function matchCourses(subjects, queryText) {
  const words = wordsOf(queryText).filter((word) => word !== "mon");
  const q = words.join(" ");
  if (!q) return [];
  const nameOf = (row) => wordsOf(row.subjectName).join(" ");
  const steps = [
    (row) => {
      const code = fold(row.courseId).trim();
      return code.length > 1 && (code === q || words.includes(code));
    },
    (row) => nameOf(row) === q,
    (row) => q.length > 1 && nameOf(row).includes(q),
    (row) => nameOf(row).length > 2 && q.includes(nameOf(row)),
    (row) => coversWords(words, nameOf(row).split(" ")),
    (row) =>
      words.every((word) => word.length > 1 && nameOf(row).includes(word)),
    (row) => q.length > 2 && initialsOf(row.subjectName) === words.join(""),
    (row) =>
      q.length > 2 && initialsOf(row.subjectName).startsWith(words.join("")),
  ];
  for (const step of steps) {
    const found = subjects.filter(step);
    if (found.length) return uniqueByKey(found);
  }
  const named = q.replace(SCORE_WORDS, " ").trim();
  return named && named !== q ? matchCourses(subjects, named) : [];
}

// Courses whose full name appears in the question; the longest name wins.
export function coursesNamedIn(message, courses) {
  const text = ` ${wordsOf(message).join(" ")} `;
  const found = uniqueByKey(courses)
    .map((row) => ({ row, name: wordsOf(row.subjectName).join(" ") }))
    .filter(({ name }) => name.length > 5 && text.includes(` ${name} `));
  const full = found.filter(
    ({ name }) =>
      !found.some((other) => other.name !== name && other.name.includes(name))
  );
  const rest = full.reduce(
    (left, { name }) => left.replaceAll(` ${name} `, " | "),
    text
  );
  return [
    ...full.map(({ row }) => row),
    ...coursesPartlyNamedIn(rest, courses).filter(
      (row) => !full.some((item) => item.row === row)
    ),
  ];
}

const COMMON_PAIRS =
  /^(?:tot nghiep|tin chi|hoc phan|chuyen nganh|sinh vien|thuc tap|hoc tap|mon hoc|ky nang)$/;

const SHORT_NAMES = /^(?:python|linux|logic)$/;
// Pairs such as "kế các" say nothing about a course.
const FUNCTION_PAIRS = /^(?:\S+ (?:va|cac|cua|co)|(?:va|cac|cua|co) \S+)$/;

// "Lịch sử Đảng" or "Tư tưởng" is enough when only one course contains it.
function coursesPartlyNamedIn(text, courses) {
  const names = uniqueByKey(courses).map((row) => ({
    row,
    words: wordsOf(row.subjectName),
  }));
  const hits = new Map();
  for (const { row, words } of names)
    for (let size = Math.min(4, words.length); size >= 1; size--)
      for (let i = 0; i + size <= words.length; i++) {
        const part = words.slice(i, i + size).join(" ");
        if (
          (part.length < (size === 1 ? 8 : 6) && !SHORT_NAMES.test(part)) ||
          COMMON_PAIRS.test(part) ||
          FUNCTION_PAIRS.test(part)
        )
          continue;
        if (!text.includes(` ${part} `)) continue;
        const owners = names.filter(({ words: other }) =>
          ` ${other.join(" ")} `.includes(` ${part} `)
        );
        if (owners.length === 1) hits.set(row, true);
      }
  if (hits.size) return [...hits.keys()];
  // "môn Triết", or initials such as CSDL.
  const short = [
    ...text.matchAll(/ mon (?!khong )([a-z]{5,}) /g),
    ...text.matchAll(/ ([b-df-hj-np-tv-xz]{3,6}) /g),
  ].map((match) => match[1]);
  return names
    .filter(({ row, words }) =>
      short.some((word) => {
        const owns = (other) =>
          other.includes(word) || other.map((w) => w[0]).join("") === word;
        return (
          owns(words) && names.filter((item) => owns(item.words)).length === 1
        );
      })
    )
    .map(({ row }) => row);
}

const compact = (label) => fold(label).replace(/\s+/g, "");

// Maps "kỳ này", "kỳ trước", "kỳ 2 năm 3", "hk1 2024-2025" to stored labels.
export function resolveSemesters(text, data) {
  const labels = [
    ...new Set(
      [
        ...Object.keys(data?.semesterSummaries || {}),
        ...(data?.subjects || []).map((row) => row.semester),
      ].filter(Boolean)
    ),
  ].sort((a, b) => parseSemesterOrder(a) - parseSemesterOrder(b));
  if (!labels.length) return [];
  const q = normalizeQuery(text)
    .replace(/\bsemester\b/g, "ky")
    .replace(/\bhk\s*(\d)/g, "ky $1")
    .replace(/\bhoc ky\b/g, "ky");
  const direct = labels.filter((label) => compact(q).includes(compact(label)));
  if (direct.length) return direct;

  const isMain = (label) => parseSemesterOrder(label) % 10 < 3;
  const main = labels.filter(isMain);
  const startYears = [
    ...new Set(main.map((label) => Math.floor(parseSemesterOrder(label) / 10))),
  ];
  const current =
    labels.find((label) => compact(label) === compact(data.currentSemester)) ??
    main.at(-1);
  const inYear = (label, year) =>
    Math.floor(parseSemesterOrder(label) / 10) === year;

  const terms = [...q.matchAll(/\bky (?:thu )?([1-9]\d?)\b/g)].map((match) =>
    Number(match[1])
  );
  const years = q.match(/\b(20\d{2})\s*[-/]\s*(20)?\d{2}\b/);
  const yearWord = q.match(
    /\bnam (?:thu )?(nhat|hai|ba|tu|nam|1|2|3|4|5|6)\b/
  )?.[1];
  const nth = { nhat: 1, hai: 2, ba: 3, tu: 4, nam: 5 };
  const wantedYear = years
    ? Number(years[1])
    : yearWord
      ? startYears[(nth[yearWord] ?? Number(yearWord)) - 1]
      : null;
  if (/\bky (?:he|phu)\b/.test(q)) {
    const summers = labels.filter((label) => !isMain(label));
    return wantedYear
      ? summers.filter((label) => inYear(label, wantedYear))
      : summers;
  }
  if (wantedYear)
    return labels.filter(
      (label) =>
        inYear(label, wantedYear) &&
        (!terms.length || terms.includes(parseSemesterOrder(label) % 10))
    );
  if (terms.length) return terms.map((term) => main[term - 1]).filter(Boolean);
  const position = main.indexOf(current);
  const beforeLast = /\bky truoc nua\b/;
  const found = [];
  if (/\bky (?:nay|hien tai)\b|\bthis ky\b|\bcurrent ky\b/.test(q))
    found.push(current);
  if (
    /\bky (?:truoc|vua roi|vua qua|gan nhat)\b|\blast ky\b|\bprevious ky\b/.test(
      q.replace(beforeLast, "")
    )
  )
    found.push(main[position - 1]);
  if (beforeLast.test(q)) found.push(main[position - 2]);
  return found.filter(Boolean);
}

const outcomeOf = (attempt) =>
  attempt && !attempt.isPending
    ? {
        letter: attempt.letter,
        gradePoint: attempt.gradePoint,
        finalScore: numberOf(attempt.finalScore),
      }
    : null;

// Shows each course as it was graded in the chosen semesters, not its best result.
export function courseInSemesters(row, semesters) {
  const attempt = row.attempts.find((item) =>
    semesters.includes(item.semester)
  );
  if (!attempt || attempt.isDisplayed) return row;
  return {
    ...row,
    ...attempt,
    credits: row.credits,
    bestGraded: outcomeOf(attempt),
    laterResult: row.bestGraded,
    previousAttempts: [],
  };
}

const pickCourse = (row) => ({
  subject: row.subjectName,
  credits: row.credits,
  score: numberOf(row.bestGraded?.finalScore),
  letter: row.bestGraded?.letter ?? null,
});

export function courseStats(courses) {
  const graded = courses.filter((row) => row.bestGraded);
  const scored = graded
    .filter(
      (row) => isGpaSubject(row) && numberOf(row.bestGraded.finalScore) !== null
    )
    .sort((a, b) => b.bestGraded.finalScore - a.bestGraded.finalScore);
  const byLetter = {};
  for (const row of graded.filter(isGpaSubject)) {
    const letter = row.bestGraded.letter || "?";
    byLetter[letter] = (byLetter[letter] || 0) + 1;
  }
  const top = scored[0]?.bestGraded.finalScore;
  const bottom = scored.at(-1)?.bestGraded.finalScore;
  const { gpa, credits } = calculateGpa(
    graded.map((row) => ({
      ...row,
      finalScore: row.bestGraded.finalScore,
      gradePoint: row.bestGraded.gradePoint,
      letter: row.bestGraded.letter,
    }))
  );
  return {
    courses: courses.length,
    totalCredits: courses.reduce(
      (sum, row) => sum + (Number(row.credits) || 0),
      0
    ),
    pendingCourses: courses.filter((row) => row.isPending).length,
    gpaCoursesByLetter: byLetter,
    ...(credits ? { gpa4: gpa.toFixed(2), gpaCredits: credits } : {}),
    ...(scored.length
      ? {
          highest: scored
            .filter((row) => row.bestGraded.finalScore === top)
            .slice(0, 5)
            .map(pickCourse),
          lowest: scored
            .filter((row) => row.bestGraded.finalScore === bottom)
            .slice(0, 5)
            .map(pickCourse),
        }
      : {}),
  };
}
