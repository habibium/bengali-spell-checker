use crate::normalize::normalize;

pub fn parse_reps(aff: &str) -> Vec<(String, String)> {
    let mut reps = Vec::new();
    for line in aff.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        if parts.next() != Some("REP") {
            continue;
        }
        let Some(from) = parts.next() else { continue };
        let Some(to) = parts.next() else { continue };
        let from = normalize(from);
        let to = normalize(to);
        if from.is_empty() || from == to {
            continue;
        }
        reps.push((from, to));
    }
    reps
}

/// One substitution per match site. Rules are not chained.
pub fn rep_candidates(word: &str, reps: &[(String, String)]) -> Vec<String> {
    let mut out = Vec::new();
    for (from, to) in reps {
        let mut start = 0;
        while start < word.len() {
            let Some(rel) = word[start..].find(from) else {
                break;
            };
            let at = start + rel;
            let mut candidate = String::with_capacity(word.len() - from.len() + to.len());
            candidate.push_str(&word[..at]);
            candidate.push_str(to);
            candidate.push_str(&word[at + from.len()..]);
            out.push(candidate);
            let step = word[at..].chars().next().map_or(1, char::len_utf8);
            start = at + step;
        }
    }
    out
}

pub fn char_distance(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    if a.is_empty() {
        return b.len();
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut curr = vec![0; b.len() + 1];
    for (i, ca) in a.iter().enumerate() {
        curr[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let substitute = prev[j] + usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(substitute);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[b.len()]
}

#[cfg(test)]
mod tests {
    use super::{char_distance, rep_candidates};

    #[test]
    fn one_substitution_per_site() {
        let reps = vec![("ই".to_string(), "ঈ".to_string())];
        let mut got = rep_candidates("ইই", &reps);
        got.sort();
        assert_eq!(got, vec!["ইঈ".to_string(), "ঈই".to_string()]);
    }

    #[test]
    fn nukta_counts_as_a_character() {
        assert_eq!(char_distance("য", "য\u{09BC}"), 1);
        assert_eq!(char_distance("অ", "অ"), 0);
    }
}
