import { AI_QUERY_TERMS } from "../app/constants.js";
import { knowledge } from "../app/knowledge/uneti.js";

export const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D")
    .toLowerCase();
const stop = new Set(
  "la va cua thi cho toi minh tao ban mot nhung cac co khong the nao bao nhieu truong uneti voi ve duoc hay xin hoi".split(
    " "
  )
);
const tokens = (text) =>
  [...new Set(fold(text).match(/[a-z0-9+%]+/g) ?? [])].filter(
    (t) => t.length > 1 && !stop.has(t)
  );

export function normalizeQuery(value) {
  return AI_QUERY_TERMS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    fold(value)
  );
}

export function searchKnowledge(query, limit = 3) {
  query = normalizeQuery(query);
  if (
    /hoc phi|ren luyen|bao hiem|ky tuc xa|mien giam|tuyen sinh|hoc bong cu the|hoc bong bao nhieu/.test(
      fold(query)
    )
  )
    return [];
  const terms = tokens(query);
  if (!terms.length) return [];
  return knowledge
    .map((entry) => {
      const title = fold(`${entry.title} ${entry.keywords}`),
        body = fold(entry.text);
      let score = terms.reduce(
        (sum, term) =>
          sum + (title.includes(term) ? 3 : 0) + (body.includes(term) ? 1 : 0),
        0
      );
      const q = fold(query);
      if (/ha (bac|hang)|5%/.test(q) && entry.id === "degree-rank") score += 35;
      if (/canh bao|thoi hoc/.test(q) && entry.id === "warning") score += 30;
      if (/hoc bong/.test(q) && entry.id === "gpa") score += 25;
      if (
        /diem qua trinh|diem thi|40.*60|tinh diem hoc phan/.test(q) &&
        entry.id === "course-score"
      )
        score += 25;
      return { ...entry, score };
    })
    .filter((entry) => entry.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
