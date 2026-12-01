use std::collections::{HashMap, HashSet};

use foldhash::fast::FixedState;
use spellbook::Dictionary;
use thiserror::Error;

use crate::normalize::normalize;
use crate::suggest::{parse_frequencies, parse_variants, rank};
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
    freq: HashMap<String, u64>,
    variants: HashMap<String, String>,
}

impl SpellChecker {
    pub fn new(aff: &str, dic: &str) -> Result<Self, Error> {
        let dict = Dictionary::new_with_hasher(aff, dic, FixedState::with_seed(0x2026_1201))
            .map_err(|err| Error(err.to_string()))?;
        Ok(Self {
            dict,
            ignored: HashSet::new(),
            extra: HashSet::new(),
            freq: HashMap::new(),
            variants: HashMap::new(),
        })
    }

    /// Reranks suggestions using `word<TAB>count` lines. Unknown words count as zero.
    pub fn with_frequencies(mut self, freq_tsv: &str) -> Self {
        self.freq = parse_frequencies(freq_tsv);
        self
    }

    /// Suggests the standard spelling for `variant<TAB>standard` lines.
    ///
    /// A `/flag` on the variant is ignored. `#` lines are comments.
    pub fn with_variants(mut self, variants_tsv: &str) -> Self {
        self.variants = parse_variants(variants_tsv);
        self
    }

    pub fn correct(&self, word: &str) -> bool {
        self.is_correct(&normalize(word))
    }

    /// Normalized suggestions, best first.
    ///
    /// Empty when `word` is correct or `limit` is zero. The query itself is omitted.
    pub fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        if limit == 0 {
            return Vec::new();
        }
        let word = normalize(word);
        if word.is_empty() || self.is_correct(&word) {
            return Vec::new();
        }
        let mut raw = Vec::new();
        self.dict.suggest(&word, &mut raw);
        let freq = &self.freq;
        let variants = &self.variants;
        rank(
            word.as_str(),
            raw,
            freq,
            variants,
            |cand| self.is_correct(cand),
            limit,
        )
    }

    /// Misspellings in `text`.
    ///
    /// A token directly before an ASCII `.` is accepted when that abbreviation is correct.
    pub fn check(&self, text: &str) -> Vec<Token> {
        tokenize(text)
            .into_iter()
            .filter(|token| !self.accepts(text, token))
            .collect()
    }

    pub fn add(&mut self, word: &str) {
        let word = normalize(word);
        self.ignored.remove(&word);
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
        self.extra.remove(&word);
        self.ignored.insert(word);
    }

    fn is_correct(&self, word: &str) -> bool {
        if self.ignored.contains(word) {
            return false;
        }
        self.extra.contains(word) || self.dict.check(word)
    }

    fn accepts(&self, text: &str, token: &Token) -> bool {
        if self.correct(&token.word) {
            return true;
        }
        if text.as_bytes().get(token.end) != Some(&b'.') {
            return false;
        }
        self.correct(&format!("{}.", token.word))
    }
}

#[cfg(test)]
mod tests {
    use super::SpellChecker;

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
}
