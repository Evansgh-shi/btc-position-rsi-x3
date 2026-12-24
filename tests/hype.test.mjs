import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { annualize, contract, DAY, isHype, regime, summarize, valuation } from "../lib/hype-model.mjs";

test("equal revenues annualize to the same total; a recent day has twice the weight of 60 days ago", () => {
  const revenue = Array(365).fill(10);
  const flat = annualize(revenue);
  assert.ok(flat.every(x=>Math.abs(x-3650)<1e-8));
  revenue[364] += 90;
  const [short,medium,recent] = annualize(revenue);
  assert.equal(short,4745);
  assert.equal(medium,4015);
  revenue[364] -= 90;
  revenue[304] += 90;
  assert.ok(Math.abs(recent - flat[2] - 2*(annualize(revenue)[2]-flat[2])) < 1e-8);
  assert.throws(()=>annualize(revenue.slice(1)));
  assert.throws(()=>annualize(Array(365).fill(0)));
});

test("365 UTC days, no forward leakage, no gap filling or year reset", () => {
  const end = Date.UTC(2026,0,2);
  const rev = new Map(Array.from({length:729},(_,i)=>[end-i*DAY, 10]));
  const cap = new Map(Array.from({length:365},(_,i)=>[end-i*DAY, 3650 * (365-i)]));
  rev.set(end+DAY, 1e9);
  cap.set(end-365*DAY, 1e12);
  const v = valuation(rev,cap,end);
  assert.equal(v.start,"2025-01-03");
  assert.equal(v.date,"2026-01-02");
  assert.equal(v.trend[0],1);
  assert.equal(v.trend[364],365);
  assert.equal(v.composite.rank,100);
  rev.set(end,100);
  const changed = valuation(rev,cap,end);
  assert.deepEqual(changed.trend.slice(0,364),v.trend.slice(0,364));
  assert.equal(changed.composite.current,changed.factors.reduce((a,b)=>a+b.current,0)/3);
  cap.delete(end-DAY);
  assert.throws(()=>valuation(rev,cap,end),/Missing circulating cap/);
  rev.delete(end-728*DAY);
  assert.throws(()=>valuation(rev,cap,end),/Incomplete daily/);
});

test("percentile boundaries, midrank and Fed futures rollover",()=>{
  assert.equal(summarize(Array(365).fill(2)).rank,50);
  assert.equal(regime(20),"cheap");
  assert.equal(regime(20.001),"fair");
  assert.equal(regime(70),"fair");
  assert.equal(regime(70.001),"rich");
  const december = new Date("2026-12-31T23:00:00Z");
  assert.deepEqual(contract(december,1),{symbol:"ZQF27.CBT",month:"2027-01"});
  assert.deepEqual(contract(december,12),{symbol:"ZQZ27.CBT",month:"2027-12"});
});

test("published snapshot has a complete window; reject malformed signals",()=>{
  const x=JSON.parse(readFileSync("public/data/hype.json","utf8"));
  assert.ok(isHype(x));
  assert.ok(isHype({...x,rates:null,oi:null,usdc:null}));
  assert.ok(!isHype({...x,trend:x.trend.slice(1)}));
  assert.ok(!isHype({...x,oi:{date:x.date,value:150,total:100}}));
  assert.ok(!isHype({...x,rates:[null,null,null,null]}));
  assert.ok(!isHype({...x,cap:0}));
});
