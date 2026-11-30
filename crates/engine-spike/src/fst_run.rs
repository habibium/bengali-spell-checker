use std::cell::Cell;
use std::cmp::Ordering;
use std::fs::File;
use std::io::{BufRead, BufReader, BufWriter};
use std::path::{Path, PathBuf};
use std::time::Instant;

use fst::automaton::Levenshtein;
use fst::{IntoStreamer, Set, SetBuilder, Streamer};
use memmap2::Mmap;

use crate::eval::{self, DecisionLog, Engine};
use crate::forms::{self, FORM_SAMPLE, FORM_SAMPLE_SEED};
use crate::meminfo::mem;
use crate::normalize::normalize;
use crate::paths::{self, Paths, Result};
use crate::reps::{char_distance, parse_reps, rep_candidates};

struct FstEngine<D> {
    set: Set<D>,
    reps: Vec<(String, String)>,
    lev1_errors: Cell<u64>,
    lev2_errors: Cell<u64>,
    lev2_runs: Cell<u64>,
}

impl<D: AsRef<[u8]>> FstEngine<D> {
    fn new(set: Set<D>, aff: &str) -> Self {
        Self {
            set,
            reps: parse_reps(aff),
            lev1_errors: Cell::new(0),
            lev2_errors: Cell::new(0),
            lev2_runs: Cell::new(0),
        }
    }

    fn note_lev_error(&self, distance: u32) {
        let slot = if distance == 1 {
            &self.lev1_errors
        } else {
            &self.lev2_errors
        };
        slot.set(slot.get() + 1);
    }

    /// Distance-1 hits are already in byte order, so the first `limit` are the top of that tier.
    /// fst 0.4.7's Levenshtein DFA keeps one UTF-8 lead byte, so only the query's last Bengali character matches.
    fn fill_lev(&self, word: &str, distance: u32, limit: usize, out: &mut Vec<String>) {
        if out.len() >= limit {
            return;
        }
        let lev = match Levenshtein::new(word, distance) {
            Ok(lev) => lev,
            Err(_) => {
                self.note_lev_error(distance);
                return;
            }
        };
        let mut stream = self.set.search(&lev).into_stream();
        while let Some(key) = stream.next() {
            let Ok(candidate) = std::str::from_utf8(key) else {
                continue;
            };
            if candidate == word || out.iter().any(|have| have == candidate) {
                continue;
            }
            out.push(candidate.to_string());
            if out.len() == limit {
                break;
            }
        }
    }
}

impl<D: AsRef<[u8]>> Engine for FstEngine<D> {
    fn correct(&self, word: &str) -> bool {
        self.set.contains(normalize(word).as_bytes())
    }

    fn suggest(&self, word: &str, limit: usize) -> Vec<String> {
        if limit == 0 {
            return Vec::new();
        }
        let word = normalize(word);
        let mut hits = Vec::new();
        for candidate in rep_candidates(&word, &self.reps) {
            if candidate == word || hits.iter().any(|(_, have)| have == &candidate) {
                continue;
            }
            if !self.set.contains(candidate.as_bytes()) {
                continue;
            }
            let distance = char_distance(&word, &candidate);
            hits.push((distance, candidate));
        }
        hits.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
        let mut out = Vec::with_capacity(limit);
        for (_, candidate) in hits {
            out.push(candidate);
            if out.len() == limit {
                return out;
            }
        }
        self.fill_lev(&word, 1, limit, &mut out);
        if out.len() < limit {
            self.lev2_runs.set(self.lev2_runs.get() + 1);
            self.fill_lev(&word, 2, limit, &mut out);
        }
        out
    }
}

struct Coverage {
    caught: usize,
    in_set: usize,
    within_1: usize,
    within_2: usize,
    by_rep: usize,
}

fn coverage(engine: &FstEngine<Vec<u8>>, inputs: &eval::Inputs) -> Coverage {
    let mut stats = Coverage {
        caught: 0,
        in_set: 0,
        within_1: 0,
        within_2: 0,
        by_rep: 0,
    };
    for (wrong, right) in &inputs.pairs {
        if engine.correct(wrong) {
            continue;
        }
        stats.caught += 1;
        let wrong_n = normalize(wrong);
        let right_n = normalize(right);
        if !engine.set.contains(right_n.as_bytes()) {
            continue;
        }
        stats.in_set += 1;
        let distance = char_distance(&wrong_n, &right_n);
        if distance <= 1 {
            stats.within_1 += 1;
        }
        if distance <= 2 {
            stats.within_2 += 1;
        }
        if rep_candidates(&wrong_n, &engine.reps)
            .iter()
            .any(|candidate| candidate == &right_n)
        {
            stats.by_rep += 1;
        }
    }
    stats
}

pub fn build() -> Result<()> {
    println!("engine fst-build");
    println!("fst_version 0.4.7");
    let paths = Paths::new();
    let forms = paths.forms();
    if !forms.exists() {
        return Err(format!("missing {}, run dump:forms", forms.display()).into());
    }
    let fst_path = paths.fst();
    let partial = fst_path.with_file_name("forms.fst.partial");
    let baseline = mem();
    let started = Instant::now();
    let built = write_fst(&forms, &partial);
    if built.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    let (inserted, duplicates) = built?;
    std::fs::rename(&partial, &fst_path)?;
    let build_s = started.elapsed().as_secs_f64();
    let after = mem();
    let raw = file_len(&fst_path)?;
    println!("forms_inserted {inserted}");
    println!("forms_duplicate {duplicates}");
    println!("build_s {build_s:.6}");
    println!("fst_bytes {raw}");
    println!("forms_txt_bytes {}", file_len(&forms)?);
    println!("rss_baseline {}", baseline.rss);
    println!("rss_after_build {}", after.rss);
    println!("hwm {}", after.hwm);

    let compress_started = Instant::now();
    run(
        "zstd",
        &[
            "-19",
            "-T2",
            "-f",
            "-o",
            paths
                .fst_zst()
                .to_str()
                .ok_or("fst zst path is not utf-8")?,
            fst_path.to_str().ok_or("fst path is not utf-8")?,
        ],
    )?;
    run(
        "zstd",
        &[
            "-19",
            "-T2",
            "-f",
            "-o",
            paths
                .forms_zst()
                .to_str()
                .ok_or("forms zst path is not utf-8")?,
            forms.to_str().ok_or("forms path is not utf-8")?,
        ],
    )?;
    run(
        "xz",
        &[
            "-9",
            "-T2",
            "-f",
            "-k",
            fst_path.to_str().ok_or("fst path is not utf-8")?,
        ],
    )?;
    run(
        "xz",
        &[
            "-9",
            "-T2",
            "-f",
            "-k",
            forms.to_str().ok_or("forms path is not utf-8")?,
        ],
    )?;
    println!("compress_s {:.6}", compress_started.elapsed().as_secs_f64());
    println!("zstd_level 19");
    println!("xz_level 9");
    println!("zstd_threads 2");
    println!("xz_threads 2");
    println!("fst_zst_bytes {}", file_len(&paths.fst_zst())?);
    println!("fst_xz_bytes {}", file_len(&paths.fst_xz())?);
    println!("forms_zst_bytes {}", file_len(&paths.forms_zst())?);
    println!("forms_xz_bytes {}", file_len(&paths.forms_xz())?);
    let aff = file_len(&paths.aff())?;
    let dic = file_len(&paths.dic())?;
    println!("aff_bytes {aff}");
    println!("dic_bytes {dic}");
    println!("aff_dic_bytes {}", aff + dic);
    Ok(())
}

pub fn run_memory(decisions: Option<PathBuf>) -> Result<()> {
    println!("engine fst");
    println!("fst_version 0.4.7");
    println!("fst_load memory");
    let paths = Paths::new();
    let inputs = eval::load_inputs(&paths)?;
    let aff = paths::read(&paths.aff())?;
    let baseline = mem();
    let read_started = Instant::now();
    let bytes = std::fs::read(paths.fst())
        .map_err(|err| format!("read {}: {err}", paths.fst().display()))?;
    let read_s = read_started.elapsed().as_secs_f64();
    let new_started = Instant::now();
    let set = Set::new(bytes)?;
    let new_s = new_started.elapsed().as_secs_f64();
    let keys = set.len();
    let engine = FstEngine::new(set, &aff);
    drop(aff);
    let after = mem();
    println!("fst_keys {keys}");
    println!("rep_pairs {}", engine.reps.len());
    println!("load_read_s {read_s:.6}");
    println!("load_parse_s {new_s:.6}");
    println!("load_s {:.6}", read_s + new_s);
    println!("load_includes_file_read 1");
    println!("rss_baseline {}", baseline.rss);
    println!("rss_after_load {}", after.rss);
    println!("rss_delta {}", after.rss.saturating_sub(baseline.rss));
    println!("hwm {}", after.hwm);

    let mut log = decisions.as_deref().map(DecisionLog::create).transpose()?;
    let report = eval::evaluate(&engine, &inputs, log.as_mut())?;
    if let Some(log) = log {
        log.finish()?;
    }
    eval::print_report(&report);
    println!("lev1_errors {}", engine.lev1_errors.get());
    println!("lev2_errors {}", engine.lev2_errors.get());
    println!("lev2_runs {}", engine.lev2_runs.get());
    let stats = coverage(&engine, &inputs);
    println!("coverage_caught {}", stats.caught);
    println!("coverage_target_in_set {}", stats.in_set);
    println!("coverage_within_1 {}", stats.within_1);
    println!("coverage_within_2 {}", stats.within_2);
    println!("coverage_rep {}", stats.by_rep);

    let forms = paths.forms();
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

struct MmapEngine {
    set: Set<Mmap>,
}

impl Engine for MmapEngine {
    fn correct(&self, word: &str) -> bool {
        self.set.contains(normalize(word).as_bytes())
    }

    fn suggest(&self, _word: &str, _limit: usize) -> Vec<String> {
        Vec::new()
    }
}

pub fn run_mmap() -> Result<()> {
    println!("engine fst-mmap");
    println!("fst_version 0.4.7");
    println!("fst_load mmap");
    let paths = Paths::new();
    let inputs = eval::load_inputs(&paths)?;
    let baseline = mem();
    let file =
        File::open(paths.fst()).map_err(|err| format!("open {}: {err}", paths.fst().display()))?;
    let started = Instant::now();
    // SAFETY: forms.fst is not written while this map is alive. fst-build is a separate process.
    let mmap = unsafe { Mmap::map(&file)? };
    let set = Set::new(mmap)?;
    let load_s = started.elapsed().as_secs_f64();
    let after = mem();
    let engine = MmapEngine { set };
    let check_us = eval::check_micros(&engine, &inputs.formal);
    let after_check = mem();
    println!("load_s {load_s:.6}");
    println!("load_includes_file_read 1");
    println!("rss_baseline {}", baseline.rss);
    println!("rss_after_load {}", after.rss);
    println!("rss_delta {}", after.rss.saturating_sub(baseline.rss));
    println!("rss_after_check {}", after_check.rss);
    println!("hwm {}", after_check.hwm);
    println!("check_us {check_us:.6}");
    println!("check_repeats {}", eval::CHECK_REPEATS);
    println!("formal_words {}", inputs.formal.len());
    Ok(())
}

fn write_fst(forms: &Path, dest: &Path) -> Result<(u64, u64)> {
    let mut builder = SetBuilder::new(BufWriter::new(File::create(dest)?))?;
    let reader = BufReader::with_capacity(1024 * 1024, File::open(forms)?);
    let mut last: Option<Vec<u8>> = None;
    let mut inserted = 0u64;
    let mut duplicates = 0u64;
    for line in reader.lines() {
        let line = line?;
        if line.is_empty() {
            continue;
        }
        let bytes = normalize(&line).into_bytes();
        if bytes.is_empty() {
            continue;
        }
        if let Some(prev) = &last {
            match bytes.as_slice().cmp(prev.as_slice()) {
                Ordering::Less => {
                    return Err(format!(
                        "forms.txt is not in UTF-8 byte order at {:?} after {:?}",
                        String::from_utf8_lossy(&bytes),
                        String::from_utf8_lossy(prev)
                    )
                    .into());
                }
                Ordering::Equal => {
                    duplicates += 1;
                    continue;
                }
                Ordering::Greater => {}
            }
        }
        if let Err(err) = builder.insert(bytes.as_slice()) {
            return Err(format!(
                "insert {:?} after {inserted} forms: {err}",
                String::from_utf8_lossy(&bytes)
            )
            .into());
        }
        inserted += 1;
        if inserted.is_multiple_of(500_000) {
            eprintln!("fst inserted {inserted}");
        }
        last = Some(bytes);
    }
    builder.finish()?;
    Ok((inserted, duplicates))
}

fn file_len(path: &Path) -> Result<u64> {
    std::fs::metadata(path)
        .map(|meta| meta.len())
        .map_err(|err| format!("stat {}: {err}", path.display()).into())
}

fn run(bin: &str, args: &[&str]) -> Result<()> {
    let status = std::process::Command::new(bin)
        .args(args)
        .status()
        .map_err(|err| format!("run {bin}: {err}"))?;
    if !status.success() {
        return Err(format!("{bin} exited with {status}").into());
    }
    Ok(())
}
