import { AI_LIMITS, AI_QUERY_TERMS } from "../app/constants.js";
import { knowledge } from "../app/knowledge/uneti.js";
import { rankOf } from "../app/utils/format.js";

export const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D")
    .toLowerCase();

export const REGULATION_MATCH_SCORE = 19;

const STOP_WORDS = new Set(
  "la va cua cho toi minh tao ban mot nhung cac co khong the nao bao nhieu truong uneti voi ve duoc hay xin hoi sao bi nhu nay kia trong khi neu ma de tu den gi dau lau can lam".split(
    " "
  )
);

const cleanText = (str) =>
  String(str ?? "").replace(/[\u2022\u00B7\u2014\u2013]/g, "-");

export function normalizeQuery(value) {
  return AI_QUERY_TERMS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    fold(value)
  );
}

// Without accents these pairs lose a syllable to the stop words.
const COMPOUNDS = /\b(bao) (luu|hiem|ve)\b|\b(mot|mo) (cua)\b/g;

function extractWords(text) {
  return (
    fold(text)
      .replace(COMPOUNDS, (pair) => pair.replace(" ", "_"))
      .match(/[a-z0-9+%_]+/g) ?? []
  ).filter((t) => t.length > 1 && !STOP_WORDS.has(t));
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
  const cleaned = ` ${fold(text)
    .replace(/[^a-z0-9+%]+/g, " ")
    .trim()} `;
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
    .filter((item) => item.score >= ranked[0].score * 0.65)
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

// QĐ 832, Điều 13.
export function attendanceResult(absent) {
  return {
    score:
      absent === 0
        ? 10
        : (ATTENDANCE_BANDS.find(([limit]) => absent < limit)?.[1] ?? 0),
    banned: absent > 50,
  };
}

function attendanceScoreFor(question) {
  const text = fold(question);
  if (!/\b(nghi|vang|chuyen can)\b/.test(text)) return null;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:%|phan tram)/);
  if (!match) return null;
  const absent = Number(match[1].replace(",", "."));
  if (absent > 100) return null;
  return { absent, ...attendanceResult(absent) };
}

const GPA_MINIMUMS = [
  [/\bbao luu\b/, "leave-of-absence", 2, "bảo lưu vì nhu cầu cá nhân"],
  [
    /\bhoc bong\b/,
    "scholarship-conditions",
    2.5,
    "xét học bổng khuyến khích học tập",
  ],
  [/\b(tot nghiep|ra truong)\b/, "graduation", 2, "xét tốt nghiệp"],
];

const SCHOLARSHIP_LEVELS = [
  ["Xuất sắc", 3.6, 90],
  ["Giỏi", 3.2, 80],
  ["Khá", 2.5, 65],
];

// QĐ 863: study and training results must both reach the level.
export function scholarshipLevelOf(gpa, training) {
  return (
    SCHOLARSHIP_LEVELS.find(
      ([, minimumGpa, minimumTraining]) =>
        gpa >= minimumGpa && training >= minimumTraining
    )?.[0] ?? null
  );
}

const TRAINING_BANDS = [
  [90, "Xuất sắc"],
  [80, "Tốt"],
  [65, "Khá"],
  [50, "Trung bình"],
  [35, "Yếu"],
  [0, "Kém"],
];

export function trainingRankOf(score) {
  return score >= 0 && score <= 100
    ? TRAINING_BANDS.find(([minimum]) => score >= minimum)[1]
    : null;
}

export function trainingScoreFor(question) {
  const match = fold(question).match(
    /\b(?:ren luyen|drl)\D{0,20}?(\d{1,3}(?:[.,]\d+)?)|(\d{1,3}(?:[.,]\d+)?)\s*(?:diem )?(?:ren luyen|drl)\b/
  );
  if (!match) return null;
  if (/\b(?:duoi|tren|hon) (?:\d|diem)/.test(match[0])) return null;
  const score = Number((match[1] ?? match[2]).replace(",", "."));
  return trainingRankOf(score) ? score : null;
}

const LETTER_SCALE = [
  ["8,5", "10", 4, "A"],
  ["7,8", "8,4", 3.5, "B+"],
  ["7,0", "7,7", 3, "B"],
  ["6,3", "6,9", 2.5, "C+"],
  ["5,5", "6,2", 2, "C"],
  ["4,8", "5,4", 1.5, "D+"],
  ["4,0", "4,7", 1, "D"],
  ["3,0", "3,9", 0.5, "F+"],
  ["0", "2,9", 0, "F"],
];

const RULE_ANSWERS = [
  [
    /\b(?:quay cop|gian lan|phao)\b/,
    "violations",
    "Quay cóp, gian lận khi thi bị xử lý theo quy chế thi; văn bản trong app không ghi mức phạt cụ thể. Mức đình chỉ 1 năm hoặc buộc thôi học chỉ dành cho thi hộ và nhờ thi hộ.",
  ],
  [
    /\brut\b/,
    "withdraw",
    "Hạn rút học phần ở học kỳ chính (kỳ 1, kỳ 2) là hết tuần thứ 2; ở học kỳ phụ là hết tuần thứ 1.",
  ],
  [
    /\bthi lai\b/,
    "scholarship-conditions",
    "Sinh viên phải thi lại trong kỳ xét thì bị loại khỏi danh sách xét học bổng của kỳ đó, vì học bổng chỉ tính điểm thi lần thứ nhất.",
  ],
  [
    /\bha (?:bac|bang|hang)\b/,
    "degree-rank",
    "Quy định hạ bậc bằng chỉ áp dụng cho hạng Xuất sắc và Giỏi; hạng Khá trở xuống không bị hạ.",
  ],
];

// Thresholds in the question are compared here because small models misread them.
export function regulationChecks(
  question,
  sourceIds,
  { thresholdsOnly = false } = {}
) {
  const checks = [];
  const attendance = sourceIds.includes("attendance")
    ? attendanceScoreFor(question)
    : null;
  if (attendance)
    checks.push(
      `Vắng ${attendance.absent}% số tiết: điểm chuyên cần ${attendance.score}, ${attendance.banned ? "bị cấm thi" : "chưa bị cấm thi"}.`
    );
  const training = sourceIds.some((id) => /^(training|scholarship)-/.test(id))
    ? trainingScoreFor(question)
    : null;
  if (training !== null)
    checks.push(
      `Điểm rèn luyện ${training}: xếp loại ${trainingRankOf(training)}.`
    );
  const q = fold(question);
  if (
    !thresholdsOnly &&
    sourceIds.some((id) => /^(course-score|gpa|retake)$/.test(id))
  )
    for (const [low, high, point, letter] of LETTER_SCALE)
      if (
        new RegExp(
          `(?:^|[^\\p{L}\\d])${letter.replace("+", "\\+")}(?![\\p{L}\\d+])`,
          "u"
        ).test(question)
      )
        checks.push(
          `Điểm ${letter}: từ ${low} đến ${high} theo thang 10, bằng ${point} theo thang 4, ${point >= 1 ? "đạt" : "không đạt"}.`
        );
  for (const [words, id, answer] of RULE_ANSWERS)
    if (!thresholdsOnly && words.test(q) && sourceIds.includes(id))
      checks.push(answer);
  const [, , minimum, topic] =
    GPA_MINIMUMS.find(
      ([words, id]) => words.test(q) && sourceIds.includes(id)
    ) ?? [];
  const gpa = Number(
    q
      .match(/\bgpa\D{0,20}?([0-4](?:[.,]\d+)?)(?![\d.,]*\d)/)?.[1]
      .replace(",", ".") ?? NaN
  );
  if (topic && gpa <= 4) {
    checks.push(
      `GPA trong câu hỏi là ${gpa}: ${gpa >= minimum ? "đạt" : "không đạt"} mức tối thiểu ${minimum.toFixed(2).replace(".", ",")} để ${topic}${gpa >= minimum ? "; vẫn cần đủ các điều kiện khác" : ""}.`
    );
    if (minimum === 2.5 && training !== null) {
      const level = scholarshipLevelOf(gpa, training);
      checks.push(
        `GPA ${gpa} và rèn luyện ${training}: ${level ? `đạt điều kiện học bổng loại ${level} (học tập mức ${rankOf(gpa)}, rèn luyện mức ${trainingRankOf(training)}, xét theo mức thấp hơn)` : "không đủ điều kiện học bổng"}.`
      );
    }
  }
  return checks;
}

// Campus topics the documents do not cover but share words with ones they do.
const UNCOVERED_TOPICS =
  /\b(ky tuc xa|tuyen sinh|diem chuan|can ?tin|cang tin|nha an|xe buyt|gui xe|ve xe|wifi|dong phuc|(?:mat|lam lai|cap lai) the|hieu truong|nghi (?:tet|he|le)|tet .*nghi|(?:han|lich|khi nao|bao gio) (?:dong|nop) hoc phi)\b/;

function isOutOfCorpusTopic(query) {
  const q = fold(query);
  if (UNCOVERED_TOPICS.test(q)) return true;
  if (
    /\bhoc phi\b/.test(q) &&
    /\b(bao nhieu|muc|gia|mot tin chi|1 tin chi)\b/.test(q) &&
    !/\b(mien|giam|no|muon|tre|cham|qua han|khong dong|chua dong|tru)\b/.test(q)
  )
    return true;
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

async function embedCorpus(embedFn, signal) {
  const vectors = [];
  for (let i = 0; i < indexedDocs.length; i += AI_LIMITS.EMBED_INPUTS) {
    const texts = indexedDocs
      .slice(i, i + AI_LIMITS.EMBED_INPUTS)
      .map((d) => d.combinedText);
    const batch = await embedFn(texts, { signal });
    if (!Array.isArray(batch) || batch.length !== texts.length) return null;
    vectors.push(...batch);
  }
  return vectors;
}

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

  // Skip the embedding round trip when the words alone settle the topic.
  const lexical = selectTop(fuseRanks(bm25Scores, vecScores), limit);
  if (lexical[0]?.score >= REGULATION_MATCH_SCORE) return lexical;

  let denseScores = null;
  if (typeof embedFn === "function") {
    try {
      const key = embedKey || embedFn;
      if (!cachedDenseVectors || cachedEmbedKey !== key) {
        const vectors = await embedCorpus(embedFn, signal);
        if (vectors) {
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

  return denseScores
    ? selectTop(fuseRanks(bm25Scores, vecScores, denseScores), limit)
    : lexical;
}
