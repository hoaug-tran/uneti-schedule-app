use std::cmp::Ordering;

use indexmap::IndexSet;

use super::{
    Entry,
    index::{Index, Ngrams, index, ngrams_of, terms_of, words},
};
use crate::{
    ai::text::{fold, normalize_query},
    core::js::{RegexExt, regex},
};

pub const REGULATION_MATCH_SCORE: f64 = 19.0;

const RANK_OFFSET: f64 = 20.0;
const RANK_SCALE: f64 = 100.0;
const MIN_SCORE: f64 = 8.5;
const MIN_SHARE_OF_BEST: f64 = 0.65;

struct Signal {
    scores: Vec<f64>,
    threshold: f64,
    rank_weight: f64,
    score_weight: f64,
}

impl Signal {
    fn words(scores: Vec<f64>) -> Self {
        Self {
            scores,
            threshold: 2.2,
            rank_weight: 1.6,
            score_weight: 0.65,
        }
    }

    fn spelling(scores: Vec<f64>) -> Self {
        Self {
            scores,
            threshold: 0.18,
            rank_weight: 1.0,
            score_weight: 12.0,
        }
    }

    fn is_strong(&self, index: usize) -> bool {
        self.scores[index] >= self.threshold
    }

    fn rank_shares(&self) -> Vec<f64> {
        let mut order: Vec<usize> = (0..self.scores.len())
            .filter(|&index| self.scores[index] > 0.0)
            .collect();
        order.sort_by(|&a, &b| descending(self.scores[a], self.scores[b]));
        let mut shares = vec![0.0; self.scores.len()];
        for (rank, index) in order.into_iter().enumerate() {
            shares[index] = self.rank_weight / (RANK_OFFSET + rank as f64 + 1.0);
        }
        shares
    }
}

#[derive(Clone, Copy)]
pub struct Match {
    pub entry: &'static Entry,
    pub score: f64,
}

fn descending(a: f64, b: f64) -> Ordering {
    b.total_cmp(&a)
}

fn is_uncovered(query: &str) -> bool {
    let query = fold(query);
    let topic = regex!(
        r"\b(ky tuc xa|tuyen sinh|diem chuan|can ?tin|cang tin|nha an|xe buyt|gui xe|ve xe|wifi|dong phuc|(?:mat|lam lai|cap lai) the|hieu truong|nghi (?:tet|he|le)|tet .*nghi|(?:han|lich|khi nao|bao gio) (?:dong|nop) hoc phi)\b"
    );
    let asks_tuition = regex!(r"\bhoc phi\b").test(&query)
        && regex!(r"\b(bao nhieu|muc|gia|mot tin chi|1 tin chi)\b").test(&query)
        && !regex!(r"\b(mien|giam|no|muon|tre|cham|qua han|khong dong|chua dong|tru)\b")
            .test(&query);
    topic.test(&query) || asks_tuition || !words(&query).iter().any(|word| index().knows(word))
}

struct Query {
    signals: [Signal; 2],
}

impl Query {
    fn new(question: &str) -> Option<Self> {
        let text = normalize_query(question);
        if text.trim().is_empty() || is_uncovered(&text) {
            return None;
        }
        let terms: IndexSet<String> = terms_of(&text).into_iter().collect();
        let ngrams = ngrams_of(&text);
        let index = index();
        Some(Self {
            signals: [
                Signal::words(word_scores(index, &terms)),
                Signal::spelling(spelling_scores(index, &ngrams)),
            ],
        })
    }

    fn best(&self, limit: usize) -> Vec<Match> {
        let documents = &index().documents;
        let shares: Vec<Vec<f64>> = self.signals.iter().map(Signal::rank_shares).collect();
        let mut ranked: Vec<Match> = documents
            .iter()
            .enumerate()
            .filter(|(index, _)| self.signals.iter().any(|signal| signal.is_strong(*index)))
            .map(|(index, document)| Match {
                entry: document.entry,
                score: shares.iter().map(|share| share[index]).sum::<f64>() * RANK_SCALE
                    + self
                        .signals
                        .iter()
                        .map(|signal| signal.scores[index] * signal.score_weight)
                        .sum::<f64>(),
            })
            .filter(|found| found.score >= MIN_SCORE)
            .collect();
        ranked.sort_by(|a, b| descending(a.score, b.score));
        let Some(best) = ranked.first().map(|found| found.score) else {
            return ranked;
        };
        ranked.retain(|found| found.score >= best * MIN_SHARE_OF_BEST);
        ranked.truncate(limit);
        ranked
    }
}

fn word_scores(index: &Index, terms: &IndexSet<String>) -> Vec<f64> {
    let score = |document| index.word_score(document, terms);
    index.documents.iter().map(score).collect()
}

fn spelling_scores(index: &Index, ngrams: &Ngrams) -> Vec<f64> {
    let score = |document| index.spelling_score(document, ngrams);
    index.documents.iter().map(score).collect()
}

pub fn search(question: &str, limit: usize) -> Vec<Match> {
    Query::new(question).map_or_else(Vec::new, |query| query.best(limit))
}

pub fn best_match(question: &str) -> Option<Match> {
    search(question, 1).into_iter().next()
}
