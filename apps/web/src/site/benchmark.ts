// Measured 2026-12-26. Methods and every checker's scores are in BENCHMARKS.md, "Engine comparison".
export const BENCHMARK_URL = "https://github.com/habibium/bengali-spell-checker/blob/main/BENCHMARKS.md#engine-comparison";

export interface Bar {
  name: { bn: string; en: string };
  value: number;
  label: { bn: string; en: string };
}

const us = { bn: "বাংলা বানান যাচাই", en: "Bengali Spell Checker" };

/** Distinct word forms each dictionary accepts. */
export const wordForms: Bar[] = [
  { name: us, value: 7_624_000, label: { bn: "৭৬ লাখ", en: "7.6M" } },
  { name: { bn: "Firefox-এর অভিধান", en: "Firefox dictionary" }, value: 3_741_000, label: { bn: "৩৭ লাখ", en: "3.7M" } },
  { name: { bn: "LibreOffice", en: "LibreOffice" }, value: 3_565_000, label: { bn: "৩৬ লাখ", en: "3.6M" } },
  { name: { bn: "অঙ্কুর", en: "Ankur" }, value: 490_000, label: { bn: "৪.৯ লাখ", en: "490K" } },
  { name: { bn: "GNU Aspell", en: "GNU Aspell" }, value: 111_000, label: { bn: "১.১ লাখ", en: "111K" } },
];
