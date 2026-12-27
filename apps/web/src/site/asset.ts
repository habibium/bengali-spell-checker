import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A public file's URL with a content hash, because Cloudflare keeps these files for a day. */
export function asset(path: string): string {
  const file = readFileSync(join(process.cwd(), "public", path));
  return `${path}?v=${createHash("sha256").update(file).digest("hex").slice(0, 8)}`;
}
