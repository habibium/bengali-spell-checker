type Translated = Record<"en-US", string>;

export interface AmoVersion {
  license: string;
  approval_notes: string;
}

export function amoMetadata(options?: { update?: false }): {
  default_locale: "en-US";
  name: Translated;
  summary: Translated;
  description: Translated;
  categories: string[];
  homepage: Translated;
  version: AmoVersion;
};
export function amoMetadata(options: { update: true }): { version: AmoVersion };
