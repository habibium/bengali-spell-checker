use unicode_normalization::UnicodeNormalization;

/// NFC, then drop U+200B, U+200C, U+200D, and U+FEFF.
///
/// U+09DC, U+09DD, and U+09DF stay decomposed (composition exclusions).
pub fn normalize(text: &str) -> String {
    let nfc: String = text.nfc().collect();
    nfc.chars()
        .filter(|c| !matches!(c, '\u{200B}' | '\u{200C}' | '\u{200D}' | '\u{FEFF}'))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::normalize;

    #[test]
    fn precomposed_and_decomposed_nukta_letters_compare_equal() {
        assert_eq!(normalize("ঢাকা\u{09DF}"), normalize("ঢাকা\u{09AF}\u{09BC}"));
        assert_eq!(normalize("ঢাকা\u{09DF}"), normalize("ঢাকায়"));
        assert_eq!(normalize("বা\u{09DC}ি"), "বা\u{09A1}\u{09BC}ি");
    }

    #[test]
    fn joiners_are_removed() {
        assert_eq!(normalize("র\u{200D}\u{09CD}যাব"), "র\u{09CD}যাব");
        assert_eq!(normalize("আল্লাহ্\u{200C}"), "আল্লাহ্");
        assert_eq!(normalize("কা\u{200D}জ\u{200C}\u{200B}\u{FEFF}"), "কাজ");
    }

    #[test]
    fn ya_ra_rha_stay_decomposed() {
        let codes = |s: &str| s.chars().map(u32::from).collect::<Vec<_>>();
        assert_eq!(codes(&normalize("য়")), vec![0x09AF, 0x09BC]);
        assert_eq!(codes(&normalize("ড়")), vec![0x09A1, 0x09BC]);
        assert_eq!(codes(&normalize("ঢ়")), vec![0x09A2, 0x09BC]);
        assert_eq!(normalize("সয়").chars().last().map(u32::from), Some(0x09BC));
    }
}
