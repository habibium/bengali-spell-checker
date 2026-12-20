# bengali-spell-checker

Offline Bengali (Bangla) spell checker. Callers pass Hunspell affix and dictionary text, or turn on the `embedded-dictionary` feature and call `SpellChecker::embedded()`.

```rust
let checker = bengali_spell_checker::SpellChecker::new(aff, dic)?;
let misses = checker.check("ঢাকা বাংলাদেস।");
```

`with_frequencies`, `with_variants`, `with_removals`, `with_names`, and `with_compounds` take the optional tables the project ships next to `bn_BD.aff`. Strict mode is on by default: a widely used variant is flagged and the Bangla Academy form is the first suggestion. `set_strict(false)` accepts those variants.

The crate ships the built files in `dictionary/`. Without the feature they are not compiled in, and you can read them from there, from the npm package `bengali-spell-checker` (also under `dictionary/`), or from a repository build (`pnpm --filter bengali-spell-checker build:dictionary`).

```toml
bengali-spell-checker = { version = "0.1.1", features = ["embedded-dictionary"] }
```

```rust
let checker = bengali_spell_checker::SpellChecker::embedded()?;
```

The feature adds about 6 MB to the binary. The word list is built from the Bengali (Bangladesh) dictionary by Jacob Thomas, GPL-2.0-or-later; its `COPYING`, `Copyright`, and `README-bn_BD.txt` are in `dictionary/`.

The library is GPL-3.0-only.
