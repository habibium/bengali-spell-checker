/** Makes the Firefox listing match store/listing.*.md. Needs AMO_JWT_ISSUER and AMO_JWT_SECRET. */
import { createHmac, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { amoMetadata } from "./amo-metadata.mjs";

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function amoToken(issuer, secret, now = Math.floor(Date.now() / 1000)) {
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: issuer, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export function listingUpdate() {
  const { name, summary, description, homepage } = amoMetadata();
  return { name, summary, description, homepage };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { AMO_JWT_ISSUER, AMO_JWT_SECRET } = process.env;
  if (!AMO_JWT_ISSUER || !AMO_JWT_SECRET) throw new Error("Set AMO_JWT_ISSUER and AMO_JWT_SECRET");
  const response = await fetch("https://addons.mozilla.org/api/v5/addons/addon/bengali-spell-checker@habibium.com/", {
    method: "PATCH",
    headers: { Authorization: `JWT ${amoToken(AMO_JWT_ISSUER, AMO_JWT_SECRET)}`, "Content-Type": "application/json" },
    body: JSON.stringify(listingUpdate()),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`AMO answered ${response.status}: ${text}`);
  console.log(`Firefox listing name: ${JSON.parse(text).name["en-US"]}`);
}
