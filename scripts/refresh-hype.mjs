import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DAY, WINDOW, contract, isHype, iso, valuation } from "../lib/hype-model.mjs";

const file = "public/data/hype.json";
const published = "https://evansgh-shi.github.io/btc-position-rsi-x3/data/hype.json";
const gecko = "https://api.coingecko.com/api/v3/coins/hyperliquid";
const llama = "https://api.llama.fi";
const today = Math.floor(Date.now() / DAY) * DAY;
const headers = { "User-Agent": "Mozilla/5.0 (compatible; valuation-dashboard/1)" };

async function json(url) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(res.status + " " + new URL(url).hostname);
  return res.json();
}

function daily(rows, scale = 1000) {
  return new Map(rows.filter(([time]) => (time * scale) % DAY === 0).map(([time, value]) => [time * scale, value]));
}

async function core() {
  const [fees, market] = await Promise.all([
    json(llama + "/summary/fees/hyperliquid?dataType=dailyRevenue&excludeTotalDataChartBreakdown=true"),
    json(gecko + "/market_chart?vs_currency=usd&days=365&interval=daily")
  ]);
  const rev = daily(fees.totalDataChart);
  const caps = daily(market.market_caps, 1);
  const prices = daily(market.prices, 1);
  const end = [today-DAY,today-2*DAY,today-3*DAY].find(t => rev.get(t) > 0 && prices.get(t) > 0 && caps.get(t) > 0);
  if (!end) throw new Error("No recent complete UTC day");
  // The chart typically includes today in its 365 points. Request exact missing dates, not a 364-day substitute.
  const missing = Array.from({length:WINDOW}, (_,i) => end - i*DAY).filter(t => !(caps.get(t) > 0));
  if (missing.length > 3) throw new Error("Incomplete market cap history");
  for (const t of missing) {
    const date = iso(t).split("-").reverse().join("-");
    const point = await json(gecko + "/history?date=" + date + "&localization=false");
    caps.set(t, point.market_data.market_cap.usd);
  }
  return { ...valuation(rev, caps, end), price: prices.get(end) };
}

async function openInterest() {
  const [protocol, market] = await Promise.all([
    json(llama + "/summary/open-interest/hyperliquid-perps"),
    json(llama + "/overview/open-interest?excludeTotalDataChartBreakdown=true")
  ]);
  const own = daily(protocol.totalDataChart), total = daily(market.totalDataChart);
  const t = [today-DAY,today-2*DAY,today-3*DAY].find(d => own.get(d) > 0 && total.get(d) >= own.get(d));
  if (!t) throw new Error("No matching daily OI");
  return { date:iso(t), value:own.get(t), total:total.get(t) };
}

async function balances() {
  const chain = await json("https://stablecoins.llama.fi/stablecoincharts/Hyperliquid?stablecoin=2");
  const amounts = daily(chain.map(row => [+row.date, row.totalCirculating?.peggedUSD]));
  const t = [today-DAY,today-2*DAY,today-3*DAY].find(d => [0,7,30].every(n => amounts.get(d - n*DAY) > 0));
  if (!t) throw new Error("Incomplete USDC readings");
  const value = amounts.get(t);
  return { date: iso(t), value, week: value - amounts.get(t - 7*DAY), month: value - amounts.get(t - 30*DAY) };
}

async function futures() {
  return Promise.all([1,3,6,12].map(async offset => {
    const { symbol, month } = contract(new Date(today), offset);
    const data = await json("https://query1.finance.yahoo.com/v8/finance/chart/" + symbol + "?interval=1d&range=1mo");
    const meta = data.chart.result[0].meta;
    if (meta.symbol !== symbol || !Number.isFinite(meta.regularMarketPrice) || Math.abs(100 - meta.regularMarketPrice) >= 30
      || Math.abs(Date.now() - meta.regularMarketTime * 1000) > 7*DAY) throw new Error("Invalid or stale " + symbol);
    return { offset, month, date:iso(meta.regularMarketTime * 1000), rate:+(100 - meta.regularMarketPrice).toFixed(4) };
  }));
}

async function attempt(label, work) {
  try { return await work(); }
  catch (error) { console.warn("HYPE " + label + ": " + error.message); return null; }
}

export async function refreshHype() {
  const local = await attempt("local", () => JSON.parse(readFileSync(file,"utf8")));
  const [remote, model, oi, usdc, rates] = await Promise.all([
    attempt("prior snapshot", () => json(published)), attempt("valuation",core),
    attempt("open interest",openInterest), attempt("balances",balances), attempt("rates",futures)
  ]);
  const last = [local,remote].filter(isHype).sort((a,b) => b.date.localeCompare(a.date) || b.checkedAt.localeCompare(a.checkedAt))[0];
  if (!model && !last) throw new Error("No validated HYPE data");
  const newer = (a,b) => a && (!b || a.date >= b.date) ? a : b ?? null;
  const snapshot = { version:1, ...newer(model,last),
    oi:newer(oi,last?.oi), usdc:newer(usdc,last?.usdc), rates:rates ?? last?.rates ?? null,
    checkedAt:new Date().toISOString() };
  if (!isHype(snapshot)) throw new Error("Invalid HYPE snapshot");
  writeFileSync(file + ".tmp", JSON.stringify(snapshot) + "\n");
  renameSync(file + ".tmp", file);
  console.log(JSON.stringify({ hype:snapshot.date, start:snapshot.start, composite:snapshot.composite,
    incomes:snapshot.incomes, oi:snapshot.oi, usdc:snapshot.usdc, rates:snapshot.rates }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await refreshHype();
