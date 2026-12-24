import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isGold, calculateGold, WEIGHTS, scaledRank } from "../lib/gold-model.mjs";
import { parseFlow,parseMarkets,parseMoney,parseReal,parseStock } from "../scripts/refresh-gold.mjs";

const gold=JSON.parse(readFileSync("public/data/gold.json","utf8"));
test("Validate dated gold snapshot and reject wrong denominators",()=>{
  assert.ok(isGold(gold));
  assert.ok(!isGold({...gold,flow:{...gold.flow,mine:0}}));
  assert.ok(!isGold({...gold,stock:{...gold.stock,period:"2028-Q6"}}));
  assert.ok(!isGold({...gold,spot:{...gold.spot,price:-1}}));
  assert.throws(()=>calculateGold(gold,{tonnes:0}));
});

test("Fixed stock case and dynamic price band",()=>{
  const options={price:3821,equity:157.8,bonds:160.7,tonnes:62400};
  const m=calculateGold(gold,options);
  assert.equal(m.tier,2);
  assert.equal(m.factors[0].ratio.toFixed(2),"2.41");
  assert.deepEqual(m.cuts.map(Math.round),[2381,3175,3969,4763,5557]);
  for (const [i,price] of m.cuts.entries()) assert.equal(calculateGold(gold,{...options,price}).tier,i+1);
  assert.deepEqual(calculateGold(gold,{...options,price:8000}).cuts,m.cuts);
  assert.deepEqual(calculateGold(gold,{...options,tonnes:124800}).cuts,m.cuts.map(v=>v/2));
  assert.deepEqual(calculateGold(gold,{...options,equity:315.6,bonds:321.4}).cuts,m.cuts.map(v=>v*2));
});

test("Four-factor ranking: yields add pressure and buying offsets it",()=>{
  assert.equal(WEIGHTS.reduce((a,b)=>a+b),100);
  const score=(value,net)=>calculateGold({...gold,real:{...gold.real,value},flow:{...gold.flow,net}}).score;
  assert.ok(score(2,500)>score(0,500));
  assert.ok(score(1,400)>score(1,900));
  assert.equal(scaledRank(2,[3,1]),50);
  assert.equal(scaledRank(2,[3,2,2,1]),50);
  assert.equal(scaledRank(-2,[3,1]),0);
  assert.equal(scaledRank(5,[3,1]),100);
});
test("WGC: take only the last four consecutive quarters; handle full-year publication",()=>{
  const html="<table>Q3'25 Q4'25 Q1'26 Q2'26 Q3'26 Mine Production 800 900 900 950 1000 1 2 Net Central Bank and Other Institutions 500 200 100 300 250 1 2 Gold</table>";
  assert.deepEqual(parseFlow(html),{period:"2026-Q3",mine:3750,net:850});
  assert.throws(()=>parseFlow(html.replace("Q2'26","Q1'26")));
  assert.deepEqual(parseFlow("<table>2024 2025 Annual change Mine production 3,600 3,700 1 Net Central banks &amp; Other inst. 950 880 4 Gold</table>"),{period:"2025-Q4",mine:3700,net:880});
});
test("Reject wrong series and mismatched market periods",()=>{
  assert.deepEqual(parseReal("observation_date,DFII10\n2026-11-25,2.2\n2026-11-26,."),{date:"2026-11-25",value:2.2});
  assert.throws(()=>parseReal("observation_date,DGS10\n2026-11-25,4"));
  assert.throws(()=>parseMarkets("Global fixed income debt outstanding rose to $160.7 trillion in 2025. Global equity market capitalization rose to $157.8 trillion in 2024."));
  assert.throws(()=>parseMoney("empty"));
  assert.throws(()=>parseStock("empty"));
});
