use crate::checker::{Error, SpellChecker};

const AFF: &str = include_str!("../dictionary/bn_BD.aff");
const DIC: &str = include_str!("../dictionary/bn_BD.dic");
const FREQ: &str = include_str!("../dictionary/bn_BD.freq");
const VARIANTS: &str = include_str!("../dictionary/bn_BD.variants");
const REMOVALS: &str = include_str!("../dictionary/bn_BD.removals");
const NAMES: &str = include_str!("../dictionary/bn_BD.names");
const COMPOUNDS: &str = include_str!("../dictionary/bn_BD.compounds");

impl SpellChecker {
    /// Loads the dictionary compiled into the crate, with every optional table.
    ///
    /// Needs the `embedded-dictionary` feature. The word list is GPL-2.0-or-later;
    /// its license files are in the crate's `dictionary/` directory.
    pub fn embedded() -> Result<Self, Error> {
        Ok(Self::new(AFF, DIC)?
            .with_frequencies(FREQ)
            .with_variants(VARIANTS)
            .with_removals(REMOVALS)
            .with_names(NAMES)
            .with_compounds(COMPOUNDS))
    }
}
