use std::path::{Path, PathBuf};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub struct Paths {
    root: PathBuf,
}

impl Paths {
    pub fn new() -> Self {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let root = root.canonicalize().unwrap_or(root);
        Self { root }
    }

    fn pkg(&self) -> PathBuf {
        self.root.join("packages/bengali-spell-checker")
    }

    fn dictionary(&self) -> PathBuf {
        self.pkg().join("dictionary")
    }

    pub fn aff(&self) -> PathBuf {
        self.dictionary().join("bn_BD.aff")
    }

    pub fn dic(&self) -> PathBuf {
        self.dictionary().join("bn_BD.dic")
    }

    pub fn forms(&self) -> PathBuf {
        self.dictionary().join("forms.txt")
    }

    pub fn fst(&self) -> PathBuf {
        self.dictionary().join("forms.fst")
    }

    pub fn fst_zst(&self) -> PathBuf {
        self.dictionary().join("forms.fst.zst")
    }

    pub fn fst_xz(&self) -> PathBuf {
        self.dictionary().join("forms.fst.xz")
    }

    pub fn forms_zst(&self) -> PathBuf {
        self.dictionary().join("forms.txt.zst")
    }

    pub fn forms_xz(&self) -> PathBuf {
        self.dictionary().join("forms.txt.xz")
    }

    pub fn pairs(&self) -> PathBuf {
        self.pkg().join("complex-words.txt")
    }

    pub fn formal(&self) -> PathBuf {
        self.pkg().join("eval/data/correct-text.txt")
    }

    pub fn informal(&self) -> PathBuf {
        self.pkg().join("eval/data/informal-text.txt")
    }
}

pub fn read(path: &Path) -> Result<String> {
    std::fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()).into())
}
