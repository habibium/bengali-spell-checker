use std::collections::HashSet;

use spellbook::Dictionary;
use thiserror::Error;

use crate::normalize::normalize;
use crate::tokenize::{Token, tokenize};

#[derive(Debug, Error)]
#[error("{0}")]
pub struct Error(String);

/// Hunspell checker over a built aff/dic pair.
///
/// Public values are owned so a later WASM or HTTP wrapper can hand them off.
pub struct SpellChecker {
    dict: Dictionary,
    ignored: HashSet<String>,
    /// Accepted when `Dictionary::add` rejects the `.dic` line.
    extra: HashSet<String>,
}

impl SpellChecker {
    pub fn new(aff: &str, dic: &str) -> Result<Self, Error> {
        let dict = Dictionary::new(aff, dic).map_err(|err| Error(err.to_string()))?;
        Ok(Self {
            dict,
            ignored: HashSet::new(),
            extra: HashSet::new(),
        })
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
        if self.is_correct(&word) {
            return Vec::new();
        }
        let mut raw = Vec::new();
        self.dict.suggest(&word, &mut raw);
        let mut out = Vec::new();
        let mut seen = HashSet::new();
        for item in raw {
            let item = normalize(&item);
            if item == word || self.ignored.contains(&item) || !seen.insert(item.clone()) {
                continue;
            }
            out.push(item);
            if out.len() == limit {
                break;
            }
        }
        out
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
}
