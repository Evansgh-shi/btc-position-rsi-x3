import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isGold, calculateGold, denominators, WINDOW, quarterName, quarterOf } from "../lib/gold-model.mjs";

const file="public/data/gold.json";
const published="https://evansgh-shi.github.io/btc-position-rsi-x3/data/gold.json";
const feeds=["BOGZ1FL883164113Q","M2SL","GDP"];
const urls=[
  ...feeds.map(id=>"https://fred.stlouisfed.org/graph/fredgraph.csv?id="+id+"&cosd=2005-01-01"),
  "https://raw.githubusercontent.com/datasets/s-and-p-500/main/data/data.csv",
  "https://raw.githubusercontent.com/datasets/gold-prices/main/data/monthly.csv"
];

async function get(url) {
  const r=await fetch(url,{signal:AbortSignal.timeout(16000),headers:{"User-Agent":"Mozilla/5.0 (compatible; valuation-dashboard/1)"}});
  if (!r.ok) throw new Error(new URL(url).hostname+" HTTP "+r.status);
  return r.text();
}

export function series(csv,column) {
  const [first,...lines]=csv.trim().split(/\r?\n/);
  const headers=first.replace(/^\uFEFF/,"").split(",");
  const col=headers.indexOf(column);
  if (col<1 || !/^(observation_date|date)$/i.test(headers[0])) throw new Error("Wrong data series: "+column);
  const values=new Map();
  for (const line of lines) {
    const parts=line.split(",");
    const month=parts[0].slice(0,7);
    if (!/^\d{4}-(0[1-9]|1[012])(?:-01)?$/.test(parts[0]) || values.has(month)) throw new Error("Unexpected month: "+month);
    const value=Number(parts[col]);
    if (Number.isFinite(value) && value>0) values.set(month,value);
  }
  return values;
}
function month(q,offset=0) {
  return new Date(Date.UTC(Math.floor(q/4),3*(q%4)+offset,1)).toISOString().slice(0,7);
}

export function buildWindow([equities,money,gdp,capes,gold],date) {
  const macro=q=>({
    equity:equities.get(month(q))/1e6,
    m2:money.get(month(q,2))/1000,
    cape:capes.get(month(q,2))
  });
  // A quarter-end gold observation is paired with the preceding quarter's
  // equity, M2 and CAPE. Current spot never enters the historical sample.
  const latest=quarterOf(date)-1;
  for(let end=latest;end>=latest-2;end--) {
    const current=macro(end);
    const output=gdp.get(month(end))/1000;
    if (![...Object.values(current),output,gold.get(month(end,2))].every(v=>Number.isFinite(v)&&v>0)) continue;
    const today=denominators(current);
    const levels=[[],[],[]];
    for(let q=end-WINDOW;q<end;q++) {
      const historic=denominators(macro(q));
      const price=gold.get(month(q+1,2));
      if (!price) throw new Error("Missing gold month "+month(q+1,2));
      levels.forEach((a,i)=>a.push(+(price*today[i]/historic[i]).toFixed(6)));
    }
    levels.forEach(a=>a.sort((a,b)=>a-b));
    return { period:quarterName(end), ...current, gdp:output, levels };
  }
  throw new Error("No complete recent quarter");
}

async function collectWindow() {
  const names=[...feeds,"PE10","Price"];
  return buildWindow(await Promise.all(urls.map(async (url,i)=>series(await get(url),names[i]))),new Date());
}
async function collectSpot() {
  const x=JSON.parse(await get("https://api.gold-api.com/price/XAU"));
  if (x.symbol!=="XAU" || x.currency!=="USD" || !(x.price>0) || !Number.isFinite(x.price)) throw new Error("Wrong quote");
  return {price:+x.price.toFixed(2),asOf:new Date(x.updatedAt).toISOString()};
}
export async function refreshGold() {
  const local=JSON.parse(readFileSync(file,"utf8"));
  let prior=isGold(local)?local:null;
  if(process.env.GITHUB_ACTIONS) {
    try {
      const last=JSON.parse(await get(published));
      if (isGold(last) && (!prior || last.checkedAt>prior.checkedAt)) prior=last;
    } catch { /* The validated export can also seed a release. */ }
  }
  const today=new Date().toISOString().slice(0,10);
  const needWindow=prior?.windowCheckedOn!==today;
  const [quote,history]=await Promise.allSettled([collectSpot(),needWindow?collectWindow():null]);
  const next={...prior,version:2,checkedAt:new Date().toISOString()};
  if (history.status==="rejected") console.warn("Gold history:",history.reason.message);
  else if(history.value && (!prior || history.value.period>=prior.window.period)) {
    next.window=history.value;
    next.windowCheckedOn=today;
  }
  if (quote.status==="rejected") console.warn("Gold spot:",quote.reason.message);
  else if(quote.value.asOf<=next.checkedAt && (!prior || quote.value.asOf>=prior.spot.asOf)) next.spot=quote.value;
  // Reuse the previous on-disk quote only during the v1 to v2 migration.
  if (!next.spot && local.version===1 && local.spot) next.spot={...local.spot,price:+local.spot.price.toFixed(2)};
  if (!isGold(next)) throw new Error("No complete gold snapshot");
  writeFileSync(file+".tmp",JSON.stringify(next)+"\n");
  renameSync(file+".tmp",file);
  const {score,cuts,factors}=calculateGold(next);
  console.log(JSON.stringify({gold:next.spot,quarter:next.window.period,score,cuts,factors}));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await refreshGold();
