# bengali-spell-checker

Offline Bengali (Bangla) spell checker. Callers pass Hunspell affix and dictionary text; this crate does not embed the word list.

```rust
let checker = bengali_spell_checker::SpellChecker::new(aff, dic)?;
let misses = checker.check("ঢাকা বাংলাদেস।");
```

`with_frequencies`, `with_variants`, `with_removals`, `with_names`, and `with_compounds` take the optional tables the project ships next to `bn_BD.aff`. `set_strict(true)` flags a widely used variant and suggests the Bangla Academy form.

Build those files from this repository with `pnpm --filter bengali-spell-checker build:dictionary`, or install the npm package `bengali-spell-checker`, which ships them under `dictionary/`. The word list is built from the Bengali (Bangladesh) dictionary by Jacob Thomas, GPL-2.0-or-later, and is not part of this crate.

The library is GPL-3.0-only.
