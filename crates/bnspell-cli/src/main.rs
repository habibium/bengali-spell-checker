use std::path::{Path, PathBuf};
use std::process::ExitCode;

use bengali_spell_checker::{SpellChecker, Token};
use clap::{Parser, Subcommand};

mod corpus;
mod dict;
mod eval;

#[derive(Parser)]
#[command(name = "bnspell", version, about = "Check Bengali spelling")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

// Strict mode flags widely used variants and suggests the Bangla Academy form. It is on by default.
#[derive(clap::Args)]
struct Mode {
    /// Accept widely used variants. Strict mode, which flags them, is the default.
    #[arg(long = "no-strict", overrides_with = "strict")]
    no_strict: bool,
    // Already the default; still accepted so older scripts run.
    #[arg(long, hide = true, overrides_with = "no_strict")]
    strict: bool,
}

impl Mode {
    fn strict(&self) -> bool {
        !self.no_strict
    }
}

#[derive(Subcommand)]
enum Command {
    /// Print misspellings in a file, or stdin when FILE is omitted or `-`.
    Check {
        #[arg(value_name = "FILE", allow_hyphen_values = true)]
        file: Option<PathBuf>,
        /// Directory containing bn_BD.aff and bn_BD.dic. Defaults to the embedded dictionary.
        #[arg(long, value_name = "DIR")]
        dict: Option<PathBuf>,
        /// Print one JSON object per misspelling.
        #[arg(long)]
        json: bool,
        #[command(flatten)]
        mode: Mode,
    },
    /// Print suggestions for one word.
    Suggest {
        word: String,
        #[arg(long, default_value_t = 8, value_name = "N")]
        limit: usize,
        /// Directory containing bn_BD.aff and bn_BD.dic. Defaults to the embedded dictionary.
        #[arg(long, value_name = "DIR")]
        dict: Option<PathBuf>,
        #[command(flatten)]
        mode: Mode,
    },
    /// Score the dictionary and print a markdown table for non-strict and strict mode.
    Eval {
        #[arg(long, value_name = "DIR")]
        dict: Option<PathBuf>,
        #[arg(long)]
        verbose: bool,
    },
    /// Count misspellings in a directory of .txt files.
    Corpus {
        dir: PathBuf,
        /// Write a TSV report.
        #[arg(long, value_name = "FILE")]
        out: Option<PathBuf>,
        /// Suggestions per row when `--out` is set.
        #[arg(long, default_value_t = 3, value_name = "N")]
        suggest: usize,
        /// Directory containing bn_BD.aff and bn_BD.dic. Defaults to the embedded dictionary.
        #[arg(long, value_name = "DIR")]
        dict: Option<PathBuf>,
        #[command(flatten)]
        mode: Mode,
    },
}

fn main() -> ExitCode {
    match run(Cli::parse()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("error: {err}");
            ExitCode::from(1)
        }
    }
}

fn run(cli: Cli) -> Result<(), String> {
    match cli.command {
        Command::Check {
            file,
            dict,
            json,
            mode,
        } => {
            let checker = load(dict.as_deref(), mode.strict())?;
            let text = dict::read_input(file.as_deref())?;
            for token in checker.check(&text) {
                let suggestions = checker.suggest(&token.word, 5);
                if json {
                    println!("{}", miss_json(&token, &suggestions)?);
                } else {
                    println!("{}", text_line(&token, &suggestions));
                }
            }
        }
        Command::Suggest {
            word,
            limit,
            dict,
            mode,
        } => {
            let checker = load(dict.as_deref(), mode.strict())?;
            for suggestion in checker.suggest(&word, limit) {
                println!("{suggestion}");
            }
        }
        Command::Eval { dict, verbose } => {
            let start = dict::current_dir()?;
            let package = dict::package_dir(&start)?;
            let dict_dir = match dict.as_deref() {
                Some(dir) => dir.to_path_buf(),
                None => package.join("dictionary"),
            };
            eval::run(&dict_dir, &package, verbose)?;
        }
        Command::Corpus {
            dir,
            out,
            suggest,
            dict,
            mode,
        } => {
            let checker = load(dict.as_deref(), mode.strict())?;
            corpus::run(&checker, &dir, out.as_deref(), suggest)?;
        }
    }
    Ok(())
}

fn load(flag: Option<&Path>, strict: bool) -> Result<SpellChecker, String> {
    let mut checker = dict::load_dict(dict::resolve_dict(flag)?.as_deref())?;
    checker.set_strict(strict);
    Ok(checker)
}

#[derive(serde::Serialize)]
struct MissJson<'a> {
    word: &'a str,
    start: usize,
    end: usize,
    start_utf16: usize,
    end_utf16: usize,
    suggestions: &'a [String],
}

fn miss_json(token: &Token, suggestions: &[String]) -> Result<String, String> {
    serde_json::to_string(&MissJson {
        word: &token.word,
        start: token.start,
        end: token.end,
        start_utf16: token.start_utf16,
        end_utf16: token.end_utf16,
        suggestions,
    })
    .map_err(|err| format!("json: {err}"))
}

fn text_line(token: &Token, suggestions: &[String]) -> String {
    let mut cells = vec![
        cell(&token.word),
        token.start.to_string(),
        token.end.to_string(),
        token.start_utf16.to_string(),
        token.end_utf16.to_string(),
    ];
    for index in 0..5 {
        cells.push(
            suggestions
                .get(index)
                .map(|word| cell(word))
                .unwrap_or_default(),
        );
    }
    cells.join("\t")
}

fn cell(text: &str) -> String {
    text.chars()
        .map(|ch| match ch {
            '\t' | '\n' | '\r' => ' ',
            other => other,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{Cli, Command, miss_json, text_line};
    use bengali_spell_checker::Token;
    use clap::Parser;

    fn strict(args: &[&str]) -> bool {
        let cli = Cli::try_parse_from(["bnspell", "check"].iter().chain(args)).unwrap();
        match cli.command {
            Command::Check { mode, .. } => mode.strict(),
            _ => unreachable!(),
        }
    }

    #[test]
    fn strict_is_the_default_and_the_last_flag_wins() {
        assert!(strict(&[]));
        assert!(strict(&["--strict"]));
        assert!(!strict(&["--no-strict"]));
        assert!(strict(&["--no-strict", "--strict"]));
        assert!(!strict(&["--strict", "--no-strict"]));
    }

    fn token() -> Token {
        Token {
            word: "আ".to_string(),
            start: 0,
            end: 3,
            start_utf16: 0,
            end_utf16: 1,
        }
    }

    #[test]
    fn json_line_keeps_field_order() {
        let suggestions = vec!["ই".to_string()];
        let line = miss_json(&token(), &suggestions).unwrap();
        assert_eq!(
            line,
            r#"{"word":"আ","start":0,"end":3,"start_utf16":0,"end_utf16":1,"suggestions":["ই"]}"#
        );
    }

    #[test]
    fn text_line_has_five_suggestion_columns() {
        let suggestions = vec!["ই".to_string()];
        assert_eq!(
            text_line(&token(), &suggestions),
            "আ\t0\t3\t0\t1\tই\t\t\t\t"
        );
    }
}
