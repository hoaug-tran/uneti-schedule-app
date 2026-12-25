import { AI_QUERY_TERMS } from "../app/constants.js";
import { knowledge } from "../app/knowledge/uneti.js";

export const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D")
    .toLowerCase();

export const REGULATION_MATCH_SCORE = 19;

const STOP_WORDS = new Set(
  "la va cua cho toi minh tao ban mot nhung cac co khong the nao bao nhieu truong uneti voi ve duoc hay xin hoi sao bi nhu nay kia trong khi neu ma de tu den".split(
    " "
  )
);

const cleanText = (str) => String(str ?? "").replace(/[\u2022\u00B7\u2014\u2013]/g, "-");

export function normalizeQuery(value) {
  return AI_QUERY_TERMS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    fold(value)
  );
}

function extractWords(text) {
  return (fold(text).match(/[a-z0-9+%]+/g) ?? []).filter(
    (t) => t.length > 1 && !STOP_WORDS.has(t)
  );
}

function extractLexicalTerms(text) {
  const words = extractWords(text);
  const terms = [...words];
  for (let i = 0; i < words.length - 1; i++) {
    terms.push(`${words[i]}_${words[i + 1]}`);
  }
  return terms;
}

function buildFieldFreq(terms) {
  const freq = Object.create(null);
  for (const t of terms) {
    freq[t] = (freq[t] || 0) + 1;
  }
  return freq;
}

function extractCharNgrams(text) {
  const cleaned = ` ${fold(text).replace(/[^a-z0-9+%]+/g, " ").trim()} `;
  const grams = new Map();
  for (const n of [3, 4]) {
    for (let i = 0; i <= cleaned.length - n; i++) {
      const g = cleaned.slice(i, i + n);
      if (g.trim().length >= 2) {
        grams.set(g, (grams.get(g) || 0) + 1);
      }
    }
  }
  return grams;
}

const indexedDocs = knowledge.map((entry) => {
  const combinedText = `${entry.title} ${entry.keywords} ${entry.text}`;
  const titleTerms = extractLexicalTerms(entry.title);
  const keywordTerms = extractLexicalTerms(entry.keywords);
  const bodyTerms = extractLexicalTerms(entry.text);
  const termSet = new Set([...titleTerms, ...keywordTerms, ...bodyTerms]);
  const ngrams = extractCharNgrams(combinedText);
  return {
    entry,
    combinedText,
    titleFreq: buildFieldFreq(titleTerms),
    titleLen: titleTerms.length || 1,
    keywordFreq: buildFieldFreq(keywordTerms),
    keywordLen: keywordTerms.length || 1,
    bodyFreq: buildFieldFreq(bodyTerms),
    bodyLen: bodyTerms.length || 1,
    termSet,
    ngrams,
    ngramNorm: 0,
    ngramWeights: new Map(),
  };
});

const CORPUS_SIZE = indexedDocs.length || 1;
const AVG_TITLE_LEN =
  indexedDocs.reduce((sum, d) => sum + d.titleLen, 0) / CORPUS_SIZE;
const AVG_KEYWORD_LEN =
  indexedDocs.reduce((sum, d) => sum + d.keywordLen, 0) / CORPUS_SIZE;
const AVG_BODY_LEN =
  indexedDocs.reduce((sum, d) => sum + d.bodyLen, 0) / CORPUS_SIZE;

const idfTable = Object.create(null);
for (const doc of indexedDocs) {
  for (const t of doc.termSet) {
    idfTable[t] = (idfTable[t] || 0) + 1;
  }
}
for (const t of Object.keys(idfTable)) {
  const df = idfTable[t];
  idfTable[t] = Math.log(1 + (CORPUS_SIZE - df + 0.5) / (df + 0.5));
}

const ngramDf = new Map();
for (const doc of indexedDocs) {
  for (const g of doc.ngrams.keys()) {
    ngramDf.set(g, (ngramDf.get(g) || 0) + 1);
  }
}
for (const doc of indexedDocs) {
  let sq = 0;
  for (const [g, count] of doc.ngrams) {
    const df = ngramDf.get(g) || 1;
    const idf = Math.log(1 + CORPUS_SIZE / df);
    const w = (1 + Math.log(count)) * idf;
    doc.ngramWeights.set(g, w);
    sq += w * w;
  }
  doc.ngramNorm = Math.sqrt(sq) || 1;
}

const CORPUS_VOCAB = new Set(Object.keys(idfTable));

function computeBm25F(doc, queryTerms) {
  let score = 0;
  const seen = new Set();
  const k1 = 1.2;
  for (const t of queryTerms) {
    if (seen.has(t)) continue;
    seen.add(t);
    const idf = idfTable[t];
    if (!idf) continue;
    const tfTitle = doc.titleFreq[t] || 0;
    const tfKey = doc.keywordFreq[t] || 0;
    const tfBody = doc.bodyFreq[t] || 0;
    if (!tfTitle && !tfKey && !tfBody) continue;
    const pseudoTf =
      (tfTitle * 3.2) / (1 - 0.35 + 0.35 * (doc.titleLen / AVG_TITLE_LEN)) +
      (tfKey * 2.0) / (1 - 0.35 + 0.35 * (doc.keywordLen / AVG_KEYWORD_LEN)) +
      (tfBody * 1.0) / (1 - 0.45 + 0.45 * (doc.bodyLen / AVG_BODY_LEN));
    const phraseBoost = t.includes("_") ? 1.8 : 1.0;
    score += phraseBoost * idf * ((pseudoTf * (k1 + 1)) / (pseudoTf + k1));
  }
  return score;
}

function computeSubwordCosine(doc, queryNgrams) {
  let dot = 0;
  let qSq = 0;
  for (const [g, count] of queryNgrams) {
    const df = ngramDf.get(g);
    if (!df) continue;
    const idf = Math.log(1 + CORPUS_SIZE / df);
    const qw = (1 + Math.log(count)) * idf;
    qSq += qw * qw;
    const dw = doc.ngramWeights.get(g);
    if (dw) dot += qw * dw;
  }
  if (!dot || !qSq) return 0;
  return dot / (Math.sqrt(qSq) * doc.ngramNorm);
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

function fuseRanks(bm25Scores, vecScores, denseScores = null) {
  const rankMap = (scores) => {
    const order = scores
      .map((s, idx) => ({ s, idx }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const ranks = new Map();
    order.forEach((item, pos) => ranks.set(item.idx, pos + 1));
    return ranks;
  };
  const rBm25 = rankMap(bm25Scores);
  const rVec = rankMap(vecScores);
  const rDense = denseScores ? rankMap(denseScores) : null;
  const k = 20;
  return indexedDocs.map((doc, idx) => {
    const bScore = bm25Scores[idx];
    const vScore = vecScores[idx];
    const dScore = denseScores ? denseScores[idx] : 0;
    const hasSignal = bScore >= 2.2 || vScore >= 0.18 || dScore >= 0.55;
    if (!hasSignal) return { doc, score: 0, bScore, vScore, dScore };
    let rrf = 0;
    if (rBm25.has(idx)) rrf += 1.6 / (k + rBm25.get(idx));
    if (rVec.has(idx)) rrf += 1.0 / (k + rVec.get(idx));
    if (rDense && rDense.has(idx) && dScore >= 0.45)
      rrf += 2.0 / (k + rDense.get(idx));
    const combined = rrf * 100 + bScore * 0.65 + vScore * 12 + dScore * 10;
    return { doc, score: combined, bScore, vScore, dScore };
  });
}

function formatEntry(doc, score) {
  return {
    ...doc.entry,
    title: cleanText(doc.entry.title),
    text: cleanText(doc.entry.text),
    source: cleanText(doc.entry.source),
    scope: cleanText(doc.entry.scope),
    score,
  };
}

function selectTop(fused, limit) {
  const ranked = fused
    .filter((item) => item.score >= 8.5)
    .sort((a, b) => b.score - a.score);
  return ranked
    .filter((item) => item.score >= ranked[0].score * 0.5)
    .slice(0, limit)
    .map((item) => formatEntry(item.doc, item.score));
}

const ATTENDANCE_BANDS = [
  [0, 10],
  [10, 8],
  [20, 6],
  [35, 4],
  [50, 2],
];

function attendanceScoreFor(question) {
  const text = fold(question);
  if (!/\b(nghi|vang|chuyen can)\b/.test(text)) return null;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:%|phan tram)/);
  if (!match) return null;
  const absent = Number(match[1].replace(",", "."));
  if (absent > 100) return null;
  const score =
    absent === 0
      ? 10
      : (ATTENDANCE_BANDS.find(([limit]) => absent < limit)?.[1] ?? 0);
  return { absent, score, banned: absent > 50 };
}

const GPA_MINIMUMS = {
  "leave-of-absence": "bảo lưu vì nhu cầu cá nhân",
  graduation: "xét tốt nghiệp",
};

// Thresholds in the question are compared here because small models misread them.
export function regulationChecks(question, sourceIds) {
  const checks = [];
  const attendance = sourceIds.includes("attendance")
    ? attendanceScoreFor(question)
    : null;
  if (attendance)
    checks.push(
      `Vắng ${attendance.absent}% số tiết: điểm chuyên cần ${attendance.score}, ${attendance.banned ? "bị cấm thi" : "chưa bị cấm thi"}.`
    );
  const topic = GPA_MINIMUMS[sourceIds[0]];
  const gpa = fold(question).match(/\bgpa\D{0,20}?([0-4](?:[.,]\d+)?)(?![\d.,]*\d)/);
  if (topic && gpa) {
    const value = Number(gpa[1].replace(",", "."));
    if (value <= 4)
      checks.push(
        `GPA trong câu hỏi là ${value}: ${value >= 2 ? "đạt" : "không đạt"} mức tối thiểu 2,00 để ${topic}${value >= 2 ? "; vẫn cần đủ các điều kiện khác" : ""}.`
      );
  }
  return checks;
}

function isOutOfCorpusTopic(query) {
  const q = fold(query);
  if (
    /\b(hoc phi|mien giam hoc phi|ky tuc xa|bao hiem y te|diem ren luyen|tuyen sinh)\b/.test(
      q
    )
  ) {
    return true;
  }
  const words = extractWords(q);
  if (!words.length) return true;
  const matchedWords = words.filter((w) => CORPUS_VOCAB.has(w));
  return matchedWords.length === 0 && words.length > 0;
}

export function searchKnowledge(query, limit = 3) {
  const normalized = normalizeQuery(query);
  if (!normalized.trim() || isOutOfCorpusTopic(normalized)) return [];
  const queryTerms = extractLexicalTerms(normalized);
  if (!queryTerms.length) return [];
  const queryNgrams = extractCharNgrams(normalized);

  const bm25Scores = indexedDocs.map((doc) => computeBm25F(doc, queryTerms));
  const vecScores = indexedDocs.map((doc) =>
    computeSubwordCosine(doc, queryNgrams)
  );
  const fused = fuseRanks(bm25Scores, vecScores, null);

  return selectTop(fused, limit);
}

let cachedDenseVectors = null;
let cachedEmbedKey = null;

export async function searchKnowledgeHybrid(
  query,
  { limit = 3, embedFn = null, embedKey = null, signal = null } = {}
) {
  const normalized = normalizeQuery(query);
  if (!normalized.trim() || isOutOfCorpusTopic(normalized)) return [];
  const queryTerms = extractLexicalTerms(normalized);
  const queryNgrams = extractCharNgrams(normalized);
  const bm25Scores = indexedDocs.map((doc) => computeBm25F(doc, queryTerms));
  const vecScores = indexedDocs.map((doc) =>
    computeSubwordCosine(doc, queryNgrams)
  );

  let denseScores = null;
  if (typeof embedFn === "function") {
    try {
      const key = embedKey || embedFn;
      if (!cachedDenseVectors || cachedEmbedKey !== key) {
        const vectors = await embedFn(
          indexedDocs.map((d) => d.combinedText),
          { signal }
        );
        if (Array.isArray(vectors) && vectors.length === indexedDocs.length) {
          cachedDenseVectors = vectors;
          cachedEmbedKey = key;
        }
      }
      if (cachedDenseVectors) {
        const qVecs = await embedFn([normalized], { signal });
        if (Array.isArray(qVecs) && Array.isArray(qVecs[0])) {
          denseScores = cachedDenseVectors.map((dv) =>
            cosineSimilarity(qVecs[0], dv)
          );
        }
      }
    } catch {
      denseScores = null;
    }
  }

  const fused = fuseRanks(bm25Scores, vecScores, denseScores);
  return selectTop(fused, limit);
}
