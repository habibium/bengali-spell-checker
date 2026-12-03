use unicode_normalization::UnicodeNormalization;

const KHANDA_TA: char = '\u{09CE}';
const TA: char = '\u{09A4}';
const VIRAMA: char = '\u{09CD}';
const ZWJ: char = '\u{200D}';
const NUKTA: char = '\u{09BC}';
const YA: char = '\u{09AF}';

/// NFC, then fold stray nuktas and old khanda-ta spellings, then drop
/// U+200B, U+200C, U+200D, and U+FEFF.
///
/// ড় ঢ় য় stay decomposed (U+09DC/U+09DD/U+09DF are composition exclusions).
/// Nukta on any other consonant is dropped. Nukta after য-ফলা is dropped too.
/// ত + ্ + ZWJ becomes ৎ before ZWJ is stripped. A word-final ত্ becomes ৎ
/// unless the string is only ত্, which is the affix `REP` pattern. ত্ stays a
/// conjunct before ত থ ন ব ম য র; before any other consonant it is ৎ (উত্স → উৎস).
pub fn normalize(text: &str) -> String {
    let nfc: String = text.nfc().collect();
    let with_zwj_khanda = fold_zwj_khanda_ta(&nfc);
    let stripped = strip_invisible(&with_zwj_khanda);
    let with_final = fold_final_khanda_ta(&stripped);
    fold_nukta(&with_final)
}

fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}' | '\u{200C}' | '\u{200D}' | '\u{FEFF}')
}

fn strip_invisible(text: &str) -> String {
    text.chars().filter(|c| !invisible(*c)).collect()
}

fn fold_zwj_khanda_ta(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == TA && chars.get(i + 1) == Some(&VIRAMA) && chars.get(i + 2) == Some(&ZWJ) {
            out.push(KHANDA_TA);
            i += 3;
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn fold_final_khanda_ta(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        // A bare ত্ is the aff REP pattern; folding it would delete that rule.
        let preceded_by_word = i > 0 && continues_word(chars[i - 1]) && chars[i - 1] != VIRAMA;
        let next = chars.get(i + 2).copied();
        let ends_or_breaks =
            !next.is_some_and(continues_word) || next.is_some_and(breaks_ta_conjunct);
        if chars[i] == TA && chars.get(i + 1) == Some(&VIRAMA) && preceded_by_word && ends_or_breaks
        {
            out.push(KHANDA_TA);
            i += 2;
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

// ত্ forms a conjunct only with these; old encodings wrote ৎক, ৎপ, ৎস as ত্ক, ত্প, ত্স.
fn breaks_ta_conjunct(c: char) -> bool {
    ('\u{0995}'..='\u{09B9}').contains(&c) && !matches!(c, 'ত' | 'থ' | 'ন' | 'ব' | 'ম' | 'য' | 'র')
}

fn fold_nukta(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == VIRAMA && chars.get(i + 1) == Some(&YA) && chars.get(i + 2) == Some(&NUKTA) {
            out.push(VIRAMA);
            out.push(YA);
            i += 3;
            continue;
        }
        if chars[i] == NUKTA && out.chars().next_back().is_some_and(drops_nukta) {
            i += 1;
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn continues_word(c: char) -> bool {
    matches!(
        c,
        '\u{0980}'..='\u{0983}'
            | '\u{0985}'..='\u{09B9}'
            | '\u{09BC}'..='\u{09C4}'
            | '\u{09C7}'..='\u{09C8}'
            | '\u{09CB}'..='\u{09CE}'
            | '\u{09D7}'
            | '\u{09DC}'..='\u{09E3}'
            | '\u{09F0}'..='\u{09F1}'
            | '\u{09FE}'..='\u{09FF}'
    )
}

/// ড ঢ য keep nukta (ড় ঢ় য়). Every other consonant loses it.
fn drops_nukta(c: char) -> bool {
    if matches!(c, '\u{09A1}' | '\u{09A2}' | '\u{09AF}') {
        return false;
    }
    matches!(
        c,
        '\u{0995}'..='\u{09B9}' | '\u{09CE}' | '\u{09F0}' | '\u{09F1}'
    )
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

    #[test]
    fn nukta_on_a_consonant_without_a_nukta_letter_is_dropped() {
        assert_eq!(normalize("সিরিজ\u{09BC}"), "সিরিজ");
        assert_eq!(normalize("জ\u{09BC}"), "জ");
        assert_eq!(normalize("ফ\u{09BC}"), "ফ");
        assert_eq!(normalize("ক\u{09BC}"), "ক");
        assert_eq!(normalize("খ\u{09BC}"), "খ");
        assert_eq!(normalize("গ\u{09BC}"), "গ");
        assert_eq!(normalize("ব\u{09BC}"), "ব");
        assert_eq!(normalize("আমাজ\u{09BC}ন"), "আমাজন");
    }

    #[test]
    fn nukta_after_ya_phala_becomes_ya_phala() {
        assert_eq!(normalize("মধ\u{09CD}য়ে"), "মধ্যে");
        assert_eq!(normalize("মধ\u{09CD}\u{09AF}\u{09BC}ে"), "মধ্যে");
        assert_eq!(normalize("সাফল\u{09CD}য়ের"), "সাফল্যের");
    }

    #[test]
    fn old_khanda_ta_folds_and_real_conjuncts_stay() {
        assert_eq!(normalize("ত\u{09CD}\u{200D}"), "ৎ");
        assert_eq!(normalize("ভবিষ্যত\u{09CD}"), "ভবিষ্যৎ");
        assert_eq!(normalize("ভবিষ্যত\u{09CD} আছে"), "ভবিষ্যৎ আছে");
        assert_eq!(normalize("ত\u{09CD}"), "ত\u{09CD}");
        assert_eq!(normalize("ত্ত"), "ত্ত");
        assert_eq!(normalize("ত্ব"), "ত্ব");
        assert_eq!(normalize("ত্র"), "ত্র");
        assert_eq!(normalize("ত্ম"), "ত্ম");
        assert_eq!(normalize("ত্য"), "ত্য");
        assert_eq!(normalize("উত্থান"), "উত্থান");
        assert_eq!(normalize("উত্স"), "উৎস");
        assert_eq!(normalize("সাক্ষাত্কার"), "সাক্ষাৎকার");
        assert_eq!(normalize("চিকিত্সা"), "চিকিৎসা");
        assert_eq!(normalize("ম্ত্শো"), "ম্ত্শো");
        assert_eq!(normalize(&normalize("ভবিষ্যত\u{09CD}")), "ভবিষ্যৎ");
    }
}
