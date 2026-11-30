/// One word from the input.
///
/// `start` and `end` are byte offsets. `start_utf16` and `end_utf16` count UTF-16 code units.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Token {
    pub word: String,
    pub start: usize,
    pub end: usize,
    pub start_utf16: usize,
    pub end_utf16: usize,
}

// U+09F2–U+09FE are signs, so they split words. U+09F0, U+09F1, and U+09FF stay in the run.
fn is_run(c: char) -> bool {
    c.is_ascii_digit()
        || c == '\u{09FF}'
        || c == '\u{200C}'
        || c == '\u{200D}'
        || ('\u{0980}'..='\u{09F1}').contains(&c)
}

fn is_digit(c: char) -> bool {
    c.is_ascii_digit() || ('\u{09E6}'..='\u{09EF}').contains(&c)
}

fn is_letter(c: char) -> bool {
    matches!(
        c,
        '\u{0985}'..='\u{09B9}' | '\u{09CE}' | '\u{09DC}'..='\u{09DF}' | '\u{09F0}' | '\u{09F1}'
    )
}

/// Bengali words, skipping a run that contains a digit or no letter.
pub fn tokenize(text: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut utf16 = 0usize;
    let mut chars = text.char_indices().peekable();
    while let Some((start, ch)) = chars.next() {
        if !is_run(ch) {
            utf16 += ch.len_utf16();
            continue;
        }
        let start_utf16 = utf16;
        let mut end = start + ch.len_utf8();
        let mut end_utf16 = utf16 + ch.len_utf16();
        let mut has_digit = is_digit(ch);
        let mut has_letter = is_letter(ch);
        while let Some(&(byte, next)) = chars.peek() {
            if !is_run(next) {
                break;
            }
            chars.next();
            end = byte + next.len_utf8();
            end_utf16 += next.len_utf16();
            has_digit |= is_digit(next);
            has_letter |= is_letter(next);
        }
        utf16 = end_utf16;
        if has_digit || !has_letter {
            continue;
        }
        tokens.push(Token {
            word: text[start..end].to_string(),
            start,
            end,
            start_utf16,
            end_utf16,
        });
    }
    tokens
}

#[cfg(test)]
mod tests {
    use super::{Token, tokenize};

    fn assert_offsets(text: &str, token: &Token) {
        assert_eq!(&text[token.start..token.end], token.word.as_str());
        let units: Vec<u16> = text.encode_utf16().collect();
        let from_utf16 =
            String::from_utf16(&units[token.start_utf16..token.end_utf16]).expect("utf-16");
        assert_eq!(from_utf16, token.word);
        assert_eq!(token.end - token.start, token.word.len());
        assert_eq!(
            token.end_utf16 - token.start_utf16,
            token.word.encode_utf16().count()
        );
    }

    #[test]
    fn splits_on_punctuation_and_keeps_offsets() {
        let text = "আমি ভাত খাই। Hello, তুমি?";
        let tokens = tokenize(text);
        assert_eq!(
            tokens
                .iter()
                .map(|token| token.word.as_str())
                .collect::<Vec<_>>(),
            vec!["আমি", "ভাত", "খাই", "তুমি"]
        );
        for token in &tokens {
            assert_offsets(text, token);
        }
    }

    #[test]
    fn keeps_joiners_inside_words_and_skips_numbers() {
        let zwj_word = "র\u{200D}\u{09CD}যাব";
        let text = format!("{zwj_word} ১০টি 5টা ২০২৬ সাল");
        let tokens = tokenize(&text);
        assert_eq!(
            tokens
                .iter()
                .map(|token| token.word.as_str())
                .collect::<Vec<_>>(),
            vec![zwj_word, "সাল"]
        );
        assert!(tokens[0].word.contains('\u{200D}'));
        for token in &tokens {
            assert_offsets(&text, token);
        }
    }

    #[test]
    fn signs_split_words_and_utf16_offsets_count_the_surrogate() {
        let ya = "হয়";
        let text = format!("\u{1F600}{ya}\u{09F7}সে\u{09F2}ক\u{09FE}গ\u{09F0}\u{09F1}\u{09FF}");
        let last = "গ\u{09F0}\u{09F1}\u{09FF}";
        let tokens = tokenize(&text);
        assert_eq!(
            tokens
                .iter()
                .map(|token| token.word.as_str())
                .collect::<Vec<_>>(),
            vec![ya, "সে", "ক", last]
        );
        assert_eq!(tokens[0].start_utf16, 2);
        assert_eq!(tokens[0].start, "\u{1F600}".len());
        assert!(!tokens.iter().any(|token| token.word.contains('\u{09F7}')));
        assert!(!tokens.iter().any(|token| token.word.contains('\u{09F2}')));
        assert!(!tokens.iter().any(|token| token.word.contains('\u{09FE}')));
        for token in &tokens {
            assert_offsets(&text, token);
        }
    }
}
