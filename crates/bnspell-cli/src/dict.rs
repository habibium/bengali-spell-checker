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

pub fn resolve_dict(start: &Path, flag: Option<&Path>) -> Result<PathBuf, String> {
    if let Some(dir) = flag {
        return Ok(dir.to_path_buf());
    }
    Ok(workspace_root_from(start)?.join("packages/bengali-spell-checker/dictionary"))
}

pub fn package_dir(start: &Path) -> Result<PathBuf, String> {
    Ok(workspace_root_from(start)?.join("packages/bengali-spell-checker"))
}

pub fn read_file(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()))
}

pub fn load_checker(dir: &Path) -> Result<SpellChecker, String> {
    let aff = read_file(&dir.join("bn_BD.aff"))?;
    let dic = read_file(&dir.join("bn_BD.dic"))?;
    SpellChecker::new(&aff, &dic).map_err(|err| err.to_string())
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
}
