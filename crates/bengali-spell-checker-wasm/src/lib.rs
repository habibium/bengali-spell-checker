use serde::Serialize;
use wasm_bindgen::prelude::*;

use bengali_spell_checker::SpellChecker as Core;
use bengali_spell_checker::Token;

/// Offsets are UTF-16 code units, the same indexes JavaScript strings use.
#[derive(Serialize)]
struct JsToken {
    word: String,
    start: usize,
    end: usize,
}

fn js_tokens(tokens: Vec<Token>) -> Vec<JsToken> {
    tokens
        .into_iter()
        .map(|token| JsToken {
            word: token.word,
            start: token.start_utf16,
            end: token.end_utf16,
        })
        .collect()
}

fn to_js(value: &impl Serialize) -> Result<JsValue, JsError> {
    Ok(serde_wasm_bindgen::to_value(value)?)
}

#[wasm_bindgen]
pub struct SpellChecker {
    inner: Core,
}

#[wasm_bindgen]
impl SpellChecker {
    #[wasm_bindgen(constructor)]
    pub fn new(
        aff: &str,
        dic: &str,
        freq: Option<String>,
        variants: Option<String>,
        removals: Option<String>,
        names: Option<String>,
        compounds: Option<String>,
    ) -> Result<SpellChecker, JsError> {
        let mut inner = Core::new(aff, dic)?;
        if let Some(freq) = freq.filter(|text| !text.is_empty()) {
            inner = inner.with_frequencies(&freq);
        }
        if let Some(variants) = variants.filter(|text| !text.is_empty()) {
            inner = inner.with_variants(&variants);
        }
        if let Some(removals) = removals.filter(|text| !text.is_empty()) {
            inner = inner.with_removals(&removals);
        }
        if let Some(names) = names.filter(|text| !text.is_empty()) {
            inner = inner.with_names(&names);
        }
        if let Some(compounds) = compounds.filter(|text| !text.is_empty()) {
            inner = inner.with_compounds(&compounds);
        }
        Ok(SpellChecker { inner })
    }

    #[wasm_bindgen(js_name = "setStrict")]
    pub fn set_strict(&mut self, strict: bool) {
        self.inner.set_strict(strict);
    }

    pub fn correct(&self, word: &str) -> bool {
        self.inner.correct(word)
    }

    pub fn suggest(&self, word: &str, limit: u32) -> Result<JsValue, JsError> {
        // `usize::from(u32)` is not implemented on wasm32, where `usize` is a distinct 32-bit type.
        to_js(&self.inner.suggest(word, limit as usize))
    }

    pub fn check(&self, text: &str) -> Result<JsValue, JsError> {
        to_js(&js_tokens(self.inner.check(text)))
    }

    pub fn add(&mut self, word: &str) {
        self.inner.add(word);
    }

    pub fn remove(&mut self, word: &str) {
        self.inner.remove(word);
    }
}

#[wasm_bindgen]
pub fn normalize(text: &str) -> String {
    bengali_spell_checker::normalize(text)
}

#[wasm_bindgen]
pub fn tokenize(text: &str) -> Result<JsValue, JsError> {
    to_js(&js_tokens(bengali_spell_checker::tokenize(text)))
}
