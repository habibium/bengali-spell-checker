use std::time::Instant;

use bengali_spell_checker_android::{Checker, shared};

fn checker() -> &'static Checker {
    shared().expect("embedded dictionary")
}

fn misspelled(text: &str, strict: bool) -> Vec<String> {
    let units: Vec<u16> = text.encode_utf16().collect();
    checker()
        .check(text, strict)
        .into_iter()
        .filter(|span| span.misspelled)
        .map(|span| String::from_utf16(&units[span.start..span.end]).expect("utf-16"))
        .collect()
}

#[test]
fn offsets_count_utf16_units_after_emoji_and_english() {
    let text = "😀 Hello শুন্য, 👩‍💻 ঘর";
    let spans = checker().check(text, true);
    let ranges: Vec<_> = spans
        .iter()
        .map(|span| (span.start, span.end, span.misspelled))
        .collect();
    assert_eq!(ranges, vec![(9, 14, true), (22, 24, false)]);
}

#[test]
fn strict_mode_flags_a_variant_and_suggests_the_standard_form() {
    assert_eq!(misspelled("আরো", true), vec!["আরো"]);
    assert!(misspelled("আরো", false).is_empty());
    assert_eq!(checker().suggest("আরো", 5, true)[0], "আরও");
    assert!(checker().suggest("আরো", 5, false).is_empty());
}

#[test]
fn suggestions_respect_the_limit() {
    let words = checker().suggest("শুন্য", 3, true);
    assert_eq!(words[0], "শূন্য");
    assert!(words.len() <= 3);
    assert!(checker().suggest("শুন্য", 0, true).is_empty());
}

#[test]
fn a_long_run_gets_no_suggestions() {
    let word = "ক".repeat(10_000);
    assert_eq!(misspelled(&word, true).len(), 1);
    let start = Instant::now();
    assert!(checker().suggest(&word, 5, true).is_empty());
    assert!(start.elapsed().as_millis() < 100);
}

#[test]
fn removing_a_personal_word_restores_the_dictionary_answer() {
    // The checker is shared by every test here, so these words appear in no other one.
    let checker = checker();
    checker.set_personal_words("বনস্পেলার\nরপ্তানী বাংলা");
    assert!(misspelled("বনস্পেলার রপ্তানী বাংলা", true).is_empty());
    checker.set_personal_words("");
    assert_eq!(
        misspelled("বনস্পেলার রপ্তানী বাংলা", true),
        vec!["বনস্পেলার", "রপ্তানী"]
    );
    assert_eq!(misspelled("রপ্তানী বাংলা", false), Vec::<String>::new());
}

#[test]
fn concurrent_readers_agree() {
    let expected = misspelled("আমি শুন্য ঘরে আরো ভাত খাই", true);
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                for _ in 0..20 {
                    assert_eq!(misspelled("আমি শুন্য ঘরে আরো ভাত খাই", true), expected);
                }
            });
        }
    });
}
