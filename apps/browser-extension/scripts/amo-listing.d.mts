type Translated = Record<"en-US", string>;

export function amoToken(issuer: string, secret: string, now?: number): string;
export function listingUpdate(): { name: Translated; summary: Translated; description: Translated; homepage: Translated };
