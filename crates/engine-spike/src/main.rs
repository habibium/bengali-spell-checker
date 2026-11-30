mod eval;
mod forms;
mod fst_run;
mod meminfo;
mod normalize;
mod paths;
mod reps;
mod spellbook_run;
mod tokenize;

use std::path::PathBuf;
use std::process::ExitCode;

fn main() -> ExitCode {
    if let Err(err) = dispatch() {
        eprintln!("error: {err}");
        return ExitCode::from(1);
    }
    ExitCode::SUCCESS
}

fn dispatch() -> paths::Result<()> {
    let mut args = std::env::args().skip(1);
    let cmd = args.next().unwrap_or_default();
    let mut decisions = None;
    while let Some(arg) = args.next() {
        if arg == "--decisions" {
            let Some(path) = args.next() else {
                return Err("missing path after --decisions".into());
            };
            decisions = Some(PathBuf::from(path));
        } else {
            return Err(format!("unknown argument {arg}").into());
        }
    }
    match cmd.as_str() {
        "spellbook" => spellbook_run::run(decisions),
        "fst-build" => fst_run::build(),
        "fst" => fst_run::run_memory(decisions),
        "fst-mmap" => fst_run::run_mmap(),
        _ => Err(
            "usage: engine-spike <spellbook|fst-build|fst|fst-mmap> [--decisions <path>]".into(),
        ),
    }
}
