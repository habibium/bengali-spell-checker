import type { APIRoute } from "astro";
import { SITE, href, langs, pages, type PageKey } from "../site/i18n.ts";

export const GET: APIRoute = () => {
  const keys = Object.keys(pages) as PageKey[];
  const url = (path: string) => new URL(path, SITE).href;
  const entries = keys.flatMap((page) =>
    langs.map((lang) => {
      const alternates = [
        ...langs.map((code) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${url(href(code, page))}"/>`),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${url(href("bn", page))}"/>`,
      ];
      return `  <url>\n    <loc>${url(href(lang, page))}</loc>\n${alternates.join("\n")}\n  </url>`;
    }),
  );
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>
`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
};
