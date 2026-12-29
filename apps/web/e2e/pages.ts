const slugs = ["", "editor/", "guide/", "browser-extension/", "vscode/", "cli/", "npm/", "rust/", "http-api/", "dictionary/", "privacy/"];

export const pages = slugs.flatMap((slug) => [`/${slug}`, `/bn/${slug}`]);
