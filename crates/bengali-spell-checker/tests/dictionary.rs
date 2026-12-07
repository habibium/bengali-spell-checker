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
    assert!(checker.correct("জানুয়ারী"));
    checker.set_strict(true);
    assert!(!checker.correct("জানুয়ারী"));
    assert_eq!(checker.suggest("জানুয়ারী", 5), ["জানুয়ারি"]);
}
