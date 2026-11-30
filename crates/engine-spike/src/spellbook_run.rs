use std::path::PathBuf;
use std::time::Instant;

use spellbook::Dictionary;

use crate::eval::{self, DecisionLog, Engine};
use crate::forms::{self, FORM_SAMPLE, FORM_SAMPLE_SEED};
use crate::meminfo::mem;
use crate::normalize::normalize;
use crate::paths::{self, Paths, Result};

// Directives spellbook 0.4.2 actually parses. Anything else is skipped with no error.
const PARSED: &[&str] = &[
    "FLAG",
    "FORBIDDENWORD",
    "CIRCUMFIX",
    "KEEPCASE",
    "NEEDAFFIX",
    "NOSUGGEST",
    "SUBSTANDARD",
    "WARN",
    "COMPOUNDFLAG",
    "COMPOUNDBEGIN",
    "COMPOUNDMIDDLE",
    "COMPOUNDEND",
    "ONLYINCOMPOUND",
    "COMPOUNDPERMITFLAG",
    "COMPOUNDFORBIDFLAG",
    "COMPOUNDROOT",
    "FORCEUCASE",
    "COMPLEXPREFIXES",
    "FULLSTRIP",
    "CHECKSHARPS",
    "FORBIDWARN",
    "COMPOUNDMORESUFFIXES",
    "CHECKCOMPOUNDDUP",
    "CHECKCOMPOUNDREP",
    "CHECKCOMPOUNDCASE",
    "CHECKCOMPOUNDTRIPLE",
    "SIMPLIFIEDTRIPLE",
    "SYLLABLENUM",
    "ONLYMAXDIFF",
    "NOSPLITSUGS",
    "SUGSWITHDOTS",
    "COMPOUNDMIN",
    "COMPOUNDWORDMAX",
    "MAXCPDSUGS",
    "MAXNGRAMSUGS",
    "MAXDIFF",
    "IGNORE",
    "KEY",
    "TRY",
    "LANG",
    "REP",
    "ICONV",
    "OCONV",
    "BREAK",
    "COMPOUNDSYLLABLE",
    "AF",
    "PFX",
    "SFX",
    "COMPOUNDRULE",
    "CHECKCOMPOUNDPATTERN",
    "MAP",
];

struct SpellbookEngine {
    dict: Dictionary,
    ngram: bool,
}

impl Engine for SpellbookEngine {
    fn correct(&self, word: &str) -> bool {
        self.dict.check(&normalize(word))
    }

    fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        let word = normalize(word);
        let mut out = Vec::new();
        if self.ngram {
            self.dict.suggest(&word, &mut out);
        } else {
            self.dict
                .suggester()
                .with_ngram_suggestions(false)
                .suggest(&word, &mut out);
        }
        if out.len() > limit {
            out.truncate(limit);
        }
        out.into_iter().map(|word| normalize(&word)).collect()
    }
}

pub fn run(decisions: Option<PathBuf>) -> Result<()> {
    println!("engine spellbook");
    println!("spellbook_version 0.4.2");
    let ngram = std::env::var("SPELLBOOK_NGRAM").ok().as_deref() != Some("0");
    println!("ngram {}", u8::from(ngram));
    let paths = Paths::new();
    let inputs = eval::load_inputs(&paths)?;
    let baseline = mem();
    let read_started = Instant::now();
    let aff = paths::read(&paths.aff())?;
    let dic = paths::read(&paths.dic())?;
    let file_read_s = read_started.elapsed().as_secs_f64();
    print_aff(&aff);
    let started = Instant::now();
    let dict = Dictionary::new(&aff, &dic).map_err(|err| format!("spellbook: {err}"))?;
    let load_s = started.elapsed().as_secs_f64();
    drop(aff);
    drop(dic);
    let after = mem();
    println!("file_read_s {file_read_s:.6}");
    println!("load_s {load_s:.6}");
    println!("load_includes_file_read 0");
    println!("rss_baseline {}", baseline.rss);
    println!("rss_after_load {}", after.rss);
    println!("rss_delta {}", after.rss.saturating_sub(baseline.rss));
    println!("hwm {}", after.hwm);

    let engine = SpellbookEngine { dict, ngram };
    let mut log = decisions.as_deref().map(DecisionLog::create).transpose()?;
    let report = eval::evaluate(&engine, &inputs, log.as_mut())?;
    if let Some(log) = log {
        log.finish()?;
    }
    eval::print_report(&report);

    let forms = paths.forms();
    if !forms.exists() {
        return Err(format!("missing {}, run dump:forms", forms.display()).into());
    }
    println!("form_sample_seed {FORM_SAMPLE_SEED:#x}");
    println!("form_sample_size {FORM_SAMPLE}");
    let scanned = forms::acceptance(&forms, |word| engine.correct(word))?;
    println!(
        "forms_projected_full_s {:.3}",
        scanned.projected_full_seconds
    );
    forms::print_scan("forms_sample", &scanned.sample);
    if let Some(full) = &scanned.full {
        forms::print_scan("forms_all", full);
    } else if scanned.sample.checked == scanned.sample.population {
        println!("forms_all_same_as_sample 1");
    } else {
        println!("forms_all_skipped 1");
    }
    Ok(())
}

fn print_aff(aff: &str) {
    let mut counts: Vec<(&str, usize)> = Vec::new();
    let mut extra_affix_fields = 0usize;
    for line in aff.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut fields = line.split_whitespace();
        let Some(cmd) = fields.next() else { continue };
        if !cmd.bytes().all(|b| b.is_ascii_uppercase()) {
            continue;
        }
        if let Some(slot) = counts.iter_mut().find(|(name, _)| *name == cmd) {
            slot.1 += 1;
        } else {
            counts.push((cmd, 1));
        }
        let field_count = 1 + fields.count();
        if (cmd == "PFX" || cmd == "SFX") && field_count > 5 {
            extra_affix_fields += 1;
        }
    }
    for (cmd, n) in &counts {
        println!("aff_directive {cmd} {n}");
        if !PARSED.contains(cmd) {
            println!("aff_ignored {cmd}");
        }
    }
    println!("affix_lines_with_extra_fields {extra_affix_fields}");
    for line in aff.lines() {
        let line = line.trim();
        if line.starts_with("MAP ") || line == "MAP" {
            println!("map_line {line}");
        }
    }
}
