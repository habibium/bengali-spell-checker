mod checker;
#[cfg(feature = "embedded-dictionary")]
mod embedded;
mod normalize;
mod suggest;
mod tokenize;

pub use checker::{Error, SpellChecker};
pub use normalize::normalize;
pub use tokenize::{Token, tokenize};
