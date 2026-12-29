const slugs = ["", "editor/", "guide/", "browser-extension/", "vscode/", "cli/", "npm/", "rust/", "http-api/", "dictionary/", "privacy/"];

export const pages = [
  ...slugs.flatMap((slug) => [`/${slug}`, `/bn/${slug}`]),
  "/bangla-banan-check/",
  "/bn/shuddho-banan/",
  "/bn/bananer-niyom/",
  "/bn/ki-naki-kee/",
  "/bn/ms-word-bangla-spell-check/",
];
