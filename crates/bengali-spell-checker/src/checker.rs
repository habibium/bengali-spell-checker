use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use foldhash::fast::FixedState;
use spellbook::Dictionary;
use thiserror::Error;

use crate::normalize::normalize;
use crate::suggest::{
    Accepted, has_stacked_vowel_signs, is_name, parse_frequencies, parse_names,
    parse_standard_lines, parse_variants, rank,
};
use crate::tokenize::{Token, tokenize};

#[derive(Debug, Error)]
#[error("{0}")]
pub struct Error(String);

/// Hunspell checker over a built aff/dic pair.
///
/// Public values are owned so a later WASM or HTTP wrapper can hand them off.
pub struct SpellChecker {
    // n-gram walks hash order. Fixed seed; foldhash may change hashes across versions.
    dict: Dictionary<FixedState>,
    ignored: HashSet<String>,
    /// Accepted when `Dictionary::add` rejects the `.dic` line.
    extra: HashSet<String>,
    /// Surfaces passed to `add`. Accepted even when strict mode would flag them.
    added: HashSet<String>,
    freq: HashMap<String, u64>,
    variants: HashMap<String, String>,
    /// Standard words that begin with a variant. Strict mode does not split them.
    standards: Vec<String>,
    names: HashSet<String>,
    compounds: HashSet<String>,
    strict: bool,
}

impl SpellChecker {
    pub fn new(aff: &str, dic: &str) -> Result<Self, Error> {
        let dict = Dictionary::new_with_hasher(aff, dic, FixedState::with_seed(0x2026_1201))
            .map_err(|err| Error(err.to_string()))?;
        Ok(Self {
            dict,
            ignored: HashSet::new(),
            extra: HashSet::new(),
            added: HashSet::new(),
            freq: HashMap::new(),
            variants: HashMap::new(),
            standards: Vec::new(),
            names: HashSet::new(),
            compounds: HashSet::new(),
            strict: true,
        })
    }

    /// Reranks suggestions using `word<TAB>count` lines. Unknown words count as zero.
    pub fn with_frequencies(mut self, freq_tsv: &str) -> Self {
        self.freq = parse_frequencies(freq_tsv);
        self
    }

    /// Suggests the standard spelling for `variant<TAB>standard` lines.
    ///
    /// A `/flag` on the variant is ignored. `#` lines are comments. A line whose two
    /// sides are the same word marks a standard word that begins with a variant.
    pub fn with_variants(mut self, variants_tsv: &str) -> Self {
        self.variants = parse_variants(variants_tsv);
        self.standards = parse_standard_lines(variants_tsv);
        self
    }

    /// Ranks these tokens behind an ordinary word of the same tier.
    ///
    /// One token per line. `#` starts a comment. A `/flag` suffix is ignored.
    pub fn with_names(mut self, text: &str) -> Self {
        self.names = parse_names(text);
        self
    }

    /// Productive compound heads, one per line. `#` starts a comment. A `/flag` suffix is ignored.
    pub fn with_compounds(mut self, text: &str) -> Self {
        self.compounds = parse_compounds(text);
        self
    }

    /// Forbids the exact surface forms in `text`.
    ///
    /// `word/stem` lines are applied by the dictionary build, which drops the stem.
    pub fn with_removals(mut self, text: &str) -> Self {
        for line in text.lines() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') || line.contains('/') {
                continue;
            }
            self.remove(line);
        }
        self
    }

    /// When set, a variant is incorrect and its Academy form is the first suggestion.
    ///
    /// On by default. `set_strict(false)` accepts widely used variants.
    pub fn set_strict(&mut self, strict: bool) {
        self.strict = strict;
    }

    pub fn correct(&self, word: &str) -> bool {
        self.correct_with(word, self.strict)
    }

    /// [`Self::correct`] using `strict` for this call.
    ///
    /// One shared checker can serve both modes. A request must not call [`Self::set_strict`].
    pub fn correct_with(&self, word: &str, strict: bool) -> bool {
        self.is_correct_mode(&normalize(word), strict)
    }

    /// Normalized suggestions, best first.
    ///
    /// Empty when `word` is correct or `limit` is zero. The query itself is omitted.
    pub fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        self.suggest_with(word, limit, self.strict)
    }

    /// [`Self::suggest`] using `strict` for this call.
    pub fn suggest_with(&self, word: &str, limit: usize, strict: bool) -> Vec<String> {
        if limit == 0 {
            return Vec::new();
        }
        let word = normalize(word);
        if word.is_empty() || self.is_correct_mode(&word, strict) {
            return Vec::new();
        }
        let mut raw = Vec::new();
        self.dict.suggest(&word, &mut raw);
        let freq = &self.freq;
        let variants = &self.variants;
        let names = &self.names;
        let mut ranked = rank(
            word.as_str(),
            raw,
            freq,
            variants,
            names,
            |cand| {
                if self.word_accepts(cand, strict) {
                    Some(Accepted::Word)
                } else if self.compound_accepts(cand, strict) {
                    Some(Accepted::Compound)
                } else {
                    None
                }
            },
            limit,
        );
        // A suggestion is what the user will type, so offer the Academy form of a variant.
        let mut seen = HashSet::new();
        ranked = ranked
            .into_iter()
            .map(|cand| {
                if self.added.contains(&cand) {
                    return cand;
                }
                self.strict_standard(&cand).unwrap_or(cand)
            })
            .filter(|cand| cand != &word && seen.insert(cand.clone()))
            .collect();
        if strict && let Some(standard) = self.strict_standard(&word) {
            ranked.retain(|item| item != &standard);
            ranked.insert(0, standard);
            ranked.truncate(limit);
        }
        ranked
    }

    /// Misspellings in `text`.
    ///
    /// A token directly before an ASCII `.` is accepted when that abbreviation is correct.
    pub fn check(&self, text: &str) -> Vec<Token> {
        self.check_with(text, self.strict)
    }

    /// [`Self::check`] using `strict` for this call.
    pub fn check_with(&self, text: &str, strict: bool) -> Vec<Token> {
        tokenize(text)
            .into_iter()
            .filter(|token| !self.accepts(text, token, strict))
            .collect()
    }

    pub fn add(&mut self, word: &str) {
        let word = normalize(word);
        self.ignored.remove(&word);
        self.added.insert(word.clone());
        if self.dict.add(&word).is_err() {
            self.extra.insert(word);
        } else {
            self.extra.remove(&word);
        }
    }

    /// Ignores the normalized surface form in `correct` and `suggest`.
    ///
    /// spellbook's `remove_stem` only forbids a whole stem, so a non-stem would survive it.
    pub fn remove(&mut self, word: &str) {
        let word = normalize(word);
        self.added.remove(&word);
        self.extra.remove(&word);
        self.ignored.insert(word);
    }

    fn dictionary_accepts(&self, word: &str) -> bool {
        if self.ignored.contains(word) {
            return false;
        }
        if self.added.contains(word) {
            return true;
        }
        if khanda_ta_takes_vowel_sign(word) {
            return false;
        }
        self.extra.contains(word) || self.dict.check(word)
    }

    fn word_accepts(&self, word: &str, strict: bool) -> bool {
        if !self.dictionary_accepts(word) {
            return false;
        }
        if self.added.contains(word) {
            return true;
        }
        // Typos in the source dictionary (গোা) and suffixes on foreign stems (ভিেস) build these.
        if has_stacked_vowel_signs(word) {
            return false;
        }
        if strict && self.strict_standard(word).is_some() {
            return false;
        }
        true
    }

    fn is_correct_mode(&self, word: &str, strict: bool) -> bool {
        self.word_accepts(word, strict) || self.compound_accepts(word, strict)
    }

    /// One split. The right side is a head plus a case ending, not a longer word that merely begins with the head.
    fn compound_accepts(&self, word: &str, strict: bool) -> bool {
        if self.compounds.is_empty() {
            return false;
        }
        for head in &self.compounds {
            if head.is_empty() || head.len() >= word.len() {
                continue;
            }
            let mut offset = 0;
            while let Some(rel) = word[offset..].find(head.as_str()) {
                let start = offset + rel;
                if start > 0 && !word[..start].ends_with('\u{09CD}') {
                    let left = &word[..start];
                    let right = &word[start..];
                    let suffix = right.strip_prefix(head.as_str()).unwrap_or(right);
                    if base_letters(left) >= 2
                        && is_compound_suffix(suffix)
                        && self.word_accepts(left, strict)
                        && self.word_accepts(right, strict)
                    {
                        return true;
                    }
                }
                let Some(next_char) = word[start..].chars().next() else {
                    break;
                };
                let next = start + next_char.len_utf8();
                if next <= offset {
                    break;
                }
                offset = next;
            }
        }
        false
    }

    /// Longest variant prefix wins. A non-empty suffix counts only when the Academy
    /// form plus that suffix is itself accepted.
    fn strict_standard(&self, word: &str) -> Option<String> {
        if self.variants.is_empty() {
            return None;
        }
        let mut best_len = 0usize;
        let mut best_variant = "";
        let mut best: Option<String> = None;
        for (variant, standard) in &self.variants {
            let Some(suffix) = word.strip_prefix(variant.as_str()) else {
                continue;
            };
            let replacement = if suffix.is_empty() {
                standard.clone()
            } else {
                let candidate = format!("{standard}{suffix}");
                if candidate == word || !self.dictionary_accepts(&candidate) {
                    continue;
                }
                candidate
            };
            if replacement == word || (!suffix.is_empty() && self.not_a_variant_form(word, variant))
            {
                continue;
            }
            let len = variant.len();
            if best.is_none()
                || len > best_len
                || (len == best_len && variant.as_str() < best_variant)
            {
                best_len = len;
                best_variant = variant.as_str();
                best = Some(replacement);
            }
        }
        best
    }

    /// দেয়াল is not দেয়া plus ল, and the name এলিসন is not the variant এলিস plus ন.
    fn not_a_variant_form(&self, word: &str, variant: &str) -> bool {
        is_name(&self.names, word)
            || self.standards.iter().any(|standard| {
                standard.len() > variant.len() && word.starts_with(standard.as_str())
            })
    }

    fn accepts(&self, text: &str, token: &Token, strict: bool) -> bool {
        if self.is_correct_mode(&normalize(&token.word), strict) {
            return true;
        }
        if text.as_bytes().get(token.end) != Some(&b'.') {
            return false;
        }
        self.is_correct_mode(&normalize(&format!("{}.", token.word)), strict)
    }
}

fn is_compound_suffix(suffix: &str) -> bool {
    suffix.is_empty() || compound_suffixes().contains(suffix)
}

fn compound_suffixes() -> &'static HashSet<String> {
    static SUFFIXES: OnceLock<HashSet<String>> = OnceLock::new();
    SUFFIXES.get_or_init(|| {
        [
            "েরই",
            "েরও",
            "েরাও",
            "েরাই",
            "দেরও",
            "দেরই",
            "দেরকে",
            "কেই",
            "কেও",
            "রাও",
            "রাই",
            "তেই",
            "তেও",
            "য়েরই",
            "য়েরও",
            "েরা",
            "য়ের",
            "দের",
            "েই",
            "েও",
            "রই",
            "রও",
            "য়ে",
            "তে",
            "ের",
            "কে",
            "রা",
            "য়",
            "ে",
            "র",
        ]
        .into_iter()
        .map(normalize)
        .filter(|suffix| !suffix.is_empty())
        .collect()
    })
}

fn parse_compounds(text: &str) -> HashSet<String> {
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

fn base_letters(word: &str) -> usize {
    word.chars().filter(|c| is_base_letter(*c)).count()
}

fn is_base_letter(c: char) -> bool {
    matches!(
        c,
        '\u{0985}'..='\u{098C}'
            | '\u{098F}'..='\u{0990}'
            | '\u{0993}'..='\u{0994}'
            | '\u{0995}'..='\u{09B9}'
            | '\u{09CE}'
            | '\u{09DC}'..='\u{09DF}'
            | '\u{09E0}'..='\u{09E1}'
            | '\u{09F0}'..='\u{09F1}'
    )
}

/// ৎ is a final form: an affix rule that appends a vowel sign to it makes a non-word.
fn khanda_ta_takes_vowel_sign(word: &str) -> bool {
    let mut chars = word.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\u{09CE}'
            && chars
                .peek()
                .is_some_and(|next| ('\u{09BE}'..='\u{09CC}').contains(next))
        {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::SpellChecker;
    use crate::normalize::normalize;

    fn sample() -> SpellChecker {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 \u{09AF}\u{09BC} .\nREP 1\nREP স শ\n";
        let dic = "3\nঢাকা/ক\nবাংলাদেশ\nডা.\n";
        SpellChecker::new(aff, dic).expect("sample dictionary")
    }

    #[test]
    fn accepts_both_nukta_encodings_and_affixed_forms() {
        let checker = sample();
        assert!(checker.correct("ঢাকা"));
        assert!(checker.correct("ঢাকায়"));
        assert!(checker.correct("ঢাকা\u{09DF}"));
        assert!(checker.suggest("ঢাকা", 8).is_empty());
    }

    #[test]
    fn check_reports_misspellings_with_original_offsets() {
        let checker = sample();
        let text = "ঢাকা\u{09DF} বাংলাদেস।";
        let misses = checker.check(text);
        assert_eq!(misses.len(), 1);
        let miss = &misses[0];
        assert_eq!(&text[miss.start..miss.end], "বাংলাদেস");
        let units: Vec<u16> = text.encode_utf16().collect();
        let from_utf16 =
            String::from_utf16(&units[miss.start_utf16..miss.end_utf16]).expect("utf-16");
        assert_eq!(from_utf16, "বাংলাদেস");
        let suggestions = checker.suggest(&miss.word, 8);
        assert_eq!(suggestions.first().map(String::as_str), Some("বাংলাদেশ"));
        assert!(suggestions.iter().all(|word| word != "বাংলাদেস"));
        assert_eq!(suggestions, vec!["বাংলাদেশ".to_string()]);
    }

    #[test]
    fn added_words_are_accepted_until_removed() {
        let mut checker = sample();
        assert!(!checker.correct("হাবিব"));
        checker.add("হাবিব");
        assert!(checker.correct("হাবিব"));
        checker.remove("হাবিব");
        assert!(!checker.correct("হাবিব"));
        checker.add("হাবিব");
        assert!(checker.correct("হাবিব"));
    }

    #[test]
    fn remove_hides_the_surface_form_from_suggestions() {
        let mut checker = sample();
        assert!(
            checker
                .suggest("বাংলাদেস", 8)
                .iter()
                .any(|word| word == "বাংলাদেশ")
        );
        checker.remove("বাংলাদেশ");
        assert!(!checker.correct("বাংলাদেশ"));
        assert!(checker.correct("ঢাকা"));
        assert!(
            !checker
                .suggest("বাংলাদেস", 8)
                .iter()
                .any(|word| word == "বাংলাদেশ")
        );
        checker.add("বাংলাদেশ");
        assert!(checker.correct("বাংলাদেশ"));
    }

    #[test]
    fn a_dotted_abbreviation_is_not_a_misspelling() {
        let checker = sample();
        assert!(checker.correct("ডা."));
        assert!(!checker.correct("ডা"));
        let dotted = "ডা. রহমান";
        assert_eq!(
            checker
                .check(dotted)
                .iter()
                .map(|miss| &dotted[miss.start..miss.end])
                .collect::<Vec<_>>(),
            vec!["রহমান"]
        );
        let bare = "ডা রহমান";
        assert_eq!(
            checker
                .check(bare)
                .iter()
                .map(|miss| miss.word.as_str())
                .collect::<Vec<_>>(),
            vec!["ডা", "রহমান"]
        );
        let not_abbreviation = "বাংলাদেস. ঢাকা";
        assert_eq!(
            checker
                .check(not_abbreviation)
                .iter()
                .map(|miss| miss.word.as_str())
                .collect::<Vec<_>>(),
            vec!["বাংলাদেস"]
        );
    }

    #[test]
    fn suggest_limit_zero_is_empty() {
        let checker = sample();
        assert!(checker.suggest("বাংলাদেস", 0).is_empty());
    }

    fn exam_dictionary() -> SpellChecker {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        // য় stays decomposed (য + nukta) in the dictionary, matching normalize().
        let ya = "\u{09AF}\u{09BC}";
        let dic = format!("2\nপরীক্ষা{ya}\nপরিখা{ya}\n");
        SpellChecker::new(aff, &dic).expect("exam dictionary")
    }

    #[test]
    fn frequency_ranks_the_common_exam_word_before_the_ditch() {
        let plain = exam_dictionary();
        let unranked = plain.suggest("পরিক্ষায়", 2);
        assert!(unranked.iter().any(|word| word == "পরীক্ষায়"));
        assert!(unranked.iter().any(|word| word == "পরিখায়"));
        let ranked = plain.with_frequencies("# counts\nপরীক্ষায়\t5464\nপরিখায়\t52\n");
        assert_eq!(
            ranked.suggest("পরিক্ষায়", 2),
            vec!["পরীক্ষায়".to_string(), "পরিখায়".to_string()]
        );
    }

    #[test]
    fn a_restored_hasant_beats_a_frequent_neighbor() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "2\nআহ্বান\nআহসান\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("আহসান\t100000\nআহ্বান\t1\n");
        assert_eq!(
            checker.suggest("আহবান", 2).first().map(String::as_str),
            Some("আহ্বান")
        );
    }

    #[test]
    fn a_dropped_ya_phala_beats_a_frequent_keyboard_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "2\nকানে\nকাব্যে\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("কাব্যে\t100000\nকানে\t1\n");
        assert_eq!(
            checker.suggest("কান্যে", 2).first().map(String::as_str),
            Some("কানে")
        );
    }

    #[test]
    fn a_keyboard_neighbor_beats_a_frequent_unrelated_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "2\nকরান\nরাম\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("রাম\t100000\nকরান\t1\n");
        assert_eq!(
            checker.suggest("করাম", 2).first().map(String::as_str),
            Some("করান")
        );
    }

    #[test]
    fn a_longer_word_does_not_beat_a_one_letter_substitution() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "2\nস্বাদ\nস্বাধীন\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("স্বাধীন\t100000\nস্বাদ\t1\n");
        assert_eq!(
            checker.suggest("স্বাধ", 2).first().map(String::as_str),
            Some("স্বাদ")
        );
    }

    #[test]
    fn a_frequent_name_ranks_after_a_common_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\nREP 2\nREP স শ\nREP স ষ\n";
        let dic = "2\nশিব\nষিব\n";
        let plain = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("ষিব\t1524794\nশিব\t1\n");
        assert_eq!(
            plain.suggest("সিব", 2),
            vec!["ষিব".to_string(), "শিব".to_string()]
        );
        let named = plain.with_names("# people\nষিব/noun\n");
        assert_eq!(
            named.suggest("সিব", 2),
            vec!["শিব".to_string(), "ষিব".to_string()]
        );
    }

    #[test]
    fn a_one_edit_name_stays_ahead_of_a_distant_common_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        // সিব → শিব is one স/শ edit. শীব is that edit plus ি/ী.
        let dic = "2\nশিব\nশীব\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("শীব\t1524794\n")
            .with_names("শিব\n");
        assert_eq!(
            checker.suggest("সিব", 2),
            vec!["শিব".to_string(), "শীব".to_string()]
        );
    }

    #[test]
    fn a_one_edit_name_is_still_suggested() {
        let aff = "SET UTF-8\nFLAG UTF-8\nREP 1\nREP স শ\n";
        let dic = "1\nশিব\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_names("শিব\n");
        assert_eq!(checker.suggest("সিব", 4), vec!["শিব".to_string()]);
    }

    #[test]
    fn frequency_breaks_ties_between_one_edit_confusions() {
        let aff = "SET UTF-8\nFLAG UTF-8\nREP 2\nREP স শ\nREP স ষ\n";
        let dic = "2\nশিব\nষিব\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("not a row\nশিব\tnope\nশিব\t1\nষিব\t100\n");
        assert_eq!(
            checker.suggest("সিব", 2),
            vec!["ষিব".to_string(), "শিব".to_string()]
        );
    }

    #[test]
    fn a_variant_maps_to_the_standard_spelling() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "1\nকলকাতা\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_variants("# comment\nক্যালকাটা/noun\tকলকাতা\n");
        assert_eq!(checker.suggest("ক্যালকাটা", 4), vec!["কলকাতা".to_string()]);
    }

    #[test]
    fn orthographic_confusions_beat_a_frequent_neighbor() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let cases = [
            ("2\nকর্তৃক\nকতক\n", "কতক\t100000\nকর্তৃক\t1\n", "কতৃক", "কর্তৃক"),
            (
                "2\nচলচ্চিত্র\nচালচিত্র\n",
                "চালচিত্র\t100000\nচলচ্চিত্র\t1\n",
                "চলচিত্র",
                "চলচ্চিত্র",
            ),
            (
                "2\nপৈতৃক\nপাত্রিক\n",
                "পাত্রিক\t100000\nপৈতৃক\t1\n",
                "পৈত্রিক",
                "পৈতৃক",
            ),
            (
                "2\nখ্রিস্টান\nস্টান\n",
                "স্টান\t100000\nখ্রিস্টান\t1\n",
                "খৃস্টান",
                "খ্রিস্টান",
            ),
            (
                "2\nঅক্ষুণ্ণ\nঅলক্ষুনে\n",
                "অলক্ষুনে\t100000\nঅক্ষুণ্ণ\t1\n",
                "অক্ষুন্ন",
                "অক্ষুণ্ণ",
            ),
            ("2\nসাক্ষর\nসাগর\n", "সাগর\t100000\nসাক্ষর\t1\n", "স্বাক্ষর", "সাক্ষর"),
            (
                "3\nচাকরি\nচাকুরি\nচাকুর\n",
                "চাকুর\t100000\nচাকুরি\t80\nচাকরি\t500\n",
                "চাকুরী",
                "চাকরি",
            ),
            ("2\nদূরত্ব\nগুরুত্ব\n", "গুরুত্ব\t100000\nদূরত্ব\t1\n", "দুরুত্ব", "দূরত্ব"),
            (
                "3\nব্যর্থ\nবার্থ\nব্যারথ\n",
                "ব্যারথ\t100000\nবার্থ\t100\nব্যর্থ\t1000\n",
                "ব্যার্থ",
                "ব্যর্থ",
            ),
            ("2\nস্থান\nস্যান\n", "স্যান\t100000\nস্থান\t1\n", "স্হান", "স্থান"),
        ];
        for (dic, freq, query, expect) in cases {
            let checker = SpellChecker::new(aff, dic)
                .expect("dictionary")
                .with_frequencies(freq);
            assert_eq!(
                checker.suggest(query, 4).first().map(String::as_str),
                Some(expect),
                "{query}"
            );
        }
    }

    #[test]
    fn chandrabindu_ya_phala_and_a_trailing_visarga_are_edits() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "3\nচাঁদ\nবিদ্যা\nমূলত\n";
        let checker = SpellChecker::new(aff, dic).expect("dictionary");
        assert_eq!(checker.suggest("চাদ", 4), vec!["চাঁদ".to_string()]);
        assert_eq!(checker.suggest("বিদা", 4), vec!["বিদ্যা".to_string()]);
        assert_eq!(checker.suggest("মূলতঃ", 4), vec!["মূলত".to_string()]);
    }

    #[test]
    fn two_checkers_suggest_the_same_list() {
        let left = sample();
        let right = sample();
        assert_eq!(left.suggest("বাংলাদেস", 8), right.suggest("বাংলাদেস", 8));
    }

    #[test]
    fn suggestions_stay_bounded_for_a_long_word() {
        let checker = sample();
        let long = "ক".repeat(48);
        assert!(checker.suggest(&long, 5).len() <= 5);
    }

    #[test]
    fn removals_forbid_exact_surfaces_and_keep_affixed_forms() {
        let checker = sample().with_removals("# gone\nঢাকা\n");
        assert!(!checker.correct("ঢাকা"));
        assert!(checker.correct("ঢাকায়"));
        assert!(checker.correct("বাংলাদেশ"));
    }

    #[test]
    fn stem_removal_lines_are_not_runtime_ignores() {
        let checker = sample().with_removals("ঢাকা/stem\n");
        assert!(checker.correct("ঢাকা"));
    }

    #[test]
    fn strict_mode_flags_a_variant_and_a_suffixed_variant() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 তে .\n";
        let standard = normalize("জানুয়ারি");
        let variant = normalize("জানুয়ারী");
        let dic = format!("2\n{standard}/ক\n{variant}/ক\n");
        let mut checker = SpellChecker::new(aff, &dic)
            .expect("dictionary")
            .with_variants(&format!("{variant}\t{standard}\n"));
        assert!(!checker.correct(&variant), "strict is the default");
        checker.set_strict(false);
        let suffixed = format!("{variant}তে");
        let standard_suffixed = format!("{standard}তে");
        assert!(checker.correct(&variant));
        assert!(checker.correct(&suffixed), "{suffixed}");
        assert!(checker.suggest(&variant, 4).is_empty());
        checker.set_strict(true);
        assert!(!checker.correct(&variant));
        assert!(!checker.correct(&suffixed));
        assert!(checker.correct(&standard));
        assert!(checker.correct(&standard_suffixed), "{standard_suffixed}");
        assert_eq!(
            checker.suggest(&variant, 4).first().map(String::as_str),
            Some(standard.as_str())
        );
        assert_eq!(
            checker.suggest(&suffixed, 4).first().map(String::as_str),
            Some(standard_suffixed.as_str())
        );
        assert_eq!(
            checker
                .check(&suffixed)
                .iter()
                .map(|token| token.word.as_str())
                .collect::<Vec<_>>(),
            vec![suffixed.as_str()]
        );
        checker.set_strict(false);
        assert!(checker.correct(&variant));
        assert!(checker.check(&suffixed).is_empty());
    }

    #[test]
    fn non_strict_mode_suggests_the_academy_form_instead_of_a_variant() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 র .\n";
        let standard = normalize("ব্যবসা");
        let variant = normalize("ব্যাবসা");
        let dic = format!("2\n{standard}/ক\n{variant}/ক\n");
        let mut checker = SpellChecker::new(aff, &dic)
            .expect("dictionary")
            .with_variants(&format!("{variant}\t{standard}\n"));
        checker.set_strict(false);
        let suggestions = checker.suggest(&normalize("ব্যাবসর"), 8);
        assert!(
            suggestions.contains(&format!("{standard}র")),
            "{suggestions:?}"
        );
        assert!(
            !suggestions.iter().any(|s| s.starts_with(variant.as_str())),
            "{suggestions:?}"
        );
    }

    #[test]
    fn strict_mode_keeps_a_word_when_the_academy_form_is_not_a_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "3\nকলকাতা\nকোল\nকল\n";
        let mut checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_variants("কল\tকোল\n");
        checker.set_strict(true);
        assert!(checker.correct("কলকাতা"));
        assert!(!checker.correct("কল"));
        assert_eq!(
            checker.suggest("কল", 3).first().map(String::as_str),
            Some("কোল")
        );
    }

    #[test]
    fn an_added_variant_stays_accepted_in_strict_mode() {
        let aff = "SET UTF-8\nFLAG UTF-8\n";
        let dic = "1\nকলকাতা\n";
        let mut checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_variants("ক্যালকাটা\tকলকাতা\n");
        checker.add("ক্যালকাটা");
        checker.set_strict(true);
        assert!(checker.correct("ক্যালকাটা"));
        assert!(checker.suggest("ক্যালকাটা", 4).is_empty());
    }

    #[test]
    fn check_offsets_stay_on_the_original_text_when_nukta_is_folded() {
        let checker = sample();
        let text = "জ\u{09BC} বাংলাদেস";
        let misses = checker.check(text);
        let miss = misses
            .iter()
            .find(|token| token.word == "বাংলাদেস")
            .expect("misspelling after জ়");
        assert_eq!(&text[miss.start..miss.end], "বাংলাদেস");
        assert!(text[..miss.start].chars().any(|c| c == '\u{09BC}'));
        let units: Vec<u16> = text.encode_utf16().collect();
        let from_utf16 =
            String::from_utf16(&units[miss.start_utf16..miss.end_utf16]).expect("utf-16");
        assert_eq!(from_utf16, "বাংলাদেস");
    }

    fn compound_checker() -> SpellChecker {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 ে .\n";
        let dic = "9\nহুমকি\nমূলক\nনিরাপত্তা\nসামগ্রী\nমুদ্রা\nবাজার/ক\nকলকাতা\nক্যালকাটা\nক\n";
        SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_variants("ক্যালকাটা\tকলকাতা\n")
            .with_compounds("# heads\nমূলক/noun\nসামগ্রী\nবাজার\n")
    }

    #[test]
    fn a_productive_compound_is_accepted_without_suggestions() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 ে .\n";
        let dic = "9\nহুমকি\nমূলক\nনিরাপত্তা\nসামগ্রী\nমুদ্রা\nবাজার/ক\nকলকাতা\nক্যালকাটা\nক\n";
        let bare = SpellChecker::new(aff, dic).expect("dictionary");
        assert!(!bare.correct("হুমকিমূলক"));
        let checker = compound_checker();
        assert!(checker.correct("বাজারে"));
        assert!(checker.correct("হুমকিমূলক"));
        assert!(checker.correct("নিরাপত্তাসামগ্রী"));
        assert!(checker.correct("মুদ্রাবাজারে"));
        assert!(checker.suggest("হুমকিমূলক", 4).is_empty());
    }

    #[test]
    fn a_compound_with_a_misspelled_side_is_rejected() {
        let checker = compound_checker();
        assert!(!checker.correct("হুমকীমূলক"));
        assert!(!checker.correct("হুমকিমুলক"));
    }

    #[test]
    fn a_compound_does_not_recurse_or_accept_a_one_letter_left() {
        let checker = compound_checker();
        assert!(checker.correct("ক"));
        assert!(!checker.correct("হুমকিমূলকসামগ্রী"));
        assert!(!checker.correct("কমূলক"));
    }

    #[test]
    fn a_head_that_is_only_a_prefix_of_the_right_side_is_not_enough() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 2\nSFX ক 0 ের .\nSFX ক 0 ে .\n";
        let dic = "4\nকাঠ\nবাদ/ক\nবাদাম/ক\nইসলাম\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_compounds("বাদ\n");
        assert!(checker.correct("ইসলামবাদ"));
        assert!(checker.correct("ইসলামবাদের"));
        assert!(!checker.correct("কাঠবাদাম"));
        assert!(!checker.correct("কাঠবাদামের"));
    }

    #[test]
    fn a_compound_split_ranks_below_a_frequent_dictionary_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\nTRY য়লর\nSFX ক Y 1\nSFX ক 0 র .\n";
        let dic = "3\nবিশ্ব\nবিদ্যা/ক\nবিশ্ববিদ্যালয়\n";
        let checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_frequencies("বিশ্ববিদ্যালয়\t1000\n")
            .with_compounds("বিদ্যা\n");
        assert!(checker.correct("বিশ্ববিদ্যার"));
        let suggestions = checker.suggest("বিশ্ববিদ্যাল", 4);
        assert_eq!(suggestions.first().map(String::as_str), Some("বিশ্ববিদ্যালয়"));
        assert!(suggestions.iter().any(|s| s == "বিশ্ববিদ্যার"));
    }

    #[test]
    fn strict_mode_flags_a_variant_left_inside_a_compound() {
        let mut checker = compound_checker();
        checker.set_strict(false);
        assert!(checker.correct("ক্যালকাটামূলক"));
        checker.set_strict(true);
        assert!(!checker.correct("ক্যালকাটামূলক"));
        assert!(checker.correct("কলকাতামূলক"));
    }

    #[test]
    fn khanda_ta_never_takes_a_vowel_sign() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 \u{09C7}\u{09B0} .\n";
        let dic = "1\nজগৎ/ক\n";
        let mut checker = SpellChecker::new(aff, dic).expect("dictionary");
        assert!(checker.correct("জগৎ"));
        assert!(!checker.correct("জগৎের"));
        checker.add("জগৎের");
        assert!(checker.correct("জগৎের"));
    }

    #[test]
    fn strict_mode_does_not_split_a_listed_standard_word() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 2\nSFX ক 0 ে .\nSFX ক 0 ের .\n";
        let short = normalize("দেয়া");
        let short_standard = normalize("দেওয়া");
        let wall = normalize("দেয়াল");
        let wall_other = normalize("দেওয়াল");
        let dic = format!("4\n{short}\n{short_standard}\n{wall}/ক\n{wall_other}/ক\n");
        let pair = format!("{short}\t{short_standard}\n");
        let mut split = SpellChecker::new(aff, &dic)
            .expect("dictionary")
            .with_variants(&pair);
        split.set_strict(true);
        assert!(
            !split.correct(&wall),
            "without the standard line the prefix rule fires"
        );

        let mut checker = SpellChecker::new(aff, &dic)
            .expect("dictionary")
            .with_variants(&format!("{pair}{wall}\t{wall}\n"));
        checker.set_strict(true);
        assert!(!checker.correct(&short));
        for word in [wall.clone(), format!("{wall}ে"), format!("{wall}ের")] {
            assert!(checker.correct(&word), "{word}");
        }
    }

    #[test]
    fn strict_mode_does_not_split_a_name() {
        let aff = "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 ের .\n";
        let dic = "4\nএলিস/ক\nঅ্যালিস/ক\nএলিসন/ক\nঅ্যালিসন/ক\n";
        let mut checker = SpellChecker::new(aff, dic)
            .expect("dictionary")
            .with_variants("এলিস\tঅ্যালিস\n")
            .with_names("এলিসন\n");
        checker.set_strict(true);
        assert!(!checker.correct("এলিসের"));
        assert!(checker.correct("এলিসন"));
        assert!(checker.correct("এলিসনের"));
    }
}
