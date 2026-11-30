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
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/bengali-spell-checker/dictionary");
    let aff_path = dir.join("bn_BD.aff");
    let dic_path = dir.join("bn_BD.dic");
    if !aff_path.is_file() || !dic_path.is_file() {
        eprintln!(
            "skipping built dictionary test: missing {} or {}. Run `pnpm --filter bengali-spell-checker build:dictionary`.",
            aff_path.display(),
            dic_path.display()
        );
        return;
    }
    let aff = std::fs::read_to_string(&aff_path).expect("aff");
    let dic = std::fs::read_to_string(&dic_path).expect("dic");
    let checker = SpellChecker::new(&aff, &dic).expect("built dictionary");
    for word in ACCEPT {
        assert!(checker.correct(word), "{word} should be accepted");
    }
    for word in REJECT {
        assert!(!checker.correct(word), "{word} should be rejected");
    }
}
