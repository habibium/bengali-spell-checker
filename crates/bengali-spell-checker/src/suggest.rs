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
/// Added when a hasant, ফলা, or keyboard repair is not already a one-edit confusion.
/// Spellbook's first five score 8, so 4 puts the repair ahead of them. Frequency cannot cross 4.
const REPAIR_BUMP: f64 = 4.0;
/// A word that only sounds right with aspirated letters folded together or ো left out.
const LOOSE_SOUND_BUMP: f64 = 0.0;
/// One point past the gap from one edit (16) to spellbook's top five (8).
/// Eight still left a name ahead of the worse ordinary fix; frequency cannot close 9.
const NAME_PENALTY: f64 = 9.0;

/// Frequency differences between two one-edit fixes stay under about 3.
const LOST_REPH_PENALTY: f64 = 3.0;

const HASANT: char = '\u{09CD}';
const NUKTA: char = '\u{09BC}';
const CHANDRA: char = '\u{0981}';
const VISARGA: char = '\u{0983}';
const YA: &str = "\u{09CD}\u{09AF}";
const YA_AA: &str = "\u{09CD}\u{09AF}\u{09BE}";
const RA_PHOLA: &str = "\u{09CD}\u{09B0}";
const BA_PHOLA: &str = "\u{09CD}\u{09AC}";
const REPH: &str = "\u{09B0}\u{09CD}";
const CHANDRA_STR: &str = "\u{0981}";
const HASANT_STR: &str = "\u{09CD}";
const E_LETTER: char = '\u{098F}';
const TRA: &str = "\u{09A4}\u{09CD}\u{09B0}";

const CLASSES: [&str; 7] = ["িী", "ুূ", "নণ", "শষস", "জয", "ংঙ", "তৎ"];
const GROUPS: [&[&str]; 9] = [
    &["\u{0999}\u{09CD}\u{0997}", "\u{0982}"],
    &["\u{09A1}\u{09BC}", "\u{09A2}\u{09BC}"],
    &["\u{09B0}", "\u{09A1}\u{09BC}"],
    &["\u{09AF}\u{09BC}", "\u{09AF}"],
    &["\u{099E}\u{09CD}\u{099A}", "\u{09A8}\u{09CD}\u{099A}"],
    &["\u{0995}\u{09CD}\u{09B7}", "\u{0996}"],
    // ্রি and ৃ are the same vowel, written as a conjunct or as ঋ-কার.
    &["\u{09CD}\u{09B0}\u{09BF}", "\u{09C3}"],
    // Both nasals of ন্ন/ণ্ণ change together; a one-letter swap leaves ণ্ন.
    &["\u{09A8}\u{09CD}\u{09A8}", "\u{09A3}\u{09CD}\u{09A3}"],
    &["\u{09CD}\u{09B9}", "\u{09CD}\u{09A5}"],
];

/// How a candidate is accepted. A compound split has no frequency of its own, so it ranks like a name.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Accepted {
    Word,
    Compound,
}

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
    adjust: f64,
    name: bool,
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

/// `word<TAB>word` lines: standard words that begin with a variant, such as দেয়াল after দেয়া.
pub(crate) fn parse_standard_lines(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((left, right)) = line.split_once('\t') else {
            continue;
        };
        let word = normalize(left.split('/').next().unwrap_or("").trim());
        if !word.is_empty() && word == normalize(right.trim()) {
            out.push(word);
        }
    }
    out.sort();
    out.dedup();
    out
}

// Case endings the dictionary build attaches to name stems; বিপনে is the name বিপন inflected.
const NAME_ENDINGS: [&str; 16] = [
    "ে",
    "ের",
    "কে",
    "রা",
    "দের",
    "র",
    "তে",
    "য়ে",
    "য়ের",
    "য়",
    "ই",
    "ও",
    "েই",
    "েও",
    "েরই",
    "েরও",
];

pub(crate) fn is_name(names: &HashSet<String>, word: &str) -> bool {
    names.contains(word)
        || NAME_ENDINGS.iter().any(|ending| {
            word.strip_suffix(ending)
                .is_some_and(|stem| names.contains(stem))
        })
}

pub(crate) fn parse_names(text: &str) -> HashSet<String> {
    let mut set = HashSet::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let token = line.split(['/', '\t']).next().unwrap_or("");
        let word = normalize(token.trim());
        if word.is_empty() {
            continue;
        }
        set.insert(word);
    }
    set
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
    names: &HashSet<String>,
    accepted: impl FnMut(&str) -> Option<Accepted>,
    limit: usize,
) -> Vec<String> {
    order(
        candidates(query, spellbook, freq, variants, names, accepted),
        Weights::defaults(),
        limit,
    )
}

fn candidates(
    query: &str,
    spellbook: Vec<String>,
    freq: &HashMap<String, u64>,
    variants: &HashMap<String, String>,
    names: &HashSet<String>,
    mut accepted: impl FnMut(&str) -> Option<Accepted>,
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

    let sound = Sound::new(query);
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
    if let Some(fixed) = with_tra(query) {
        let mut fixes = Vec::new();
        apply_classes(&fixed, &mut fixes);
        fixes.push(fixed);
        distance.extend(fixes.into_iter().map(|word| (word, 1)));
    }

    let mut ranked = Vec::new();
    let mut seen = HashSet::new();
    for (word, pos) in &spell_pos {
        let Some(how) = accepted(word) else {
            continue;
        };
        seen.insert(word.clone());
        ranked.push(features(
            query,
            word.clone(),
            distance.get(word).copied(),
            Some(*pos),
            freq.get(word).copied().unwrap_or(0),
            how == Accepted::Compound || is_name(names, word),
            sound.bump(word),
        ));
    }
    for (word, dist) in &distance {
        if seen.contains(word) {
            continue;
        }
        let Some(how) = accepted(word) else {
            continue;
        };
        seen.insert(word.clone());
        ranked.push(features(
            query,
            word.clone(),
            Some(*dist),
            None,
            freq.get(word).copied().unwrap_or(0),
            how == Accepted::Compound || is_name(names, word),
            sound.bump(word),
        ));
    }
    // Not a confusion edit, so this does not enter tier 0. Position 0 lets the repair bump
    // clear spellbook's first hit; frequency still cannot cross that gap of 4.
    let mut repairs = Vec::new();
    push_keyboard_vowel(query, &mut repairs);
    push_hasant(query, &mut repairs);
    push_phola(query, &mut repairs);
    repairs.extend(
        freq.keys()
            .filter(|word| sound.bump(word).is_some())
            .cloned(),
    );
    for word in repairs {
        if word == query || seen.contains(&word) {
            continue;
        }
        let Some(how) = accepted(&word) else {
            continue;
        };
        let count = freq.get(&word).copied().unwrap_or(0);
        let name = how == Accepted::Compound || is_name(names, &word);
        seen.insert(word.clone());
        let alike = sound.bump(&word);
        ranked.push(features(query, word, None, Some(0), count, name, alike));
    }
    ranked
}

/// The query as someone who spells by ear hears it, to find words that sound the same.
struct Sound {
    initial: char,
    close: Vec<String>,
    loose: Vec<String>,
}

impl Sound {
    fn new(query: &str) -> Self {
        let keys = |loose| {
            let mut keys = Vec::new();
            for silent in [false, true] {
                let key = sound_key(query, true, silent, loose);
                // A final ো is often the vowel nobody writes: গুরুততো → গুরুত্ব.
                keys.extend(key.strip_suffix('ো').map(str::to_string));
                keys.push(key);
            }
            keys
        };
        Self {
            initial: query.chars().next().map_or(' ', initial_sound),
            close: keys(false),
            loose: keys(true),
        }
    }

    /// The bump for a word that sounds like the query.
    fn bump(&self, word: &str) -> Option<f64> {
        if word.chars().next().map(initial_sound) != Some(self.initial) {
            return None;
        }
        let heard = |keys: &[String], loose| {
            [false, true]
                .into_iter()
                .any(|silent| keys.contains(&sound_key(word, false, silent, loose)))
        };
        if heard(&self.close, false) {
            Some(REPAIR_BUMP)
        } else if heard(&self.loose, true) {
            Some(LOOSE_SOUND_BUMP)
        } else {
            None
        }
    }
}

/// Folds letters that sound alike and drops হসন্ত and doubled consonants. `silent` also drops
/// ব, ম and য ফলা; `loose` also folds aspirated letters and drops ো. In a query, letters side by side count
/// as doubled even without a হসন্ত, because that is the mistake.
fn sound_key(word: &str, query: bool, silent: bool, loose: bool) -> String {
    let mut out = String::with_capacity(word.len());
    let mut chars = word.chars().peekable();
    let mut joined = false;
    while let Some(mut ch) = chars.next() {
        if ch == HASANT {
            joined = true;
            if silent
                && chars
                    .next_if(|next| matches!(next, 'ব' | 'ম' | 'য'))
                    .is_some()
            {
                joined = false;
            }
            continue;
        }
        if chars.next_if_eq(&NUKTA).is_some() {
            ch = if ch == 'য' { 'এ' } else { 'র' };
        }
        let last = out.chars().next_back();
        let folded = match ch {
            CHANDRA | VISARGA => continue,
            // The same vowel is often left unwritten: বিশশোবাসি → বিশ্ববাসী.
            'ো' if loose => continue,
            'ৃ' => {
                out.push_str("রি");
                joined = false;
                continue;
            }
            'ঞ' if joined && last == Some('জ') => {
                out.pop();
                'গ'
            }
            'শ' | 'ষ' | 'স' | 'খ' if (joined || query) && last == Some('ক') => {
                out.pop();
                'খ'
            }
            'শ' | 'ষ' => 'স',
            'ণ' | 'ঞ' => 'ন',
            'য' => 'জ',
            'ঙ' => 'ং',
            'ৎ' => 'ত',
            'ী' => 'ি',
            'ূ' => 'ু',
            'ঈ' => 'ই',
            'ঊ' => 'উ',
            _ => ch,
        };
        let folded = if loose { unaspirated(folded) } else { folded };
        let doubled = out.ends_with(folded)
            && is_consonant(folded)
            && (joined || (query && out.len() > folded.len_utf8()));
        if !doubled {
            out.push(folded);
        }
        joined = false;
    }
    out
}

fn unaspirated(ch: char) -> char {
    match ch {
        'খ' => 'ক',
        'ঘ' => 'গ',
        'ছ' => 'চ',
        'ঝ' => 'জ',
        'ঠ' => 'ট',
        'ঢ' => 'ড',
        'থ' => 'ত',
        'ধ' => 'দ',
        'ফ' => 'প',
        'ভ' => 'ব',
        _ => ch,
    }
}

/// A coarse first-letter class, so most of the word list is skipped without building a key.
fn initial_sound(ch: char) -> char {
    match unaspirated(ch) {
        'য' | 'গ' => 'জ',
        'শ' | 'ষ' => 'স',
        'ণ' => 'ন',
        'ঈ' => 'ই',
        'ঊ' => 'উ',
        other => other,
    }
}

/// এ typed for the look-alike ত্র: পাএ → পাত্র. এ stays at the start of a word, where it belongs.
fn with_tra(word: &str) -> Option<String> {
    let first = next_len(word, 0);
    let (head, tail) = word.split_at_checked(first)?;
    tail.contains(E_LETTER)
        .then(|| format!("{head}{}", tail.replace(E_LETTER, TRA)))
}

fn push_phola(word: &str, out: &mut Vec<String>) {
    let mut index = 0;
    while index < word.len() {
        let ch = next_char(word, index).expect("index on a char boundary");
        let len = ch.len_utf8();
        if preceded_by_hasant(word, index) {
            index += len;
            continue;
        }
        if let Some(end) = base_end(word, index) {
            if next_char(word, end) != Some(HASANT) && is_consonant(ch) {
                for phola in [RA_PHOLA, BA_PHOLA] {
                    if !word[end..].starts_with(phola) {
                        out.push(splice(word, end, end, phola));
                    }
                }
            }
            index = end;
            continue;
        }
        index += len;
    }
}

fn order(mut ranked: Vec<Ranked>, weights: Weights, limit: usize) -> Vec<String> {
    ranked.sort_by(|a, b| cmp_ranked(a, b, weights));
    ranked.truncate(limit);
    ranked.into_iter().map(|item| item.word).collect()
}

fn features(
    query: &str,
    word: String,
    distance: Option<u8>,
    pos: Option<u32>,
    count: u64,
    name: bool,
    alike: Option<f64>,
) -> Ranked {
    let mut tier = 4u8;
    if let Some(pos) = pos {
        tier = if pos < SPELLBOOK_TOP { 1 } else { 3 };
    }
    if let Some(distance) = distance {
        let edit_tier = if distance <= 1 { 0 } else { 2 };
        tier = tier.min(edit_tier);
    }
    let mut pos = pos.unwrap_or(u32::MAX);
    let mut adjust = 0.0;
    // মুর্খ is মূর্খ, not the far more common মুখ: people rarely type a রেফ by accident.
    if tier == 0 && query.matches(REPH).count() > word.matches(REPH).count() {
        adjust = -LOST_REPH_PENALTY;
    }
    // A late spellbook slot would bury the repair under its position penalty.
    let repair = is_repair(query, &word).then_some(REPAIR_BUMP).or(alike);
    if tier > 0
        && let Some(bump) = repair
    {
        tier = 1;
        pos = 0;
        adjust = bump;
    }
    Ranked {
        word,
        tier,
        count,
        pos,
        adjust,
        name,
    }
}

fn cmp_ranked(a: &Ranked, b: &Ranked, weights: Weights) -> Ordering {
    preference(b, weights)
        .total_cmp(&preference(a, weights))
        .then(a.pos.cmp(&b.pos))
        .then(a.word.cmp(&b.word))
}

fn preference(item: &Ranked, weights: Weights) -> f64 {
    // A confusion edit stays above a keyboard or hasant repair even when spellbook
    // did not list it. Position still breaks ties inside that tier.
    let pos = if item.tier == 0 {
        0.0
    } else if item.pos == u32::MAX {
        MISSING_POSITION
    } else {
        f64::from(item.pos)
    };
    let bonus = TIER_BONUS
        .get(usize::from(item.tier))
        .copied()
        .unwrap_or(0.0);
    let name_penalty = if item.name { NAME_PENALTY } else { 0.0 };
    bonus + item.adjust + (1.0 + item.count as f64).ln() * weights.freq
        - pos * weights.pos
        - name_penalty
}

fn is_repair(query: &str, candidate: &str) -> bool {
    if is_keyboard_sub(query, candidate) {
        return true;
    }
    if single_insertion(query, candidate).is_some_and(is_restore_insert) {
        return true;
    }
    // ট→ঠ plus the vowel sign the query already had: সুষ্ট → সুষ্ঠু.
    let mut chars = candidate.chars();
    let Some(last) = chars.next_back() else {
        return false;
    };
    if !is_vowel_sign(last) || !query.chars().any(|ch| ch == last) {
        return false;
    }
    let stem: String = chars.collect();
    is_keyboard_sub(query, &stem)
}

fn is_keyboard_sub(query: &str, candidate: &str) -> bool {
    let query: Vec<char> = query.chars().collect();
    let cand: Vec<char> = candidate.chars().collect();
    if query.len() != cand.len() {
        return false;
    }
    let mut diff = None;
    for (left, right) in query.into_iter().zip(cand) {
        if left == right {
            continue;
        }
        if diff.is_some() {
            return false;
        }
        diff = Some((left, right));
    }
    match diff {
        Some((left, right)) => keyboard_alts(left).contains(&right),
        None => false,
    }
}

fn is_restore_insert(inserted: &str) -> bool {
    inserted == HASANT_STR
        || inserted == CHANDRA_STR
        || inserted == YA
        || inserted == RA_PHOLA
        || inserted == BA_PHOLA
}

/// The candidate is the query with one non-empty span inserted.
fn single_insertion<'a>(query: &str, candidate: &'a str) -> Option<&'a str> {
    let query: Vec<char> = query.chars().collect();
    let cand: Vec<char> = candidate.chars().collect();
    if cand.len() <= query.len() {
        return None;
    }
    let mut prefix = 0;
    while prefix < query.len() && query[prefix] == cand[prefix] {
        prefix += 1;
    }
    let mut query_end = query.len();
    let mut cand_end = cand.len();
    while query_end > prefix && cand_end > prefix && query[query_end - 1] == cand[cand_end - 1] {
        query_end -= 1;
        cand_end -= 1;
    }
    if query_end != prefix || cand_end <= prefix {
        return None;
    }
    let mut byte = 0;
    let mut start = None;
    let mut end = None;
    for (index, ch) in candidate.chars().enumerate() {
        if index == prefix {
            start = Some(byte);
        }
        if index == cand_end {
            end = Some(byte);
            break;
        }
        byte += ch.len_utf8();
    }
    let start = start?;
    let end = end.unwrap_or(candidate.len());
    let inserted = candidate.get(start..end)?;
    if inserted.is_empty() {
        None
    } else {
        Some(inserted)
    }
}

#[cfg(test)]
fn hamming1(left: &str, right: &str) -> bool {
    let left: Vec<char> = left.chars().collect();
    let right: Vec<char> = right.chars().collect();
    left.len() == right.len() && left.iter().zip(right).filter(|(a, b)| *a != b).count() == 1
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
    for item in &first {
        out.push(Edit {
            word: item.clone(),
            distance: 1,
        });
    }
    // Reph, gemination, and an extra ু plus one other vowel sign are one edit.
    // They stay out of the second pass so the candidate cap still bounds suggest.
    for cand in orthographic(word) {
        if seen.insert(cand.clone()) {
            out.push(Edit {
                word: cand,
                distance: 1,
            });
            if out.len() >= CANDIDATE_CAP {
                return out;
            }
        }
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
    start = 0;
    while let Some(rel) = word[start..].find(BA_PHOLA) {
        let index = start + rel;
        if consonant_before(word, index) {
            out.push(splice(word, index, index + BA_PHOLA.len(), ""));
        }
        start = index + BA_PHOLA.len();
    }
    if let Some(stem) = word.strip_suffix(VISARGA) {
        out.push(stem.to_string());
    }
}

fn push_hasant(word: &str, out: &mut Vec<String>) {
    let chars: Vec<(usize, char)> = word.char_indices().collect();
    for index in 1..chars.len() {
        let (pos, ch) = chars[index];
        let prev = chars[index - 1].1;
        if is_consonant(ch) && is_consonant(prev) {
            out.push(splice(word, pos, pos, HASANT_STR));
        }
    }
}

fn push_keyboard_vowel(word: &str, out: &mut Vec<String>) {
    let mut bases = Vec::new();
    push_keyboard(word, &mut bases);
    let mut signs = Vec::new();
    for ch in word.chars().filter(|ch| is_vowel_sign(*ch)) {
        if !signs.contains(&ch) {
            signs.push(ch);
        }
    }
    for sign in signs {
        for base in &bases {
            if base.ends_with(sign) {
                continue;
            }
            let mut next = base.clone();
            next.push(sign);
            out.push(next);
        }
    }
    out.extend(bases);
}

fn push_keyboard(word: &str, out: &mut Vec<String>) {
    let chars: Vec<char> = word.chars().collect();
    let mut byte = 0;
    for (index, ch) in chars.iter().copied().enumerate() {
        let len = ch.len_utf8();
        let prev = index.checked_sub(1).map(|slot| chars[slot]);
        let next = chars.get(index + 1).copied();
        let ya_phola = ch == 'য' && prev == Some(HASANT);
        if !ya_phola && next != Some(NUKTA) {
            let mut buf = [0u8; 4];
            for alt in keyboard_alts(ch) {
                out.push(splice(word, byte, byte + len, alt.encode_utf8(&mut buf)));
            }
        }
        byte += len;
    }
}

/// Avro QWERTY neighbors, made symmetric, plus Bijoy shift pairs (ক/খ, ট/ঠ, …).
fn keyboard_alts(ch: char) -> &'static [char] {
    match ch {
        'ক' => &['জ', 'ল', 'খ'],
        'খ' => &['ক'],
        'গ' => &['ফ', 'হ', 'ঘ'],
        'ঘ' => &['গ'],
        'চ' => &['ভ', 'ছ'],
        'ছ' => &['চ'],
        'জ' => &['ক', 'হ', 'ঝ'],
        'ঝ' => &['জ'],
        'ট' => &['ঠ'],
        'ঠ' => &['ট'],
        'ড' => &['ঢ'],
        'ঢ' => &['ড'],
        'ত' => &['র', 'য', 'থ'],
        'থ' => &['ত'],
        'দ' => &['স', 'ফ', 'ধ'],
        'ধ' => &['দ'],
        'ন' => &['ব', 'ম', 'ণ'],
        'ণ' => &['ন'],
        'প' => &['ফ'],
        'ফ' => &['গ', 'দ', 'র', 'প'],
        'ব' => &['ন', 'ভ'],
        'ভ' => &['চ', 'ব'],
        'ম' => &['ন', 'শ'],
        'শ' => &['ম'],
        'য' => &['ত'],
        'র' => &['ত', 'ফ', 'ল'],
        'ল' => &['ক', 'র'],
        'স' => &['দ', 'ষ'],
        'ষ' => &['স'],
        'হ' => &['গ', 'জ', 'ঞ'],
        'ঞ' => &['হ'],
        _ => &[],
    }
}

fn orthographic(word: &str) -> Vec<String> {
    let mut out = Vec::new();
    push_reph(word, &mut out);
    push_geminate(word, &mut out);
    push_ya_aa(word, &mut out);
    push_extra_u(word, &mut out);
    out
}

fn push_reph(word: &str, out: &mut Vec<String>) {
    let chars: Vec<(usize, char)> = word.char_indices().collect();
    let mut index = 0;
    while index < chars.len() {
        let followed = chars.get(index + 1).is_some_and(|pair| pair.1 == HASANT)
            && chars
                .get(index + 2)
                .is_some_and(|pair| is_consonant(pair.1));
        if chars[index].1 == 'র' && followed {
            out.push(splice(word, chars[index].0, chars[index + 2].0, ""));
            index += 2;
            continue;
        }
        index += 1;
    }
    for (pos, ch) in chars {
        if is_consonant(ch) && !preceded_by_hasant(word, pos) {
            out.push(splice(word, pos, pos, REPH));
        }
    }
}

fn push_geminate(word: &str, out: &mut Vec<String>) {
    let chars: Vec<(usize, char)> = word.char_indices().collect();
    let mut index = 0;
    while index + 2 < chars.len() {
        let (pos, ch) = chars[index];
        let doubled = is_consonant(ch)
            && chars[index + 1].1 == HASANT
            && chars[index + 2].1 == ch
            && next_char(word, chars[index + 2].0 + ch.len_utf8()) != Some(NUKTA);
        if doubled {
            out.push(splice(word, pos, chars[index + 2].0, ""));
            index += 3;
            continue;
        }
        index += 1;
    }
    for (index, (pos, ch)) in chars.iter().copied().enumerate() {
        if !is_consonant(ch) || preceded_by_hasant(word, pos) {
            continue;
        }
        if chars.get(index + 1).is_some_and(|pair| pair.1 == NUKTA) {
            continue;
        }
        let already = chars.get(index + 1).is_some_and(|pair| pair.1 == HASANT)
            && chars.get(index + 2).is_some_and(|pair| pair.1 == ch);
        if already {
            continue;
        }
        let mut rep = String::with_capacity(ch.len_utf8() + HASANT.len_utf8());
        rep.push(ch);
        rep.push(HASANT);
        out.push(splice(word, pos, pos, &rep));
    }
}

fn push_ya_aa(word: &str, out: &mut Vec<String>) {
    let mut start = 0;
    while let Some(rel) = word[start..].find(YA_AA) {
        let index = start + rel;
        let aa = index + YA_AA.len() - 'া'.len_utf8();
        out.push(splice(word, aa, index + YA_AA.len(), ""));
        start = index + YA_AA.len();
    }
}

/// চাকুরী → চাকরি, দুরুত্ব → দূরত্ব: the spare ু and the other sign travel together.
fn push_extra_u(word: &str, out: &mut Vec<String>) {
    let chars: Vec<char> = word.chars().collect();
    let shorts: Vec<usize> = chars
        .iter()
        .enumerate()
        .filter_map(|(index, ch)| (*ch == '\u{09C1}').then_some(index))
        .collect();
    if shorts.is_empty() {
        return;
    }
    for drop_at in shorts {
        for (index, ch) in chars.iter().copied().enumerate() {
            if index == drop_at {
                continue;
            }
            let Some(flipped) = flip_vowel_sign(ch) else {
                continue;
            };
            let mut next = String::with_capacity(word.len());
            for (slot, current) in chars.iter().copied().enumerate() {
                if slot == drop_at {
                    continue;
                }
                next.push(if slot == index { flipped } else { current });
            }
            out.push(next);
        }
    }
}

fn flip_vowel_sign(ch: char) -> Option<char> {
    match ch {
        'ি' => Some('ী'),
        'ী' => Some('ি'),
        'ু' => Some('ূ'),
        'ূ' => Some('ু'),
        _ => None,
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

/// Two vowel signs on one letter, which no Bengali syllable has. Expects normalized text.
pub(crate) fn has_stacked_vowel_signs(word: &str) -> bool {
    word.chars()
        .zip(word.chars().skip(1))
        .any(|(first, second)| is_vowel_sign(first) && is_vowel_sign(second))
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
    use super::{
        CANDIDATE_CAP, confuse, hamming1, is_name, keyboard_alts, single_insertion, with_tra,
    };
    use std::collections::{HashMap, HashSet};

    #[test]
    fn two_edit_generation_stops_at_the_cap() {
        let word = "ক".repeat(48);
        assert!(confuse(&word, &HashMap::new()).len() <= CANDIDATE_CAP);
    }

    #[test]
    fn keyboard_adjacency_is_symmetric() {
        let letters = "কখগঘচছজঝটঠডঢতথদধনণপফবভমশযরলসষহঞ";
        for ch in letters.chars() {
            for alt in keyboard_alts(ch) {
                assert!(
                    keyboard_alts(*alt).contains(&ch),
                    "{ch} lists {alt}, which does not list {ch}"
                );
            }
        }
    }

    #[test]
    fn a_single_insertion_is_the_middle_span() {
        assert_eq!(single_insertion("স্বাধ", "স্বাধীন"), Some("ীন"));
        assert_eq!(single_insertion("শশুর", "শ্বশুর"), Some("্ব"));
        assert_eq!(single_insertion("জানতার", "জান্তার"), Some("্"));
        assert_eq!(single_insertion("জানতার", "জোনতার"), None);
        assert!(hamming1("জানতার", "জোনতার"));
    }

    #[test]
    fn e_typed_for_tra_is_fixed_inside_a_word_only() {
        assert_eq!(with_tra("ছাএী").as_deref(), Some("ছাত্রী"));
        assert_eq!(with_tra("একএ").as_deref(), Some("একত্র"));
        assert_eq!(with_tra("এক"), None);
        assert_eq!(with_tra(""), None);
    }

    #[test]
    fn orthographic_repairs_are_one_confusion_edit() {
        let map = HashMap::new();
        let distance = |word: &str, target: &str| {
            confuse(word, &map)
                .into_iter()
                .find(|edit| edit.word == target)
                .map(|edit| edit.distance)
        };
        assert_eq!(distance("কতৃক", "কর্তৃক"), Some(1));
        assert_eq!(distance("চলচিত্র", "চলচ্চিত্র"), Some(1));
        assert_eq!(distance("পৈত্রিক", "পৈতৃক"), Some(1));
        assert_eq!(distance("খৃস্টান", "খ্রিস্টান"), Some(1));
        assert_eq!(distance("অক্ষুন্ন", "অক্ষুণ্ণ"), Some(1));
        assert_eq!(distance("স্বাক্ষর", "সাক্ষর"), Some(1));
        assert_eq!(distance("চাকুরী", "চাকরি"), Some(1));
        assert_eq!(distance("দুরুত্ব", "দূরত্ব"), Some(1));
        assert_eq!(distance("ব্যার্থ", "ব্যর্থ"), Some(1));
        assert_eq!(distance("স্হান", "স্থান"), Some(1));
    }

    #[test]
    fn a_name_with_a_case_ending_counts_as_a_name() {
        let names: HashSet<String> = ["বিপন".to_string()].into();
        assert!(is_name(&names, "বিপন"));
        assert!(is_name(&names, "বিপনের"));
        assert!(!is_name(&names, "বিপণি"));
    }
}
