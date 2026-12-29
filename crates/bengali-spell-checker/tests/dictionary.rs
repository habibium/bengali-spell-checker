use std::path::PathBuf;

use bengali_spell_checker::SpellChecker;

const ACCEPT: &[&str] = &[
    "সাইটে",
    "সাইটের",
    "অয়েলগুলোর",
    "বইগুলোতে",
    "অয়েলের",
    "ফোনটাতে",
    "খেলাগুলোতে",
    "ছেলেগুলোকে",
    "চিকিৎসকরা",
    "শ্রমিকরা",
    "গবেষকরা",
    "সাংবাদিকরা",
    "বিশ্লেষকরা",
    "নেতাকর্মীদের",
    "করবো",
    "করব",
    "খুলবো",
    "দিবো",
    "দিব",
    "যাবো",
    "খাবো",
    "অফিসিয়াল",
    "র্যাংকিং",
    "ডেটাশিট",
    "শিটের",
    "ফেসবুকে",
];

const REJECT: &[&str] = &["সাইটর", "অয়েলর", "সাইটএর", "সাংবাদিকর", "করবেো"];

#[test]
fn built_dictionary_accepts_and_rejects_the_same_words() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("dictionary");
    let aff = std::fs::read_to_string(dir.join("bn_BD.aff")).expect("aff");
    let dic = std::fs::read_to_string(dir.join("bn_BD.dic")).expect("dic");
    let checker = SpellChecker::new(&aff, &dic).expect("built dictionary");
    for word in ACCEPT {
        assert!(checker.correct(word), "{word} should be accepted");
    }
    for word in REJECT {
        assert!(!checker.correct(word), "{word} should be rejected");
    }
}

fn read(dir: &std::path::Path, name: &str) -> String {
    std::fs::read_to_string(dir.join(name)).expect(name)
}

// Misspellings the source dictionary accepted through a junk entry or an over-general affix rule.
const REJECT_BOTH_MODES: &[&str] = &[
    "জাপানী",
    "পার্টী",
    "উসমানী",
    "পর্য্যন্ত",
    "বিষদ",
    "অন্তঃসত্তা",
    "বন্দোপাধ্যায়",
    "কম্পানির",
    "গনিত",
    "আরোও",
    "আফগানিস্থান",
    "কর্ণেল",
    "প্রমূখ",
    "গোা",
    "ভিেস",
    "সিরাজদেৌল্লাহ",
];
// Variants non-strict mode keeps and strict mode flags.
const VARIANTS: &[&str] = &["খ্রিস্টান", "খ্রিস্টপূর্ব", "উদঘাটন", "চক্রবর্ত্তী", "রপ্তানী", "আরো"];
const STANDARD: &[&str] = &[
    "জাপানি",
    "জ্ঞানী",
    "দেয়াল",
    "দেয়ালে",
    "দেয়ালের",
    "অনুবাদক",
    "বিদআত",
    "শব্দরূপ",
    "শব্দরূপের",
    "সেটুকু",
    "ডকস",
    "ভিএস",
    "খ্রিষ্টান",
];

#[test]
fn built_dictionary_flags_the_fixed_misspellings() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("dictionary");
    let mut checker = SpellChecker::new(&read(&dir, "bn_BD.aff"), &read(&dir, "bn_BD.dic"))
        .expect("built dictionary")
        .with_variants(&read(&dir, "bn_BD.variants"))
        .with_names(&read(&dir, "bn_BD.names"))
        .with_removals(&read(&dir, "bn_BD.removals"));
    for strict in [false, true] {
        checker.set_strict(strict);
        for word in REJECT_BOTH_MODES {
            assert!(!checker.correct(word), "{word} accepted, strict {strict}");
        }
        for word in STANDARD {
            assert!(checker.correct(word), "{word} rejected, strict {strict}");
        }
        for word in VARIANTS {
            assert_eq!(checker.correct(word), !strict, "{word}, strict {strict}");
        }
    }
    assert_eq!(
        checker.suggest("খ্রিস্টান", 3).first().map(String::as_str),
        Some("খ্রিষ্টান")
    );
}

#[cfg(feature = "embedded-dictionary")]
#[test]
fn embedded_dictionary_loads_every_table() {
    let mut checker = SpellChecker::embedded().expect("embedded dictionary");
    for word in ACCEPT {
        assert!(checker.correct(word), "{word} should be accepted");
    }
    for word in REJECT {
        assert!(!checker.correct(word), "{word} should be rejected");
    }
    assert_eq!(
        checker.suggest("বাংলাদেস", 5).first().map(String::as_str),
        Some("বাংলাদেশ")
    );
    assert!(!checker.correct("জানুয়ারী"));
    checker.set_strict(false);
    assert!(checker.correct("জানুয়ারী"));
    checker.set_strict(true);
    assert!(!checker.correct("জানুয়ারী"));
    assert_eq!(checker.suggest("জানুয়ারী", 5), ["জানুয়ারি"]);
}

#[test]
fn the_right_fix_comes_first_for_everyday_typos() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("dictionary");
    let checker = SpellChecker::new(&read(&dir, "bn_BD.aff"), &read(&dir, "bn_BD.dic"))
        .expect("built dictionary")
        .with_frequencies(&read(&dir, "bn_BD.freq"))
        .with_variants(&read(&dir, "bn_BD.variants"))
        .with_names(&read(&dir, "bn_BD.names"));
    for (typo, fix) in [
        ("পাএি", "পাত্রী"),
        ("ছাএী", "ছাত্রী"),
        ("মাএ", "মাত্র"),
        ("মুর্খ", "মূর্খ"),
        ("আসকে", "আজকে"),
        ("নোয়াখালি", "নোয়াখালী"),
    ] {
        let first = checker.suggest(typo, 3).into_iter().next();
        assert_eq!(first.as_deref(), Some(fix), "{typo}");
    }
}

#[cfg(feature = "embedded-dictionary")]
#[test]
fn everyday_words_are_accepted() {
    let checker = SpellChecker::embedded().expect("embedded dictionary");
    for word in
        "চায়ের চায়ে ঘিয়ের ঝিয়ের বৌয়ের ভাইয়েরা উনার উনাকে নানুর পেটব্যথা চিঁড়া কাঁপিয়ে শোয়ের ড্রয়ের একষট্টি ছাপ্পান্ন যতিচিহ্ন স্বরচিহ্ন সমাসবদ্ধ গরীয়সী ছাদবাগান"
            .split(' ')
    {
        assert!(checker.correct(word), "{word}");
    }
}

#[cfg(feature = "embedded-dictionary")]
#[test]
fn words_spelled_by_ear_find_the_right_word() {
    let checker = SpellChecker::embedded().expect("embedded dictionary");
    // The number is the lowest place the right word may take.
    for (wrong, right, lowest) in [
        ("বিসশবাসি", "বিশ্বাসী", 1),
        ("বিসশবাসি", "বিশ্ববাসী", 2),
        ("বিশশোবাসি", "বিশ্ববাসী", 3),
        ("সাদিনতা", "স্বাধীনতা", 1),
        ("পরিকসা", "পরীক্ষা", 1),
        ("শিকখক", "শিক্ষক", 1),
        ("জিগগাসা", "জিজ্ঞাসা", 1),
        ("গুরুততো", "গুরুত্ব", 1),
        ("গনতোনতরো", "গণতন্ত্র", 1),
        ("প্রিথিবি", "পৃথিবী", 1),
        ("সাসতো", "স্বাস্থ্য", 5),
        // A doubled letter at the start is two syllables, not a missing হসন্ত.
        ("শশুর", "শ্বশুর", 1),
    ] {
        let suggestions = checker.suggest(wrong, 5);
        assert!(
            suggestions.iter().take(lowest).any(|word| word == right),
            "{wrong}: {suggestions:?}"
        );
    }
}
