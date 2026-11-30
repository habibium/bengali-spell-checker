fn is_run(c: char) -> bool {
    c.is_ascii_digit() || matches!(c, '\u{0980}'..='\u{09FF}' | '\u{200C}' | '\u{200D}')
}

fn is_digit(c: char) -> bool {
    c.is_ascii_digit() || matches!(c, '\u{09E6}'..='\u{09EF}')
}

fn is_letter(c: char) -> bool {
    matches!(c, '\u{0985}'..='\u{09B9}' | '\u{09CE}' | '\u{09DC}'..='\u{09DF}' | '\u{09F0}' | '\u{09F1}')
}

fn push_word(words: &mut Vec<String>, current: &mut String, has_digit: bool, has_letter: bool) {
    if !has_digit && has_letter {
        words.push(std::mem::take(current));
    } else {
        current.clear();
    }
}

/// Bengali runs, using the same character classes as `src/tokenize.ts`.
pub fn tokenize(text: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut current = String::new();
    let mut has_digit = false;
    let mut has_letter = false;
    let mut in_run = false;

    for c in text.chars() {
        if is_run(c) {
            if !in_run {
                in_run = true;
                has_digit = false;
                has_letter = false;
            }
            has_digit |= is_digit(c);
            has_letter |= is_letter(c);
            current.push(c);
        } else if in_run {
            in_run = false;
            push_word(&mut words, &mut current, has_digit, has_letter);
        }
    }
    if in_run {
        push_word(&mut words, &mut current, has_digit, has_letter);
    }
    words
}

#[cfg(test)]
mod tests {
    use super::tokenize;

    #[test]
    fn skips_digit_runs_and_keeps_bishorgo() {
        assert_eq!(
            tokenize("আমি ১০টি পরিক্ষা"),
            vec!["আমি".to_string(), "পরিক্ষা".to_string()]
        );
        assert_eq!(tokenize("পেজঃ"), vec!["পেজঃ".to_string()]);
        assert!(tokenize("123").is_empty());
        assert!(tokenize("।").is_empty());
    }

    #[test]
    fn joiner_stays_inside_the_token() {
        assert_eq!(tokenize("কা\u{200D}জ"), vec!["কা\u{200D}জ".to_string()]);
    }
}
