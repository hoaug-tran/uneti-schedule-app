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

const indexedDocs = knowledge.map((entry) => {
  const docTokens = [
    ...tokens(entry.title),
    ...tokens(entry.title),
    ...tokens(entry.keywords),
    ...tokens(entry.text),
  ];
  const freq = {};
  for (const t of docTokens) {
    freq[t] = (freq[t] || 0) + 1;
  }
  return {
    entry,
    len: docTokens.length,
    freq,
    tokenSet: new Set(docTokens),
  };
});

const CORPUS_SIZE = indexedDocs.length;
const AVG_DOC_LEN =
  indexedDocs.reduce((sum, d) => sum + d.len, 0) / (CORPUS_SIZE || 1);

const idfTable = {};
for (const d of indexedDocs) {
  for (const t of d.tokenSet) {
    idfTable[t] = (idfTable[t] || 0) + 1;
  }
}
for (const t of Object.keys(idfTable)) {
  const df = idfTable[t];
  idfTable[t] = Math.log(1 + (CORPUS_SIZE - df + 0.5) / (df + 0.5));
}

function computeBm25(doc, queryTokens) {
  let score = 0;
  for (const t of queryTokens) {
    const tf = doc.freq[t] || 0;
    if (tf > 0) {
      const idf = idfTable[t] || 0.5;
      score +=
        idf *
        ((tf * 2.2) /
          (tf + 1.2 * (0.25 + 0.75 * (doc.len / AVG_DOC_LEN))));
    }
  }
  return score;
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

  const q = fold(query);

  return indexedDocs
    .map((doc) => {
      let score = computeBm25(doc, terms);
      if (/ha (bac|hang)|5%/.test(q) && doc.entry.id === "degree-rank") score += 35;
      if (/canh bao|thoi hoc/.test(q) && doc.entry.id === "warning") score += 30;
      if (/hoc bong/.test(q) && doc.entry.id === "gpa") score += 25;
      if (
        /diem qua trinh|diem thi|40.*60|tinh diem hoc phan/.test(q) &&
        doc.entry.id === "course-score"
      )
        score += 25;

      const cleanText = (str) =>
        String(str ?? "").replace(/[•·—–]/g, "-");

      return {
        ...doc.entry,
        title: cleanText(doc.entry.title),
        text: cleanText(doc.entry.text),
        source: cleanText(doc.entry.source),
        scope: cleanText(doc.entry.scope),
        score,
      };
    })
    .filter((entry) => entry.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
