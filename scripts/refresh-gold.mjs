import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isGold, calculateGold } from "../lib/gold-model.mjs";

const file = "public/data/gold.json";
const published = "https://evansgh-shi.github.io/btc-position-rsi-x3/data/gold.json";
const trends = "https://www.gold.org/goldhub/research/gold-demand-trends";
const plain = html => html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<[^>]+>/g," ").replace(/&(?:nbsp|emsp);/g," ").replace(/\s+/g," ");
const num = s => Number(s.replaceAll(",",""));
const day = 86400000;

export function parseStock(html) {
  const t=plain(html);
  const [,q,y] = t.match(/Total above-ground stock \(end-Q([1-4]) (20\d\d)\)/i) ?? [];
  const tonnes = re => {
    const value=t.match(re)?.[1];
    if (!value) throw new Error("Missing gold holding category");
    return num(value);
  };
  if (!y) throw new Error("Missing holdings date");
  return {period:y+"-Q"+q, bars:tonnes(/Bars and coins:\s*~?([\d,]+)t/i),
    etf:tonnes(/Gold ETFs:\s*~?([\d,]+)t/i),otc:tonnes(/OTC:\s*~?([\d,]+)t/i)};
}

export function parseMarkets(html) {
  const t=plain(html);
  const read = label => t.match(new RegExp(label+"[^$]{1,105}\\$([\\d.]+) trillion in (20\\d\\d)","i"));
  const bonds=read("global fixed income debt outstanding"),equity=read("global equity market capitalization");
  if (!bonds || !equity || bonds[2]!==equity[2]) throw new Error("Missing matching SIFMA totals");
  return {year:+bonds[2], equity:+equity[1], bonds:+bonds[1]};
}

export function parseMoney(html) {
  const rows=html.replace(/\\+n/g,"\n").split("month,world_usd_tn,gold_usd_oz,world_money_in_gold_mt")[1];
  if (!rows) throw new Error("Missing VTMI series");
  const latest=rows.split("\n").slice(1);
  let point;
  for (const row of latest) {
    if (!/^20\d\d-\d\d,[\d.]+,[\d.]+,[\d.]+$/.test(row)) break;
    const [month,value]=row.split(",");
    point = {month,value:+value};
  }
  if (!point) throw new Error("Missing global money");
  return point;
}

export function parseReal(csv) {
  const [header,...lines]=csv.trim().split(/\r?\n/);
  if (!/^(?:observation_date|DATE),DFII10$/.test(header)) throw new Error("Not DFII10");
  const last=lines.reverse().find(row=>/^\d{4}-\d\d-\d\d,-?\d+(\.\d+)?$/.test(row));
  if (!last) throw new Error("No real yields");
  const [date,value]=last.split(",");
  return {date,value:+value};
}

export function parseFlow(html) {
  const table = plain(html.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0] ?? "");
  const annual=table.match(/^\s*(20\d\d) (20\d\d) Annual/i);
  const quarters=[...table.matchAll(/Q([1-4])['’](\d\d)/g)].map(([,q,y])=>[2000+Number(y),Number(q)]);
  const [year,q]=quarters.at(-1) ?? [];
  const period=annual?annual[2]+"-Q4":year+"-Q"+q;
  if (annual ? +annual[1]+1!==+annual[2] : quarters.length!==5 || quarters.some(([y,n],i)=>y*4+n!==year*4+q-4+i))
    throw new Error("Expected annual totals or five consecutive quarters");
  const trailing = pattern => {
    const line=table.match(pattern)?.[1]?.trim().split(/\s+/).map(num);
    if (!line || line.length<(annual?2:5)) throw new Error("Missing WGC series");
    return annual ? line[1] : +line.slice(1,5).reduce((a,b)=>a+b,0).toFixed(2);
  };
  return {period, mine:trailing(/Mine production\s+([0-9,.\s-]+)/i),
    net:trailing(/Central banks? (?:&amp;|and|&) other (?:institutions|inst\.)\s+([0-9,.\s-]+)/i)};
}

async function get(url) {
  const r=await fetch(url,{signal:AbortSignal.timeout(18000),headers:{"User-Agent":"Mozilla/5.0 (compatible; valuation-dashboard/1)"}});
  if (!r.ok) throw new Error(new URL(url).hostname+" HTTP "+r.status);
  return r.text();
}

async function flowReport() {
  const index=await get(trends);
  const path=index.match(/href="(\/goldhub\/research\/gold-demand-trends\/gold-demand-trends-(?:q[1-4]|full-year)-20\d\d)"/)?.[1];
  if (!path) throw new Error("Missing WGC report");
  return parseFlow(await get("https://www.gold.org"+path));
}

const sources = {
  spot:async()=>{
    const x=JSON.parse(await get("https://api.gold-api.com/price/XAU"));
    if (x.symbol!=="XAU" || x.currency!=="USD") throw new Error("Wrong quote");
    return {price:x.price,asOf:new Date(x.updatedAt).toISOString()};
  },
  real:async()=>parseReal(await get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFII10&cosd="+new Date(Date.now()-45*day).toISOString().slice(0,10))),
  money:async()=>parseMoney(await get("https://www.voimagold.com/charts/")),
  stock:async()=>parseStock(await get("https://www.gold.org/goldhub/data/how-much-gold")),
  flow:flowReport,
  markets:async()=>parseMarkets(await get("https://www.sifma.org/research/reports/fact-book"))
};
const stamp = x => x?.asOf ?? x?.date ?? x?.month ?? x?.period ?? x?.year;
export async function refreshGold() {
  let prior;
  try { prior=JSON.parse(readFileSync(file,"utf8")); } catch { /* Initial collection. */ }
  if (!isGold(prior)) prior=null;
  if (process.env.GITHUB_ACTIONS) {
    try {
      const last=JSON.parse(await get(published));
      if (isGold(last) && (!prior || last.checkedAt>prior.checkedAt)) prior=last;
    } catch { /* Initial release or temporarily unavailable Pages. */ }
  }
  const next={...prior,version:1};
  const refreshed=[];
  // Check slower sources daily; always refresh spot. A failed source keeps its original observation date.
  const needMacro = !prior || prior.macroCheckedOn!==new Date().toISOString().slice(0,10);
  const keys=Object.keys(sources).filter(key=>needMacro || key==="spot" || key==="real");
  const results=await Promise.allSettled(keys.map(k=>sources[k]()));
  next.checkedAt=new Date().toISOString();
  results.forEach((result,i)=>{
    const key=keys[i];
    if (result.status==="rejected") return console.warn("Gold "+key+":",result.reason.message);
    const value=result.value;
    if (prior && (stamp(value)<stamp(prior[key]) || !isGold({...next,[key]:value}))) {
      console.warn("Gold: invalid or regressing "+key);
      return;
    }
    next[key]=value;
    refreshed.push(key);
  });
  if (needMacro && ["markets","money","stock","flow"].every(k=>refreshed.includes(k))) next.macroCheckedOn=next.checkedAt.slice(0,10);
  if (!isGold(next)) throw new Error("Incomplete gold snapshot: "+refreshed.join(","));
  writeFileSync(file+".tmp", JSON.stringify(next,null,2)+"\n");
  renameSync(file+".tmp",file);
  const model=calculateGold(next);
  console.log(JSON.stringify({gold:next.spot, refreshed, score:model.score, cuts:model.cuts}));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await refreshGold();
