//! The engine calls behind the Android app. [`jni`](self::jni) only converts types.

mod jni;

use std::collections::HashSet;
use std::sync::{OnceLock, PoisonError, RwLock};

use bengali_spell_checker::{SpellChecker, normalize, tokenize};

/// The longest real word in the dictionary is far shorter. Suggesting for a longer run stalls the binder thread.
const MAX_SUGGEST_CHARS: usize = 64;

/// The dictionary, plus the words the phone's owner added.
///
/// Personal words stay outside the engine: `SpellChecker::remove` forbids a word,
/// so undoing an `add` would flag one the dictionary already accepts.
pub struct Checker {
    engine: SpellChecker,
    personal: RwLock<HashSet<String>>,
}

const _: () = {
    const fn shareable<T: Send + Sync>() {}
    shareable::<Checker>();
};

/// One Bengali word, in UTF-16 code units.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    pub start: usize,
    pub end: usize,
    pub misspelled: bool,
}

/// Loads the embedded dictionary on the first call.
pub fn shared() -> Result<&'static Checker, String> {
    static SHARED: OnceLock<Result<Checker, String>> = OnceLock::new();
    SHARED
        .get_or_init(|| {
            let engine = SpellChecker::embedded().map_err(|error| error.to_string())?;
            Ok(Checker {
                engine,
                personal: RwLock::default(),
            })
        })
        .as_ref()
        .map_err(Clone::clone)
}

impl Checker {
    /// Every Bengali word in `text`. `TextView` clears an old underline only when the word is reported as correct.
    pub fn check(&self, text: &str, strict: bool) -> Vec<Span> {
        let personal = self.personal.read().unwrap_or_else(PoisonError::into_inner);
        let misspelled: HashSet<usize> = self
            .engine
            .check_with(text, strict)
            .into_iter()
            .filter(|token| personal.is_empty() || !personal.contains(&normalize(&token.word)))
            .map(|token| token.start)
            .collect();
        tokenize(text)
            .into_iter()
            .map(|token| Span {
                start: token.start_utf16,
                end: token.end_utf16,
                misspelled: misspelled.contains(&token.start),
            })
            .collect()
    }

    pub fn suggest(&self, word: &str, limit: usize, strict: bool) -> Vec<String> {
        if word.chars().nth(MAX_SUGGEST_CHARS).is_some() {
            return Vec::new();
        }
        self.engine.suggest_with(word, limit, strict)
    }

    /// Replaces the personal words with the Bengali words in `text`.
    pub fn set_personal_words(&self, text: &str) {
        let words = tokenize(text)
            .into_iter()
            .map(|token| normalize(&token.word))
            .collect();
        *self
            .personal
            .write()
            .unwrap_or_else(PoisonError::into_inner) = words;
    }
}
