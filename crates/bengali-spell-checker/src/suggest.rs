use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use crate::normalize::normalize;

/// Generated strings per call. Two full edit passes would otherwise be quadratic.
const CANDIDATE_CAP: usize = 2000;
/// First spellbook hits outrank a two-edit confusion; the rest do not.
const SPELLBOOK_TOP: u32 = 5;
/// One edit, spellbook's first five, two edits, then later spellbook hits.
/// Bonuses 16/8/4/0; frequency weight 0.25 cannot cross a gap of 4. One spellbook place is about a 5× count.
const TIER_BONUS: [f64; 4] = [16.0, 8.0, 4.0, 0.0];
const FREQ_WEIGHT: f64 = 0.25;
const POSITION_WEIGHT: f64 = 0.4;
const MISSING_POSITION: f64 = 12.0;

const HASANT: char = '\u{09CD}';
const NUKTA: char = '\u{09BC}';
const CHANDRA: char = '\u{0981}';
const VISARGA: char = '\u{0983}';
const YA: &str = "\u{09CD}\u{09AF}";
const CHANDRA_STR: &str = "\u{0981}";

const CLASSES: [&str; 7] = ["িী", "ুূ", "নণ", "শষস", "জয", "ংঙ", "তৎ"];
const GROUPS: [&[&str]; 6] = [
    &["\u{0999}\u{09CD}\u{0997}", "\u{0982}"],
    &["\u{09A1}\u{09BC}", "\u{09A2}\u{09BC}"],
    &["\u{09B0}", "\u{09A1}\u{09BC}"],
    &["\u{09AF}\u{09BC}", "\u{09AF}"],
    &["\u{099E}\u{09CD}\u{099A}", "\u{09A8}\u{09CD}\u{099A}"],
    &["\u{0995}\u{09CD}\u{09B7}", "\u{0996}"],
];

struct Edit {
    word: String,
    distance: u8,
}

#[derive(Clone)]
struct Ranked {
    word: String,
    tier: u8,
    count: u64,
    pos: u32,
}

pub(crate) fn parse_frequencies(text: &str) -> HashMap<String, u64> {
    let mut map = HashMap::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((word, rest)) = line.split_once('\t') else {
            continue;
        };
        let Ok(count) = rest.split('\t').next().unwrap_or("").trim().parse::<u64>() else {
            continue;
        };
        let word = normalize(word.trim());
        if word.is_empty() {
            continue;
        }
        map.entry(word)
            .and_modify(|slot: &mut u64| *slot = (*slot).max(count))
            .or_insert(count);
    }
    map
}

pub(crate) fn parse_variants(text: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((left, right)) = line.split_once('\t') else {
            continue;
        };
        let variant = normalize(left.split('/').next().unwrap_or("").trim());
        let standard = normalize(right.trim());
        if variant.is_empty() || standard.is_empty() || variant == standard {
            continue;
        }
        map.entry(variant).or_insert(standard);
    }
    map
}

#[derive(Clone, Copy)]
struct Weights {
    freq: f64,
    pos: f64,
}

impl Weights {
    const fn defaults() -> Self {
        Self {
            freq: FREQ_WEIGHT,
            pos: POSITION_WEIGHT,
        }
    }
}

pub(crate) fn rank(
    query: &str,
    spellbook: Vec<String>,
    freq: &HashMap<String, u64>,
    variants: &HashMap<String, String>,
    accepted: impl FnMut(&str) -> bool,
    limit: usize,
) -> Vec<String> {
    order(
        candidates(query, spellbook, freq, variants, accepted),
        Weights::defaults(),
        limit,
    )
}

fn candidates(
    query: &str,
    spellbook: Vec<String>,
    freq: &HashMap<String, u64>,
    variants: &HashMap<String, String>,
    mut accepted: impl FnMut(&str) -> bool,
) -> Vec<Ranked> {
    let mut spell_pos = HashMap::new();
    for item in spellbook {
        let item = normalize(&item);
        if item == query {
            continue;
        }
        let pos = u32::try_from(spell_pos.len()).unwrap_or(u32::MAX);
        spell_pos.entry(item).or_insert(pos);
    }

    let mut distance = HashMap::new();
    for edit in confuse(query, variants) {
        if edit.word == query {
            continue;
        }
        distance
            .entry(edit.word)
            .and_modify(|slot: &mut u8| *slot = (*slot).min(edit.distance))
            .or_insert(edit.distance);
    }

    let mut ranked = Vec::new();
    let mut seen = HashSet::new();
    for (word, pos) in &spell_pos {
        if !accepted(word) {
            continue;
        }
        seen.insert(word.clone());
        ranked.push(features(
            word.clone(),
            distance.get(word).copied(),
            Some(*pos),
            freq.get(word).copied().unwrap_or(0),
        ));
    }
    for (word, dist) in &distance {
        if seen.contains(word) || !accepted(word) {
            continue;
        }
        ranked.push(features(
            word.clone(),
            Some(*dist),
            None,
            freq.get(word).copied().unwrap_or(0),
        ));
    }
    ranked
}

fn order(mut ranked: Vec<Ranked>, weights: Weights, limit: usize) -> Vec<String> {
    ranked.sort_by(|a, b| cmp_ranked(a, b, weights));
    ranked.truncate(limit);
    ranked.into_iter().map(|item| item.word).collect()
}

fn features(word: String, distance: Option<u8>, pos: Option<u32>, count: u64) -> Ranked {
    let mut tier = 4u8;
    if let Some(pos) = pos {
        tier = if pos < SPELLBOOK_TOP { 1 } else { 3 };
    }
    if let Some(distance) = distance {
        let edit_tier = if distance <= 1 { 0 } else { 2 };
        tier = tier.min(edit_tier);
    }
    Ranked {
        word,
        tier,
        count,
        pos: pos.unwrap_or(u32::MAX),
    }
}

fn cmp_ranked(a: &Ranked, b: &Ranked, weights: Weights) -> Ordering {
    preference(b, weights)
        .total_cmp(&preference(a, weights))
        .then(a.pos.cmp(&b.pos))
        .then(a.word.cmp(&b.word))
}

fn preference(item: &Ranked, weights: Weights) -> f64 {
    let pos = if item.pos == u32::MAX {
        MISSING_POSITION
    } else {
        f64::from(item.pos)
    };
    let bonus = TIER_BONUS
        .get(usize::from(item.tier))
        .copied()
        .unwrap_or(0.0);
    bonus + (1.0 + item.count as f64).ln() * weights.freq - pos * weights.pos
}

fn confuse(word: &str, variants: &HashMap<String, String>) -> Vec<Edit> {
    let mut seen = HashSet::new();
    seen.insert(word.to_string());
    let mut first = Vec::new();
    for cand in one_edit(word, variants) {
        if seen.insert(cand.clone()) {
            first.push(cand);
            if first.len() >= CANDIDATE_CAP {
                return first
                    .into_iter()
                    .map(|word| Edit { word, distance: 1 })
                    .collect();
            }
        }
    }
    let mut out = Vec::with_capacity(first.len());
    for word in &first {
        out.push(Edit {
            word: word.clone(),
            distance: 1,
        });
    }
    for base in &first {
        if out.len() >= CANDIDATE_CAP {
            break;
        }
        for cand in one_edit(base, variants) {
            if seen.insert(cand.clone()) {
                out.push(Edit {
                    word: cand,
                    distance: 2,
                });
                if out.len() >= CANDIDATE_CAP {
                    break;
                }
            }
        }
    }
    out
}

fn one_edit(word: &str, variants: &HashMap<String, String>) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(standard) = variants.get(word) {
        out.push(standard.clone());
    }
    apply_groups(word, &mut out);
    apply_classes(word, &mut out);
    push_deletes(word, &mut out);
    push_inserts(word, &mut out);
    let mut seen = HashSet::with_capacity(out.len());
    out.retain(|item| !item.is_empty() && seen.insert(item.clone()));
    out
}

fn apply_classes(word: &str, out: &mut Vec<String>) {
    let chars: Vec<char> = word.chars().collect();
    let mut byte = 0;
    for (index, ch) in chars.iter().copied().enumerate() {
        let len = ch.len_utf8();
        let prev = index.checked_sub(1).map(|slot| chars[slot]);
        let next = chars.get(index + 1).copied();
        for class in CLASSES {
            if !class.contains(ch) {
                continue;
            }
            // য inside য় or ্য is a different confusion than জ/য.
            if ch == 'য' && (next == Some(NUKTA) || prev == Some(HASANT)) {
                break;
            }
            let mut buf = [0u8; 4];
            for alt in class.chars() {
                if alt != ch {
                    out.push(splice(word, byte, byte + len, alt.encode_utf8(&mut buf)));
                }
            }
            break;
        }
        byte += len;
    }
}

fn apply_groups(word: &str, out: &mut Vec<String>) {
    for group in GROUPS {
        let mut index = 0;
        while index < word.len() {
            let mut matched: Option<&str> = None;
            for pat in group {
                if word[index..].starts_with(pat)
                    && matched.is_none_or(|current| pat.len() > current.len())
                {
                    matched = Some(pat);
                }
            }
            if let Some(pat) = matched {
                for alt in group {
                    if *alt != pat {
                        out.push(splice(word, index, index + pat.len(), alt));
                    }
                }
                index += pat.len();
            } else {
                index += next_len(word, index);
            }
        }
    }
}

fn push_deletes(word: &str, out: &mut Vec<String>) {
    let mut index = 0;
    while index < word.len() {
        let ch = next_char(word, index).expect("index on a char boundary");
        let len = ch.len_utf8();
        if ch == CHANDRA {
            out.push(splice(word, index, index + len, ""));
        }
        index += len;
    }
    let mut start = 0;
    while let Some(rel) = word[start..].find(YA) {
        let index = start + rel;
        if consonant_before(word, index) {
            out.push(splice(word, index, index + YA.len(), ""));
        }
        start = index + YA.len();
    }
    if let Some(stem) = word.strip_suffix(VISARGA) {
        out.push(stem.to_string());
    }
}

fn push_inserts(word: &str, out: &mut Vec<String>) {
    let mut index = 0;
    while index < word.len() {
        let ch = next_char(word, index).expect("index on a char boundary");
        let len = ch.len_utf8();
        if preceded_by_hasant(word, index) {
            index += len;
            continue;
        }
        if let Some(end) = base_end(word, index) {
            let next = next_char(word, end);
            if next != Some(HASANT) {
                if next != Some(CHANDRA) {
                    out.push(splice(word, end, end, CHANDRA_STR));
                }
                if is_consonant(ch) && !word[end..].starts_with(YA) {
                    out.push(splice(word, end, end, YA));
                }
            }
            index = end;
            continue;
        }
        if is_vowel_sign(ch) && next_char(word, index + len) != Some(CHANDRA) {
            out.push(splice(word, index + len, index + len, CHANDRA_STR));
        }
        index += len;
    }
}

fn base_end(word: &str, index: usize) -> Option<usize> {
    let ch = next_char(word, index)?;
    let mut end = index + ch.len_utf8();
    if is_consonant(ch) {
        if next_char(word, end) == Some(NUKTA) {
            end += NUKTA.len_utf8();
        }
        Some(end)
    } else if is_independent_vowel(ch) {
        Some(end)
    } else {
        None
    }
}

fn consonant_before(word: &str, index: usize) -> bool {
    let Some(head) = word.get(..index) else {
        return false;
    };
    let mut chars = head.chars().rev();
    match chars.next() {
        Some(NUKTA) => chars.next().is_some_and(is_consonant),
        Some(ch) => is_consonant(ch),
        None => false,
    }
}

fn preceded_by_hasant(word: &str, index: usize) -> bool {
    word.get(..index).and_then(|head| head.chars().next_back()) == Some(HASANT)
}

fn is_consonant(ch: char) -> bool {
    ('\u{0995}'..='\u{09B9}').contains(&ch)
}

fn is_independent_vowel(ch: char) -> bool {
    ('\u{0985}'..='\u{0994}').contains(&ch)
        || matches!(ch, '\u{098B}' | '\u{098C}' | '\u{09E0}' | '\u{09E1}')
}

fn is_vowel_sign(ch: char) -> bool {
    matches!(
        ch,
        '\u{09BE}'
            | '\u{09BF}'
            | '\u{09C0}'
            | '\u{09C1}'
            | '\u{09C2}'
            | '\u{09C3}'
            | '\u{09C4}'
            | '\u{09C7}'
            | '\u{09C8}'
            | '\u{09CB}'
            | '\u{09CC}'
            | '\u{09D7}'
            | '\u{09E2}'
            | '\u{09E3}'
    )
}

fn splice(word: &str, start: usize, end: usize, rep: &str) -> String {
    let mut out = String::with_capacity(word.len() - (end - start) + rep.len());
    out.push_str(&word[..start]);
    out.push_str(rep);
    out.push_str(&word[end..]);
    out
}

fn next_char(word: &str, index: usize) -> Option<char> {
    word.get(index..)?.chars().next()
}

fn next_len(word: &str, index: usize) -> usize {
    next_char(word, index).map(char::len_utf8).unwrap_or(1)
}

#[cfg(test)]
mod tests {
    use super::{CANDIDATE_CAP, confuse};
    use std::collections::HashMap;

    #[test]
    fn two_edit_generation_stops_at_the_cap() {
        let word = "ক".repeat(48);
        assert!(confuse(&word, &HashMap::new()).len() <= CANDIDATE_CAP);
    }
}
