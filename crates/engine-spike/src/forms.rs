use std::collections::HashSet;
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::time::Instant;

use crate::paths::Result;

pub const FORM_SAMPLE: u64 = 200_000;
pub const FORM_SAMPLE_SEED: u64 = 0x2026_1130;
/// Skip the full pass when the sample's check time projects past this.
pub const FULL_SCAN_BUDGET_SECS: f64 = 600.0;

pub struct FormScan {
    pub population: u64,
    pub checked: u64,
    pub accepted: u64,
    pub check_seconds: f64,
    pub wall_seconds: f64,
    pub misses: Vec<String>,
}

pub struct Acceptance {
    pub sample: FormScan,
    pub full: Option<FormScan>,
    pub projected_full_seconds: f64,
}

struct SplitMix(u64);

impl SplitMix {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        z ^ (z >> 31)
    }

    fn below(&mut self, n: u64) -> u64 {
        // Modulo bias is irrelevant for a 200k sample of a few million lines.
        self.next() % n
    }
}

pub fn sample_indices(population: u64, want: u64, seed: u64) -> HashSet<u64> {
    let want = want.min(population);
    if want == 0 {
        return HashSet::new();
    }
    let mut rng = SplitMix(seed);
    let mut set = HashSet::with_capacity(usize::try_from(want).expect("sample fits usize"));
    let mut i = population - want;
    while i < population {
        let t = rng.below(i + 1);
        if !set.insert(t) {
            set.insert(i);
        }
        i += 1;
    }
    set
}

pub fn count_forms(path: &Path) -> Result<u64> {
    let reader = BufReader::with_capacity(1024 * 1024, open(path)?);
    let mut n = 0u64;
    for line in reader.lines() {
        if !line?.is_empty() {
            n += 1;
        }
    }
    Ok(n)
}

pub fn acceptance(path: &Path, mut accept: impl FnMut(&str) -> bool) -> Result<Acceptance> {
    let population = count_forms(path)?;
    let want = FORM_SAMPLE.min(population);
    let indices = sample_indices(population, want, FORM_SAMPLE_SEED);
    let sample = scan_forms(path, Some(&indices), &mut accept)?;
    let projected_full_seconds = if sample.checked == 0 {
        0.0
    } else {
        sample.check_seconds / sample.checked as f64 * population as f64
    };
    eprintln!(
        "forms sample {}/{} in {:.2}s, full projection {:.0}s",
        sample.accepted, sample.checked, sample.check_seconds, projected_full_seconds
    );
    let full = if sample.checked == population {
        None
    } else if projected_full_seconds <= FULL_SCAN_BUDGET_SECS {
        Some(scan_forms(path, None, &mut accept)?)
    } else {
        eprintln!(
            "skipping full forms scan; projection {projected_full_seconds:.0}s exceeds {FULL_SCAN_BUDGET_SECS:.0}s"
        );
        None
    };
    Ok(Acceptance {
        sample,
        full,
        projected_full_seconds,
    })
}

pub fn scan_forms(
    path: &Path,
    sample: Option<&HashSet<u64>>,
    accept: &mut impl FnMut(&str) -> bool,
) -> Result<FormScan> {
    let wall = Instant::now();
    let reader = BufReader::with_capacity(1024 * 1024, open(path)?);
    let mut population = 0u64;
    let mut checked = 0u64;
    let mut accepted = 0u64;
    let mut check_seconds = 0.0;
    let mut misses = Vec::new();
    for line in reader.lines() {
        let line = line?;
        if line.is_empty() {
            continue;
        }
        let selected = sample.is_none_or(|set| set.contains(&population));
        population += 1;
        if !selected {
            continue;
        }
        let started = Instant::now();
        let ok = accept(&line);
        check_seconds += started.elapsed().as_secs_f64();
        checked += 1;
        if ok {
            accepted += 1;
        } else if misses.len() < 20 {
            misses.push(line);
        }
        if sample.is_none() && checked.is_multiple_of(500_000) {
            eprintln!("forms checked {checked}");
        }
    }
    if let Some(set) = sample
        && checked != set.len() as u64
    {
        return Err(format!(
            "sample checked {checked} lines, index set has {}",
            set.len()
        )
        .into());
    }
    Ok(FormScan {
        population,
        checked,
        accepted,
        check_seconds,
        wall_seconds: wall.elapsed().as_secs_f64(),
        misses,
    })
}

fn open(path: &Path) -> Result<File> {
    File::open(path).map_err(|err| format!("open {}: {err}", path.display()).into())
}

pub fn print_scan(label: &str, scan: &FormScan) {
    println!("{label}_population {}", scan.population);
    println!("{label}_checked {}", scan.checked);
    println!("{label}_accepted {}", scan.accepted);
    println!("{label}_check_s {:.6}", scan.check_seconds);
    println!("{label}_wall_s {:.6}", scan.wall_seconds);
    for miss in &scan.misses {
        println!("{label}_miss {miss}");
    }
}
