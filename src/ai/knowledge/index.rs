use std::{
    collections::{HashMap, HashSet},
    sync::LazyLock,
};

use indexmap::{IndexMap, IndexSet};

use super::{Entry, library};
use crate::{ai::text::fold, core::js::regex};

const NGRAM_SIZES: [usize; 2] = [3, 4];
const MIN_NGRAM_LETTERS: usize = 2;
const TERM_SATURATION: f64 = 1.2;
const PHRASE_BOOST: f64 = 1.8;

const STOP_WORDS: [&str; 42] = [
    "la", "va", "cua", "cho", "toi", "minh", "tao", "ban", "mot", "nhung", "cac", "co", "khong",
    "the", "nao", "bao", "nhieu", "truong", "uneti", "voi", "ve", "duoc", "hay", "xin", "hoi",
    "sao", "bi", "nhu", "nay", "kia", "trong", "khi", "neu", "ma", "de", "tu", "den", "gi", "dau",
    "lau", "can", "lam",
];

struct FieldWeight {
    boost: f64,
    length_penalty: f64,
}

const TITLE: FieldWeight = FieldWeight {
    boost: 3.2,
    length_penalty: 0.35,
};
const KEYWORDS: FieldWeight = FieldWeight {
    boost: 2.0,
    length_penalty: 0.35,
};
const BODY: FieldWeight = FieldWeight {
    boost: 1.0,
    length_penalty: 0.45,
};

pub type Ngrams = IndexMap<String, f64>;

struct Field {
    weight: FieldWeight,
    counts: HashMap<String, f64>,
    length: f64,
}

impl Field {
    fn new(text: &str, weight: FieldWeight) -> Self {
        let terms = terms_of(text);
        let length = terms.len().max(1) as f64;
        let mut counts = HashMap::new();
        for term in terms {
            *counts.entry(term).or_insert(0.0) += 1.0;
        }
        Self {
            weight,
            counts,
            length,
        }
    }

    fn weighted_count(&self, term: &str, average_length: f64) -> f64 {
        let count = self.counts.get(term).copied().unwrap_or(0.0);
        let penalty = self.weight.length_penalty;
        count * self.weight.boost / (1.0 - penalty + penalty * (self.length / average_length))
    }
}

pub struct Document {
    pub entry: &'static Entry,
    fields: [Field; 3],
    ngrams: Ngrams,
    ngram_norm: f64,
}

pub struct Index {
    pub documents: Vec<Document>,
    average_lengths: [f64; 3],
    term_rarity: HashMap<String, f64>,
    ngram_rarity: HashMap<String, f64>,
}

static INDEX: LazyLock<Index> = LazyLock::new(|| Index::new(&library().entries));

pub fn index() -> &'static Index {
    &INDEX
}

fn combined_text(entry: &Entry) -> String {
    format!("{} {} {}", entry.title, entry.keywords, entry.text)
}

pub fn words(text: &str) -> Vec<String> {
    let compounds = regex!(r"\b(bao) (luu|hiem|ve)\b|\b(mot|mo) (cua)\b");
    let folded = fold(text);
    let joined =
        compounds.replace_all_with(&folded, |pair| folded[pair.range()].replacen(' ', "_", 1));
    regex!(r"[a-z0-9+%_]+")
        .find_iter(&joined)
        .map(|word| &joined[word.range()])
        .filter(|word| word.len() > 1 && !STOP_WORDS.contains(word))
        .map(str::to_owned)
        .collect()
}

pub fn terms_of(text: &str) -> Vec<String> {
    let mut terms = words(text);
    let pairs: Vec<String> = terms.windows(2).map(|pair| pair.join("_")).collect();
    terms.extend(pairs);
    terms
}

pub fn ngrams_of(text: &str) -> Ngrams {
    let spaced = regex!(r"[^a-z0-9+%]+").replace_all(&fold(text), " ");
    let padded = format!(" {} ", spaced.trim());
    let mut ngrams = Ngrams::new();
    for size in NGRAM_SIZES {
        for window in padded.as_bytes().windows(size) {
            let ngram = std::str::from_utf8(window).expect("ascii text");
            if ngram.trim().len() >= MIN_NGRAM_LETTERS {
                *ngrams.entry(ngram.to_owned()).or_insert(0.0) += 1.0;
            }
        }
    }
    ngrams
}

fn document_counts<'a>(terms: impl Iterator<Item = &'a String>) -> HashMap<String, f64> {
    let mut counts = HashMap::new();
    for term in terms {
        *counts.entry(term.clone()).or_insert(0.0) += 1.0;
    }
    counts
}

impl Index {
    fn new(entries: &'static [Entry]) -> Self {
        let mut documents: Vec<Document> = entries
            .iter()
            .map(|entry| Document {
                entry,
                fields: [
                    Field::new(&entry.title, TITLE),
                    Field::new(&entry.keywords, KEYWORDS),
                    Field::new(&entry.text, BODY),
                ],
                ngrams: ngrams_of(&combined_text(entry)),
                ngram_norm: 1.0,
            })
            .collect();
        let size = documents.len() as f64;
        let average_lengths = [0, 1, 2].map(|field| {
            let total: f64 = documents.iter().map(|doc| doc.fields[field].length).sum();
            total / size
        });

        let term_sets: Vec<HashSet<&String>> = documents
            .iter()
            .map(|doc| {
                doc.fields
                    .iter()
                    .flat_map(|field| field.counts.keys())
                    .collect()
            })
            .collect();
        let mut term_rarity = document_counts(term_sets.into_iter().flatten());
        for rarity in term_rarity.values_mut() {
            *rarity = (1.0 + (size - *rarity + 0.5) / (*rarity + 0.5)).ln();
        }

        let mut ngram_rarity = document_counts(documents.iter().flat_map(|doc| doc.ngrams.keys()));
        for rarity in ngram_rarity.values_mut() {
            *rarity = (1.0 + size / *rarity).ln();
        }
        for document in &mut documents {
            for (ngram, weight) in &mut document.ngrams {
                *weight = (1.0 + weight.ln()) * ngram_rarity[ngram];
            }
            let squares: f64 = document.ngrams.values().map(|weight| weight * weight).sum();
            document.ngram_norm = squares.sqrt();
        }
        Self {
            documents,
            average_lengths,
            term_rarity,
            ngram_rarity,
        }
    }

    pub fn knows(&self, word: &str) -> bool {
        self.term_rarity.contains_key(word)
    }

    pub fn word_score(&self, document: &Document, query: &IndexSet<String>) -> f64 {
        query
            .iter()
            .filter_map(|term| {
                let rarity = self.term_rarity.get(term)?;
                let count: f64 = document
                    .fields
                    .iter()
                    .zip(self.average_lengths)
                    .map(|(field, average)| field.weighted_count(term, average))
                    .sum();
                let boost = if term.contains('_') {
                    PHRASE_BOOST
                } else {
                    1.0
                };
                Some(boost * rarity * (count * (TERM_SATURATION + 1.0)) / (count + TERM_SATURATION))
            })
            .sum()
    }

    pub fn spelling_score(&self, document: &Document, query: &Ngrams) -> f64 {
        let (mut product, mut squares) = (0.0, 0.0);
        for (ngram, count) in query {
            let Some(rarity) = self.ngram_rarity.get(ngram) else {
                continue;
            };
            let weight = (1.0 + count.ln()) * rarity;
            squares += weight * weight;
            product += weight * document.ngrams.get(ngram).copied().unwrap_or(0.0);
        }
        if product == 0.0 || squares == 0.0 {
            0.0
        } else {
            product / (squares.sqrt() * document.ngram_norm)
        }
    }
}
