# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.3] - 2027-01-01

### Features
- **web:** Count visits with Umami instead of Analytics Engine ([2eab45c](https://github.com/habibium/bengali-spell-checker/commit/2eab45cfeba11751646baba9354b48d8c013fae8))

### Bug fixes
- Keep the Firefox listing in step with the repository ([776954a](https://github.com/habibium/bengali-spell-checker/commit/776954aef5a3743a9e90e78288720d79bb913637))
- Flag পরিবর্তীতে typed for পরবর্তীতে, and accept ইউজ ([f6849f7](https://github.com/habibium/bengali-spell-checker/commit/f6849f7ac8a50f095fb24b2f1a78ae06e033a835))

### Documentation
- **platforms:** Record what the Android app showed ([ce5e7e1](https://github.com/habibium/bengali-spell-checker/commit/ce5e7e150fc358fb37f4957964040f79eef885eb))
- **privacy:** Describe visit counts made with Umami ([f174960](https://github.com/habibium/bengali-spell-checker/commit/f174960d7667f9d40ba699a1e87518e00db24774))
- **privacy:** Say that the API's access log holds IP addresses ([b56f813](https://github.com/habibium/bengali-spell-checker/commit/b56f8134fd55a5700edb8f2eb8695b676630fc08))

## [0.4.2] - 2026-12-29

### Features
- Suggest words that sound like the misspelling, and accept ছাপ্পান্ন ([55ad0ee](https://github.com/habibium/bengali-spell-checker/commit/55ad0ee060704504be6279801e811d86ab5c8ef7))
- **web:** Record the Bengali film's voice in one take ([edf55d1](https://github.com/habibium/bengali-spell-checker/commit/edf55d196770bfd78860a320a7b39e8904efbdb4))
- Find words when a silent ো is written out, such as বিশশোবাসি ([af9591f](https://github.com/habibium/bengali-spell-checker/commit/af9591f2c885a72ae07be6d517f2e25ec2d39862))
- **web:** Host the website on Cloudflare and count visits ([34a7465](https://github.com/habibium/bengali-spell-checker/commit/34a7465e4b1f918e20e411793e0989a26242f98a))
- **web:** Open the whole site offline and install the editor as an app ([108bdd3](https://github.com/habibium/bengali-spell-checker/commit/108bdd37d7ce0361a6e80735d63576b470159c25))
- **web:** Pages for what people search, and real text on the editor pages ([b39cb29](https://github.com/habibium/bengali-spell-checker/commit/b39cb292b4ac001e5d90428f50bc777ae8f8a18e))
- **web:** Call it Bangla Spell Checker, and explain MS Word in English too ([e6c283b](https://github.com/habibium/bengali-spell-checker/commit/e6c283bb864f3727155d5a048e77c78b964fe336))
- **web:** Show the new name in the English film ([b094304](https://github.com/habibium/bengali-spell-checker/commit/b094304e17304f7ce61ad19ffa2e39bbe990b8a0))
- Rename the extensions, API docs and dictionary packages to Bangla Spell Checker ([bea03d4](https://github.com/habibium/bengali-spell-checker/commit/bea03d46bc3a9e4fb5c1fc1ddc43d757fb57a9c4))

### Bug fixes
- **web:** Tell people to tap the right spelling in the suggestion menu ([2f11395](https://github.com/habibium/bengali-spell-checker/commit/2f11395b62bed3ebc635bae6c16485373ba97ef0))
- **web:** Give the film, posters and link preview versioned URLs ([fe54450](https://github.com/habibium/bengali-spell-checker/commit/fe5445048354b6dcfebeb071b0f532453a0cb9b1))
- **web:** Retry failed downloads and let the editor load before saving the site ([e058067](https://github.com/habibium/bengali-spell-checker/commit/e058067fbfef42c03d9775e6a2642b69f1d3d49f))
- **web:** Count visits exactly when many arrive at once ([3ede035](https://github.com/habibium/bengali-spell-checker/commit/3ede035b266fbfeb5e23c832ddd18f06bc1bcd7c))
- Accept যতিচিহ্ন and flag যতিচিহ্ণ, with a few more words our own pages needed ([2682d41](https://github.com/habibium/bengali-spell-checker/commit/2682d41488bb160eae1ac49a544c12ba8c0458c0))

### Documentation
- Refresh the accuracy figures ([60b7901](https://github.com/habibium/bengali-spell-checker/commit/60b790119d2d5e29b87161c99bbb0dd0be1bd3a5))

### Build and CI
- Test the website and deploy that build to Cloudflare ([d03d256](https://github.com/habibium/bengali-spell-checker/commit/d03d256f7b73818d5e39ae0ce5a7282bd59befd2))

### Other
- **web:** Wait for the counter's answers before leaving the page ([f104c59](https://github.com/habibium/bengali-spell-checker/commit/f104c5978774d488f57c4030437156524506cbe9))

## [0.4.1] - 2026-12-27

### Features
- **dictionary:** Reject common misspellings and accept everyday loanwords ([8ec68fc](https://github.com/habibium/bengali-spell-checker/commit/8ec68fcf2b59549b1489e025809d77620935d086))
- **web:** Show what the checker knows with a live test, charts and fewer words ([23a387e](https://github.com/habibium/bengali-spell-checker/commit/23a387e002955efe0adb0c4b72cfa2f958f65958))
- **web:** Redesign the site and make English the default language ([a898cfa](https://github.com/habibium/bengali-spell-checker/commit/a898cfaaeeb5dc70c38eb9f7291c66eb9df453ff))
- **web:** Show that checking is offline, instant and AI-free ([87def46](https://github.com/habibium/bengali-spell-checker/commit/87def46e4140dd550856ed746369982e8db76d3b))
- Rename the Bengali product name to বাংলা স্পেল চেকার ([3f85907](https://github.com/habibium/bengali-spell-checker/commit/3f85907d4e37240d829c503cd4681a6511090912))
- **web:** Show the word count against other checkers on the link preview and film posters ([5868be6](https://github.com/habibium/bengali-spell-checker/commit/5868be69f38275101ac0db4b59b06d12ca6ea549))

### Bug fixes
- **extension:** Keep textarea underlines while the suggestion menu is open ([11af882](https://github.com/habibium/bengali-spell-checker/commit/11af882d3b6e096853f29de60264692d3ff55796))
- **extension:** Shorten the English short name to fit Edge's 12 characters ([b7a194b](https://github.com/habibium/bengali-spell-checker/commit/b7a194b59ce7ceeb7d53c5a3efddf2f88b53e2d1))
- **release:** Keep the Firefox listing when the add-on is still in review ([77bae1b](https://github.com/habibium/bengali-spell-checker/commit/77bae1b3a04cd70f41e9b0bfa5397fd94e3d0932))
- **dictionary:** Make খ্রিষ্টাব্দ and its family the standard spelling ([139222f](https://github.com/habibium/bengali-spell-checker/commit/139222f2e323d9f24320a75f4e2c8f68024ac033))
- **dictionary:** Reject impossible spellings and accept শব্দরূপ, সেটুকু, ডকস and ভিএস ([c8d9153](https://github.com/habibium/bengali-spell-checker/commit/c8d91531ba13b733a8b611dcb0fa3257b7b53dd0))
- Suggest পাত্রী for পাএি, and accept the hundreds and other everyday words ([21a8833](https://github.com/habibium/bengali-spell-checker/commit/21a8833749bd720d9caca3b3cff9acd5b9a168b2))
- **dictionary:** Accept চায়ের, ভাইয়েরা, উনার and other everyday words ([9f3ba33](https://github.com/habibium/bengali-spell-checker/commit/9f3ba33a9da36e3a6099dc80947b810aebabc6ba))

### Documentation
- **web:** Update dictionary and benchmark figures ([52ea2de](https://github.com/habibium/bengali-spell-checker/commit/52ea2deb76cb735d9aed3cb73438d2a544392b6b))
- Bring the README and guides up to date with 0.4.0 ([ea6a922](https://github.com/habibium/bengali-spell-checker/commit/ea6a9226e91364494e1063df704dfc30d671e4ff))
- Link to the live browser store listings ([dea0c09](https://github.com/habibium/bengali-spell-checker/commit/dea0c09023212512a67e52bad2b69dfe316fa416))
- **extension:** Record the working Chrome Web Store access ([0432b85](https://github.com/habibium/bengali-spell-checker/commit/0432b858929495a7ae09dce8972930c204e43f19))
- Compare word forms, names and unseen typos with seven other checkers ([7fe1dbf](https://github.com/habibium/bengali-spell-checker/commit/7fe1dbfa647a4f886b59ddd4dd648bbfa1ecc795))
- Launch video sources in Bengali and English, wide and vertical ([70a6fe7](https://github.com/habibium/bengali-spell-checker/commit/70a6fe7f29335a98c6e3193d56d03ebb46ff6ded))
- Rerun the engine comparison without the disputed খ্রিষ্ট pairs ([611fac0](https://github.com/habibium/bengali-spell-checker/commit/611fac03c82513788ee03cbe80bf5725bed1de5e))
- Rebuild the launch film in HyperFrames ([f9ddca3](https://github.com/habibium/bengali-spell-checker/commit/f9ddca3513b559ce146d918480935b5cd1473f39))
- Drop the music from the launch film and slow it down ([6abf599](https://github.com/habibium/bengali-spell-checker/commit/6abf59925fff94144ec6be0d560e3d64352aee10))
- Add a Bengali voiceover to the launch film ([37d20fa](https://github.com/habibium/bengali-spell-checker/commit/37d20fa86dcd6b69a3d5380eb3f9e0c345d6e63e))
- Replace the ringing sounds in the launch film ([a357ca9](https://github.com/habibium/bengali-spell-checker/commit/a357ca95cd6d7c836d6af217046b1421cdec4e85))
- Voice the speed scene and drop the beta notice ([a75f216](https://github.com/habibium/bengali-spell-checker/commit/a75f2165285636c8cf71165ca7e59d2dcd0434b5))
- Even out the voice and soften the bass in the launch film ([799eac6](https://github.com/habibium/bengali-spell-checker/commit/799eac6d54fd4bd4674a93ea5f29c8024647d13a))
- Add the matrimony post film for Facebook and Reels ([3032fea](https://github.com/habibium/bengali-spell-checker/commit/3032fea5b46dd85b4d23dfffcc8acd7b234e21e1))
- Say and show বাংলা স্পেল চেকার in the Bengali launch film ([8044de9](https://github.com/habibium/bengali-spell-checker/commit/8044de9a87da8570665d48ffd7b123e67df49b91))

### Other
- Add the padded 128px Chrome Web Store icon ([9f25791](https://github.com/habibium/bengali-spell-checker/commit/9f25791f4f1f03381f18ea4238cd6b42a16f4659))
- Build the promo videos from the real extension ([508f356](https://github.com/habibium/bengali-spell-checker/commit/508f35630d878f95dbd0298b1e4339f61465d99a))
- **extension:** Re-measure typing speed before failing on a slow runner ([80e5452](https://github.com/habibium/bengali-spell-checker/commit/80e54523248040afd28949100490267823e6670c))

## [0.4.0] - 2026-12-20

### Features
- **extension:** Release the browser extension and prepare the store listings ([17ead3e](https://github.com/habibium/bengali-spell-checker/commit/17ead3ee0274d9d0dba939d128446e4b11460dd5))
- **dictionary:** Accept fewer real misspellings ([857eb24](https://github.com/habibium/bengali-spell-checker/commit/857eb245babbd5064c71139dd9a6812dd850d709))
- Turn strict mode on by default everywhere ([7fb0259](https://github.com/habibium/bengali-spell-checker/commit/7fb0259ab2b39176a8ab1f4dc3f43be4d79b4f6a))

### Changed
- Strict mode is the default. API clients that omit `strict` now get widely used variants flagged; send `"strict": false` (or `?strict=false`) for the old behaviour. The CLI takes `--no-strict`, the npm package `{ strict: false }`, the crate `set_strict(false)`.

### Other
- Check the science benchmark against its Wikipedia sources ([a6378c7](https://github.com/habibium/bengali-spell-checker/commit/a6378c744109db4e9dbcc6fa27201d64b7d25b81))

## [0.3.0] - 2026-12-13

### Features
- **web:** Bilingual website with the editor inside it ([09d4003](https://github.com/habibium/bengali-spell-checker/commit/09d40033d19ff68196f520a027fa1b60ac14b152))
- **web:** Redesign the site with natural Bengali copy, Iconify icons and full SEO ([a3df818](https://github.com/habibium/bengali-spell-checker/commit/a3df81855ab66cdab034d99faa04d1062330cba5))
- **dictionary:** Export Hunspell, LibreOffice and word-list downloads ([698eb3f](https://github.com/habibium/bengali-spell-checker/commit/698eb3f67b49ae51ff2052a214d558760b478677))
- **extension:** Offline Bengali spell checking on every website ([6a127cc](https://github.com/habibium/bengali-spell-checker/commit/6a127ccf4e206ee381e78f4f1be19179ff9e821c))
- **dictionary:** Fewer false flags on science text, better Hunspell suggestions ([76db8ac](https://github.com/habibium/bengali-spell-checker/commit/76db8acb1121bf74c822fca61fdc24b22c3ffc36))

### Bug fixes
- **dictionary:** List Bengali vowel signs in Hunspell WORDCHARS ([9ccdae0](https://github.com/habibium/bengali-spell-checker/commit/9ccdae04b1a13374ba5a5aa736527f2270738713))

### Documentation
- Refresh the cover with a chemistry sentence and platform icons ([2c16179](https://github.com/habibium/bengali-spell-checker/commit/2c161791d31ebecd7735bb1ce2acc13b919ca333))
- Use the official VS Code, npm, Rust and OS logos on the cover ([bf79e3b](https://github.com/habibium/bengali-spell-checker/commit/bf79e3bbcce444f69a7d099126002b747f8e00bf))
- Aurora cover with the physics sentence and a wide README banner ([26e607f](https://github.com/habibium/bengali-spell-checker/commit/26e607f1c0e57f7a6d06b5f17991b2fad8a43c37))
- Draw a real aurora curtain with film grain behind the cover and banner ([b6e6620](https://github.com/habibium/bengali-spell-checker/commit/b6e6620317cd77a2aafc5eea51c83ba7c004a9a0))
- Drop the grain and the note line, fade the editor demo to 75% ([1c536fd](https://github.com/habibium/bengali-spell-checker/commit/1c536fdca30d5c1c5b726a701c692b11fbeefe38))
- Darken the left half behind the title and raise the demo to 85% opacity ([201698e](https://github.com/habibium/bengali-spell-checker/commit/201698e2194da412b9dac9be66c750da85ddcb8e))
- Raise the suggestion menu to 95% opacity ([3994659](https://github.com/habibium/bengali-spell-checker/commit/3994659e0039b380434083f16b2915a10a3395de))
- Add instructions for using Bengali text with Code Spell Checker ([a9acd49](https://github.com/habibium/bengali-spell-checker/commit/a9acd495430c13fc14ed04151eac5e2f23bf4755))
- **web:** Retake the editor guide screenshots against the redesign ([29e1330](https://github.com/habibium/bengali-spell-checker/commit/29e13300f546d8fdae6aa1f009cdff6326cc4a77))
- Plan for Bengali spell checking in native operating systems ([bb87d92](https://github.com/habibium/bengali-spell-checker/commit/bb87d92e0835486e68c208f598517ac663096226))

### Build and CI
- Reject commits that credit an AI tool as co-author ([f75a35f](https://github.com/habibium/bengali-spell-checker/commit/f75a35f3efde813cd6c3c9f3e40f33dd8d97e155))
- Deploy the web app and API to Dokploy over Tailscale after CI passes ([72b40a1](https://github.com/habibium/bengali-spell-checker/commit/72b40a1feecaa989b7a8224cd2c7c2c70743d98b))
- Install Playwright browsers for the extension e2e tests ([a513c9d](https://github.com/habibium/bengali-spell-checker/commit/a513c9d17b75908ff6dc1dfeae8e0fda87e9098f))
- **deploy:** Track the new Dokploy deployment by id ([d73e730](https://github.com/habibium/bengali-spell-checker/commit/d73e7307b97ec12117c70654e0fed14ae687e9b1))

### Other
- **extension:** Check the cleared textarea's underlines, not the whole page's ([4544fd1](https://github.com/habibium/bengali-spell-checker/commit/4544fd110f96db469f499043e75166f3bf5f8ee9))

## [0.2.0] - 2026-12-07

### Features
- Add the project icon ([a852d93](https://github.com/habibium/bengali-spell-checker/commit/a852d9382ac300a9bc3f2fe5fb1281ee01645137))
- Embed the dictionary in bnspell and bnspell-api ([04f6a3f](https://github.com/habibium/bengali-spell-checker/commit/04f6a3f255a7aa7bb21a9cbd2f75e5d48a5d3954))
- **web:** Make the editor easier to use ([efec4c3](https://github.com/habibium/bengali-spell-checker/commit/efec4c3ded903887fc653b29484855be5eb3e3ea))
- **api:** Harden the API for public use and serve OpenAPI docs ([5bd7e03](https://github.com/habibium/bengali-spell-checker/commit/5bd7e03fc28f31fb4db432307b58201c1c36b369))

### Documentation
- Add the GitHub social preview image ([e14083a](https://github.com/habibium/bengali-spell-checker/commit/e14083a3af177b15e1f247d3ef49306c51b7c189))
- Use বাংলা বানান যাচাই on the social preview ([8ee43de](https://github.com/habibium/bengali-spell-checker/commit/8ee43de38781315a6a2fc3b8f97a9c12089f2e3a))
- Add a cover image for the README and social preview ([aac59cc](https://github.com/habibium/bengali-spell-checker/commit/aac59cce67dab6bd496869806c6802268a3e36b1))
- **vscode:** Note the new icon in the 0.2.0 changelog ([679f6ee](https://github.com/habibium/bengali-spell-checker/commit/679f6eea7b98e45df94612abd34c6003f98c1103))

### Build and CI
- Publish crates through crates.io trusted publishing ([79a1e0f](https://github.com/habibium/bengali-spell-checker/commit/79a1e0f1e974850648e2da57e0d7771e67ae4aa3))

## [0.1.0] - 2026-12-06

First public beta. This version was not published before the `v0.1.0` tag.

### Added

- Rust crate `bengali-spell-checker`, a spellbook checker with the project's normalization, suggestions ranked by confusion sets and a Bengali Wikipedia frequency list, strict mode, removals, names, loanwords, and productive compounds.
- `bnspell` (`bnspell-cli`) with `check`, `suggest`, `eval`, and `corpus`.
- `bnspell-api`: `GET /health`, `GET /api/health`, `POST /api/check`, and `GET /api/suggest`. The server limits body size, text length, request time, and requests per client, and it shuts down on `SIGINT` and `SIGTERM`. Its Docker image builds the dictionary from a clean checkout.
- npm package `bengali-spell-checker` with Node and browser entry points, WebAssembly bindings, and the built dictionary.
- VS Code extension for the desktop and for VS Code for the Web, with diagnostics, quick fixes, a status-bar count, and strict mode.
- Web demo at https://bnspell.habibium.com: a full-screen editor with inline underlines and suggestions on click.
- An evaluation harness, and a dictionary built from Jacob Thomas's Bengali (Bangladesh) Hunspell word list plus the project's word lists.
- CI for Rust, WebAssembly, package tests, data checks, and eval.

### Security

- The HTTP API ignores `X-Forwarded-For` unless `BNSPELL_TRUSTED_PROXY` is set. When it is set, the client address is the rightmost forwarded entry.
