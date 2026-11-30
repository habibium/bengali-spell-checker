use unicode_normalization::UnicodeNormalization;

// U+09DC/U+09DD/U+09DF are composition exclusions, so NFC leaves ড় ঢ় য় as base + nukta.
const INVISIBLE: [char; 4] = ['\u{200B}', '\u{200C}', '\u{200D}', '\u{FEFF}'];

pub fn normalize(text: &str) -> String {
    let nfc: String = text.nfc().collect();
    nfc.chars().filter(|c| !INVISIBLE.contains(c)).collect()
}

#[cfg(test)]
mod tests {
    use super::normalize;

    #[test]
    fn ya_ra_rha_stay_decomposed() {
        let codes = |s: &str| s.chars().map(u32::from).collect::<Vec<_>>();
        assert_eq!(codes(&normalize("য়")), vec![0x09AF, 0x09BC]);
        assert_eq!(codes(&normalize("ড়")), vec![0x09A1, 0x09BC]);
        assert_eq!(codes(&normalize("ঢ়")), vec![0x09A2, 0x09BC]);
        assert_eq!(normalize("সয়").chars().last().map(u32::from), Some(0x09BC));
    }

    #[test]
    fn strips_invisible_joiners() {
        assert_eq!(normalize("কা\u{200D}জ\u{200C}\u{200B}\u{FEFF}"), "কাজ");
    }
}
