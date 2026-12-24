import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { CAPE_LIMIT, CAPE_SOURCE, isValuation, priceReferences } from "../lib/sp500-model.mjs";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function parseCape(html) {
  const rows = [...html.matchAll(/<tr>\s*<td>([A-Z][a-z]{2}) (\d{4})<\/td>\s*<td[^>]*>\s*(\d+(?:\.\d+)?)x\s*<\/td>/g)]
    .flatMap(([, month, year, value]) => months.includes(month) ? [{ month: `${year}-${String(months.indexOf(month) + 1).padStart(2, "0")}`, value: Number(value) }] : [])
    .sort((a, b) => b.month.localeCompare(a.month));
  if (rows.length < 12 || new Set(rows.map(r => r.month)).size !== rows.length) throw new Error("Unexpected Shiller CAPE monthly table");
  return { cape: rows[0].value, capeMonth: rows[0].month, lastCapeResetMonth: rows.find(r => r.value < CAPE_LIMIT)?.month ?? null };
}

export function parseCloses(csv) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (header.replace(/^\uFEFF/, "") !== "observation_date,SP500" && header !== "DATE,SP500") throw new Error("Unexpected FRED SP500 schema");
  const closes = rows.flatMap(row => {
    const [date, value] = row.split(",");
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error("Invalid SP500 close date");
    if (value === "" || value === ".") return [];
    const close = Number(value);
    if (!Number.isFinite(close) || close <= 0) throw new Error("Invalid SP500 close");
    return [{ date, close }];
  });
  if (closes.some((p, i) => i > 0 && p.date <= closes[i - 1].date)) throw new Error("Unordered SP500 closes");
  return closes;
}

async function getText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
  return response.text();
}

export async function refreshSp500() {
  const now = Date.now();
  const from = new Date(now - 1100 * 86400000).toISOString().slice(0, 10);
  const [html, csv] = await Promise.all([getText(CAPE_SOURCE), getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500&cosd=${from}`)]);
  const snapshot = { ...parseCape(html), ...priceReferences(parseCloses(csv)), checkedAt: new Date(now).toISOString() };
  if (!isValuation(snapshot) || snapshot.closeDate > snapshot.checkedAt.slice(0, 10) || snapshot.capeMonth > snapshot.checkedAt.slice(0, 7)
    || now - Date.parse(snapshot.closeDate) > 6 * 86400000 || now - Date.parse(snapshot.capeMonth + "-01") > 62 * 86400000) {
    throw new Error("Invalid or stale valuation inputs");
  }
  // Publish only current references and the calculated window summary, never the source series.
  mkdirSync("public/data", { recursive: true });
  writeFileSync("public/data/sp500.json.tmp", JSON.stringify(snapshot) + "\n");
  renameSync("public/data/sp500.json.tmp", "public/data/sp500.json");
  console.log(JSON.stringify({ valuation: snapshot }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await refreshSp500();
