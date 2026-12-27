import { REPO, SITE, href, ui, type Lang, type PageKey } from "./i18n.ts";

const formerName = "বাংলা বানান যাচাই";

export interface FaqEntry {
  question: string;
  answer: string;
}

export interface Crumb {
  name: string;
  url: string;
}

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Bengali Spell Checker",
    alternateName: ["বাংলা স্পেল চেকার", formerName],
    url: SITE,
    logo: new URL("/icon.png", SITE).href,
    sameAs: [REPO],
  };
}

export function websiteSchema(lang: Lang) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: lang === "bn" ? "বাংলা স্পেল চেকার" : "Bengali Spell Checker",
    alternateName: [lang === "bn" ? "Bengali Spell Checker" : "বাংলা স্পেল চেকার", formerName],
    url: new URL(href(lang, "home"), SITE).href,
    inLanguage: lang === "bn" ? "bn-BD" : "en",
  };
}

export function webAppSchema(lang: Lang, page: PageKey, description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: lang === "bn" ? "বাংলা স্পেল চেকার" : "Bengali Spell Checker",
    alternateName: [lang === "bn" ? "Bangla Spell Checker" : "বাংলা স্পেল চেকার", formerName],
    url: new URL(href(lang, page), SITE).href,
    description,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "All",
    browserRequirements: "Requires JavaScript and WebAssembly",
    inLanguage: ["bn", "en"],
    isAccessibleForFree: true,
    softwareVersion: __CHECKER_VERSION__,
    license: "https://www.gnu.org/licenses/gpl-3.0.html",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    author: {
      "@type": "Person",
      name: "Habibur Rahman",
      url: "https://github.com/habibium",
    },
  };
}

export function softwareAppSchema(opts: {
  name: string;
  description: string;
  url: string;
  category?: string;
  os?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: opts.name,
    description: opts.description,
    url: opts.url,
    applicationCategory: opts.category ?? "DeveloperApplication",
    operatingSystem: opts.os ?? "Windows, macOS, Linux",
    softwareVersion: __CHECKER_VERSION__,
    isAccessibleForFree: true,
    license: "https://www.gnu.org/licenses/gpl-3.0.html",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };
}

export function faqSchema(entries: FaqEntry[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: entry.answer,
      },
    })),
  };
}

export function breadcrumbSchema(lang: Lang, page: PageKey) {
  const t = ui[lang];
  const items: Crumb[] = [{ name: t.labels.home, url: new URL(href(lang, "home"), SITE).href }];
  if (page !== "home") {
    items.push({ name: t.labels[page], url: new URL(href(lang, page), SITE).href });
  }
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
