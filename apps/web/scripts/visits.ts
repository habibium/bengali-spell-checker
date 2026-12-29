/** Prints the website's visit counts. Needs CLOUDFLARE_ACCOUNT_ID and a CLOUDFLARE_API_TOKEN with Account Analytics Read. */
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { days: { type: "string", default: "7" }, preview: { type: "boolean", default: false } } });
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1 || days > 92) throw new Error("--days must be a whole number from 1 to 92; Cloudflare keeps three months.");

const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !token) throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.");

const dataset = values.preview ? "bnspell_visits_preview" : "bnspell_visits";

async function query(select: string, where: string, limit = 15): Promise<{ name: string; count: number }[]> {
  const sql = `SELECT ${select} AS name, SUM(_sample_interval) AS count FROM ${dataset}
    WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND ${where}
    GROUP BY name ORDER BY count DESC LIMIT ${limit} FORMAT JSON`;
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: sql,
  });
  if (!response.ok) throw new Error(`Cloudflare answered ${response.status}: ${await response.text()}`);
  const { data } = (await response.json()) as { data: { name: string; count: number | string }[] };
  return data.map((row) => ({ name: row.name || "unknown", count: Number(row.count) }));
}

const view = "blob1 = 'view'";
// A page opened from another page of the site is part of the same visit.
const visit = `${view} AND blob4 != 'this site'`;
const dhaka = (format: string) => `formatDateTime(timestamp, '${format}', 'Asia/Dhaka')`;
const byName = (rows: { name: string; count: number }[]) => rows.sort((a, b) => a.name.localeCompare(b.name));

const [totals, visits, ...sections] = await Promise.all([
  query("blob1", "blob1 != ''"),
  query("blob1", visit),
  query(dhaka("%Y-%m-%d"), visit, 92).then(byName),
  query("blob4", visit),
  query("blob3", "blob1 = 'install'"),
  query("blob5", visit),
  query("blob2", view),
  query("blob6", visit),
  query("blob7", visit),
  query("blob8", visit),
  query(dhaka("%H:00"), visit, 24).then(byName),
]);

const total = (event: string) => totals.find((row) => row.name === event)?.count ?? 0;
console.log(`Last ${days} days: ${visits[0]?.count ?? 0} visits, ${total("view")} pages viewed, editor opened ${total("editor")} times, ${total("install")} install clicks`);

const titles = ["Visits per day", "Where visits came from", "Install clicks", "Country", "Pages viewed", "Browser", "System", "Device", "Visits by hour, Dhaka time"];
for (const [index, title] of titles.entries()) {
  console.log(`\n${title}`);
  const rows = sections[index]!;
  if (rows.length === 0) console.log("  none yet");
  for (const row of rows) console.log(`  ${String(row.count).padStart(7)}  ${row.name}`);
}
