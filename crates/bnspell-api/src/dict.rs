use std::path::{Path, PathBuf};

use bengali_spell_checker::SpellChecker;

/// `None` means the embedded dictionary.
pub fn dict_dir() -> Result<Option<PathBuf>, String> {
    match std::env::var("BNSPELL_DICT") {
        Ok(value) if !value.is_empty() => Ok(Some(PathBuf::from(value))),
        Ok(_) | Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => {
            Err("BNSPELL_DICT is not valid Unicode".to_string())
        }
    }
}

pub fn load_checker(dir: Option<&Path>) -> Result<SpellChecker, String> {
    let Some(dir) = dir else {
        return SpellChecker::embedded().map_err(|err| format!("embedded dictionary: {err}"));
    };
    let aff = read_file(&dir.join("bn_BD.aff"))?;
    let dic = read_file(&dir.join("bn_BD.dic"))?;
    let mut checker = SpellChecker::new(&aff, &dic).map_err(|err| err.to_string())?;
    if let Some(freq) = read_if_file(&dir.join("bn_BD.freq"))? {
        checker = checker.with_frequencies(&freq);
    }
    if let Some(variants) = read_if_file(&dir.join("bn_BD.variants"))? {
        checker = checker.with_variants(&variants);
    }
    if let Some(removals) = read_if_file(&dir.join("bn_BD.removals"))? {
        checker = checker.with_removals(&removals);
    }
    if let Some(names) = read_if_file(&dir.join("bn_BD.names"))? {
        checker = checker.with_names(&names);
    }
    if let Some(compounds) = read_if_file(&dir.join("bn_BD.compounds"))? {
        checker = checker.with_compounds(&compounds);
    }
    Ok(checker)
}

fn read_if_file(path: &Path) -> Result<Option<String>, String> {
    if path.is_file() {
        read_file(path).map(Some)
    } else {
        Ok(None)
    }
}

fn read_file(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()))
}

#[cfg(test)]
mod tests {
    #[test]
    fn no_directory_loads_the_embedded_dictionary() {
        let checker = super::load_checker(None).unwrap();
        assert!(checker.correct("ঢাকা"));
        assert!(!checker.correct("বাংলাদেস"));
    }
}
