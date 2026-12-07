use std::path::{Path, PathBuf};

use bengali_spell_checker::SpellChecker;

pub fn current_dir() -> Result<PathBuf, String> {
    std::env::current_dir().map_err(|err| format!("current directory: {err}"))
}

pub fn workspace_root_from(start: &Path) -> Result<PathBuf, String> {
    let mut dir = start.to_path_buf();
    loop {
        let manifest = dir.join("Cargo.toml");
        if manifest.is_file() && is_workspace(&manifest) {
            return Ok(dir);
        }
        if !dir.pop() {
            return Err(
                "could not find a Cargo.toml with [workspace] by walking up from the current directory"
                    .to_string(),
            );
        }
    }
}

/// `None` means the embedded dictionary.
pub fn resolve_dict(flag: Option<&Path>) -> Result<Option<PathBuf>, String> {
    let env = match std::env::var("BNSPELL_DICT") {
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => {
            Err("BNSPELL_DICT is not valid Unicode".to_string())
        }
    }?;
    Ok(resolve_dict_from(flag, env))
}

fn resolve_dict_from(flag: Option<&Path>, env: Option<String>) -> Option<PathBuf> {
    flag.map(Path::to_path_buf)
        .or_else(|| env.filter(|value| !value.is_empty()).map(PathBuf::from))
}

pub fn package_dir(start: &Path) -> Result<PathBuf, String> {
    Ok(workspace_root_from(start)?.join("packages/bengali-spell-checker"))
}

pub fn read_file(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()))
}

pub struct DictText {
    pub aff: String,
    pub dic: String,
    pub freq: Option<String>,
    pub variants: Option<String>,
    pub removals: Option<String>,
    pub names: Option<String>,
    pub compounds: Option<String>,
}

pub fn read_resources(dir: &Path) -> Result<DictText, String> {
    Ok(DictText {
        aff: read_file(&dir.join("bn_BD.aff"))?,
        dic: read_file(&dir.join("bn_BD.dic"))?,
        freq: read_if_file(&dir.join("bn_BD.freq"))?,
        variants: read_if_file(&dir.join("bn_BD.variants"))?,
        removals: read_if_file(&dir.join("bn_BD.removals"))?,
        names: read_if_file(&dir.join("bn_BD.names"))?,
        compounds: read_if_file(&dir.join("bn_BD.compounds"))?,
    })
}

pub fn checker_from(files: &DictText) -> Result<SpellChecker, String> {
    let mut checker = SpellChecker::new(&files.aff, &files.dic).map_err(|err| err.to_string())?;
    if let Some(freq) = files.freq.as_deref() {
        checker = checker.with_frequencies(freq);
    }
    if let Some(variants) = files.variants.as_deref() {
        checker = checker.with_variants(variants);
    }
    if let Some(removals) = files.removals.as_deref() {
        checker = checker.with_removals(removals);
    }
    if let Some(names) = files.names.as_deref() {
        checker = checker.with_names(names);
    }
    if let Some(compounds) = files.compounds.as_deref() {
        checker = checker.with_compounds(compounds);
    }
    Ok(checker)
}

pub fn load_checker(dir: &Path) -> Result<SpellChecker, String> {
    checker_from(&read_resources(dir)?)
}

pub fn load_dict(dir: Option<&Path>) -> Result<SpellChecker, String> {
    match dir {
        Some(dir) => load_checker(dir),
        None => SpellChecker::embedded().map_err(|err| format!("embedded dictionary: {err}")),
    }
}

fn read_if_file(path: &Path) -> Result<Option<String>, String> {
    if path.is_file() {
        read_file(path).map(Some)
    } else {
        Ok(None)
    }
}

pub fn read_input(path: Option<&Path>) -> Result<String, String> {
    match path {
        None => read_stdin(),
        Some(path) if path == Path::new("-") => read_stdin(),
        Some(path) => read_file(path),
    }
}

fn read_stdin() -> Result<String, String> {
    use std::io::Read;
    let mut buf = String::new();
    std::io::stdin()
        .read_to_string(&mut buf)
        .map_err(|err| format!("read stdin: {err}"))?;
    Ok(buf)
}

fn is_workspace(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .ok()
        .is_some_and(|text| text.lines().any(|line| line.trim() == "[workspace]"))
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::workspace_root_from;

    #[test]
    fn workspace_root_walks_up_from_this_crate() {
        let root = workspace_root_from(Path::new(env!("CARGO_MANIFEST_DIR"))).unwrap();
        assert!(root.join("Cargo.toml").is_file());
        assert!(
            root.join("packages/bengali-spell-checker/src/normalize.ts")
                .is_file()
        );
    }

    #[test]
    fn dict_flag_beats_the_env_var_and_the_env_var_beats_the_embedded_dictionary() {
        let flagged =
            super::resolve_dict_from(Some(Path::new("/opt/dict")), Some("/env".into())).unwrap();
        assert_eq!(flagged, Path::new("/opt/dict"));
        let from_env = super::resolve_dict_from(None, Some("/env".into())).unwrap();
        assert_eq!(from_env, Path::new("/env"));
        assert_eq!(super::resolve_dict_from(None, Some(String::new())), None);
        assert_eq!(super::resolve_dict_from(None, None), None);
    }

    #[test]
    fn no_directory_loads_the_embedded_dictionary() {
        let checker = super::load_dict(None).unwrap();
        assert!(checker.correct("ঢাকা"));
        assert!(!checker.correct("বাংলাদেস"));
    }
}
