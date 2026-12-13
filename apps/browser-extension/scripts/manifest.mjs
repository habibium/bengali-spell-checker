const icons = { 16: "icons/icon-16.png", 32: "icons/icon-32.png", 48: "icons/icon-48.png", 128: "icons/icon-128.png" };

/** @param {"chrome" | "firefox"} target @param {string} version */
export function manifest(target, version) {
  const chrome = target === "chrome";
  return {
    manifest_version: 3,
    name: "__MSG_name__",
    short_name: "__MSG_shortName__",
    description: "__MSG_description__",
    version,
    default_locale: "bn",
    homepage_url: "https://bnspell.habibium.com",
    icons,
    action: { default_title: "__MSG_name__", default_popup: "popup.html", default_icon: icons },
    options_ui: { page: "options.html", open_in_tab: true },
    background: chrome ? { service_worker: "background.js" } : { scripts: ["background.js"] },
    permissions: chrome ? ["storage", "activeTab", "scripting", "offscreen"] : ["storage", "activeTab", "scripting"],
    content_scripts: [
      {
        matches: ["<all_urls>"],
        js: ["content.js"],
        run_at: "document_idle",
        all_frames: true,
        // Rich editors such as TinyMCE edit inside about:blank or srcdoc frames.
        ...(chrome ? { match_origin_as_fallback: true } : { match_about_blank: true }),
      },
    ],
    // default-src 'self' also stops every remote connection from extension pages and the engine worker.
    content_security_policy: { extension_pages: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'" },
    ...(chrome
      ? { minimum_chrome_version: "116" }
      : {
          browser_specific_settings: {
            gecko: {
              id: "bengali-spell-checker@habibium.com",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["none"] },
            },
            gecko_android: { strict_min_version: "142.0" },
          },
        }),
  };
}
