use std::collections::HashSet;
use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::time::Instant;

use crate::paths::{self, Paths, Result};
use crate::tokenize::tokenize;

/// `createSpellChecker.suggest` is called with limit 10 in `eval/run.ts`.
pub const SUGGEST_LIMIT: usize = 10;
/// Repeated checks of the formal word list, same as `eval/run.ts`.
pub const CHECK_REPEATS: u32 = 200;

pub trait Engine {
    fn correct(&self, word: &str) -> bool;
    fn suggest(&self, word: &str, limit: usize) -> Vec<String>;
}

pub struct Inputs {
    pub pairs: Vec<(String, String)>,
    pub formal: Vec<String>,
    pub informal: Vec<String>,
}

pub struct EvalReport {
    pub pairs: usize,
    pub correct_accepted: usize,
    pub caught: usize,
    pub top1: usize,
    pub top5: usize,
    pub suggest_ms: Vec<f64>,
    pub formal_words: usize,
    pub formal_fp: Vec<String>,
    pub informal_words: usize,
    pub informal_fp: Vec<String>,
    pub check_us: f64,
    pub rejected_correct: Vec<String>,
    pub accepted_misspelling: Vec<String>,
}

pub struct DecisionLog {
    file: BufWriter<File>,
}

impl DecisionLog {
    pub fn create(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent)?;
        }
        Ok(Self {
            file: BufWriter::new(File::create(path)?),
        })
    }

    fn text(&mut self, set: &str, word: &str, ok: bool) -> Result<()> {
        writeln!(self.file, "T\t{set}\t{word}\t{}", u8::from(ok))?;
        Ok(())
    }

    fn pair(
        &mut self,
        wrong: &str,
        right: &str,
        wrong_ok: bool,
        right_ok: bool,
        suggestions: &[String],
    ) -> Result<()> {
        write!(
            self.file,
            "P\t{wrong}\t{right}\t{}\t{}",
            u8::from(wrong_ok),
            u8::from(right_ok)
        )?;
        for suggestion in suggestions {
            write!(self.file, "\t{suggestion}")?;
        }
        writeln!(self.file)?;
        Ok(())
    }

    pub fn finish(mut self) -> Result<()> {
        self.file.flush()?;
        Ok(())
    }
}

pub fn load_inputs(paths: &Paths) -> Result<Inputs> {
    let pairs = read_pairs(&paths::read(&paths.pairs())?);
    let formal = prose_words(&paths::read(&paths.formal())?);
    let informal = prose_words(&paths::read(&paths.informal())?);
    if pairs.is_empty() || formal.is_empty() || informal.is_empty() {
        return Err("eval inputs produced no pairs or no tokens".into());
    }
    Ok(Inputs {
        pairs,
        formal,
        informal,
    })
}

pub fn evaluate<E: Engine>(
    engine: &E,
    inputs: &Inputs,
    mut log: Option<&mut DecisionLog>,
) -> Result<EvalReport> {
    let mut formal_fp = Vec::new();
    for word in &inputs.formal {
        let ok = engine.correct(word);
        if !ok {
            formal_fp.push(word.clone());
        }
        if let Some(file) = log.as_deref_mut() {
            file.text("formal", word, ok)?;
        }
    }
    let mut informal_fp = Vec::new();
    for word in &inputs.informal {
        let ok = engine.correct(word);
        if !ok {
            informal_fp.push(word.clone());
        }
        if let Some(file) = log.as_deref_mut() {
            file.text("informal", word, ok)?;
        }
    }

    let mut correct_accepted = 0usize;
    let mut caught = 0usize;
    let mut top1 = 0usize;
    let mut top5 = 0usize;
    let mut suggest_ms = Vec::new();
    let mut rejected_correct = Vec::new();
    let mut accepted_misspelling = Vec::new();

    for (wrong, right) in &inputs.pairs {
        let right_ok = engine.correct(right);
        if right_ok {
            correct_accepted += 1;
        } else {
            rejected_correct.push(right.clone());
        }
        let wrong_ok = engine.correct(wrong);
        let suggestions;
        if wrong_ok {
            accepted_misspelling.push(wrong.clone());
            suggestions = Vec::new();
        } else {
            caught += 1;
            let started = Instant::now();
            suggestions = engine.suggest(wrong, SUGGEST_LIMIT);
            let elapsed_ms = started.elapsed().as_secs_f64() * 1_000.0;
            suggest_ms.push(elapsed_ms);
            let target = crate::normalize::normalize(right);
            if suggestions.first().is_some_and(|s| s == &target) {
                top1 += 1;
            }
            if suggestions.iter().take(5).any(|s| s == &target) {
                top5 += 1;
            }
            if caught.is_multiple_of(25) {
                eprintln!("suggest {caught} last_ms {elapsed_ms:.1}");
            }
        }
        if let Some(file) = log.as_deref_mut() {
            file.pair(wrong, right, wrong_ok, right_ok, &suggestions)?;
        }
    }

    let check_us = check_micros(engine, &inputs.formal);
    Ok(EvalReport {
        pairs: inputs.pairs.len(),
        correct_accepted,
        caught,
        top1,
        top5,
        suggest_ms,
        formal_words: inputs.formal.len(),
        formal_fp,
        informal_words: inputs.informal.len(),
        informal_fp,
        check_us,
        rejected_correct,
        accepted_misspelling,
    })
}

pub fn check_micros<E: Engine>(engine: &E, words: &[String]) -> f64 {
    let mut accepted = 0u64;
    let started = Instant::now();
    for _ in 0..CHECK_REPEATS {
        for word in words {
            if engine.correct(std::hint::black_box(word)) {
                accepted += 1;
            }
        }
    }
    std::hint::black_box(accepted);
    let ops = f64::from(CHECK_REPEATS) * words.len() as f64;
    started.elapsed().as_secs_f64() * 1e6 / ops
}

pub fn print_report(report: &EvalReport) {
    println!("pairs {}", report.pairs);
    println!("correct_accepted {}", report.correct_accepted);
    println!("caught {}", report.caught);
    println!("top1 {}", report.top1);
    println!("top5 {}", report.top5);
    println!("suggest_n {}", report.suggest_ms.len());
    let mut timings = report.suggest_ms.clone();
    timings.sort_by(f64::total_cmp);
    if timings.is_empty() {
        println!("suggest_median_ms na");
        println!("suggest_p95_ms na");
    } else {
        println!("suggest_median_ms {:.6}", percentile(&timings, 0.5));
        println!("suggest_p95_ms {:.6}", percentile(&timings, 0.95));
    }
    println!("check_us {:.6}", report.check_us);
    println!("check_repeats {CHECK_REPEATS}");
    println!("suggest_limit {SUGGEST_LIMIT}");
    println!("formal_words {}", report.formal_words);
    println!("formal_fp {}", report.formal_fp.len());
    println!("formal_fp_list {}", unique_words(&report.formal_fp));
    println!("informal_words {}", report.informal_words);
    println!("informal_fp {}", report.informal_fp.len());
    println!("informal_fp_list {}", unique_words(&report.informal_fp));
    println!("rejected_correct {}", report.rejected_correct.len());
    println!(
        "rejected_correct_list {}",
        report.rejected_correct.join(" ")
    );
    println!("accepted_misspelling {}", report.accepted_misspelling.len());
    println!(
        "accepted_misspelling_list {}",
        report.accepted_misspelling.join(" ")
    );
}

fn unique_words(words: &[String]) -> String {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for word in words {
        if seen.insert(word.as_str()) {
            out.push(word.as_str());
        }
    }
    out.join(" ")
}

/// Same index as `eval/run.ts`: `sorted[min(len - 1, floor(len * p))]`.
fn percentile(sorted: &[f64], p: f64) -> f64 {
    let idx = (sorted.len() as f64 * p).floor() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

fn read_pairs(text: &str) -> Vec<(String, String)> {
    let mut seen = HashSet::new();
    let mut pairs = Vec::new();
    for line in text.split('\n') {
        let Some((wrong, right)) = line.split_once(" - ") else {
            continue;
        };
        let wrong = wrong.trim();
        let right = right.trim();
        if wrong.is_empty() || right.is_empty() || wrong.contains(' ') || right.contains(' ') {
            continue;
        }
        if seen.insert(format!("{wrong}\t{right}")) {
            pairs.push((wrong.to_string(), right.to_string()));
        }
    }
    pairs
}

fn prose_words(text: &str) -> Vec<String> {
    let body = text
        .split('\n')
        .filter(|line| !line.trim().is_empty() && !line.starts_with('#'))
        .collect::<Vec<_>>()
        .join("\n");
    tokenize(&body)
}

#[cfg(test)]
mod tests {
    use super::{percentile, prose_words, read_pairs};

    #[test]
    fn pairs_skip_phrases_and_keep_the_first_duplicate() {
        let pairs = read_pairs("a - b\nক - খ খ\na - b\nno separator\n");
        assert_eq!(pairs, vec![("a".to_string(), "b".to_string())]);
    }

    #[test]
    fn prose_skips_comments_and_blank_lines() {
        assert_eq!(
            prose_words("# comment\n\nআমি যাই।\n"),
            vec!["আমি".to_string(), "যাই".to_string()]
        );
    }

    #[test]
    fn percentile_matches_the_eval_script() {
        let values = [0.0, 10.0, 20.0, 30.0];
        assert_eq!(percentile(&values, 0.5), 20.0);
        assert_eq!(percentile(&values, 0.95), 30.0);
    }
}
