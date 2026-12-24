import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateGold, CUTS, isGold, WEIGHTS, WINDOW } from "../lib/gold-model.mjs";
import { buildWindow, series } from "../scripts/refresh-gold.mjs";

const data=JSON.parse(readFileSync("public/data/gold.json","utf8"));
test("require all three 80-quarter windows, valid units and a lagged period",()=>{
  assert.ok(isGold(data));
  assert.deepEqual(WEIGHTS,[40,30,30]);
  assert.deepEqual(CUTS,[10,20,70,90]);
  for(const patch of [{levels:[]},{period:"2099-Q4"},{m2:0},{equity:-1},{cape:null},{gdp:0}])
    assert.ok(!isGold({...data,window:{...data.window,...patch}}));
  assert.throws(()=>calculateGold(data,{cape:0}));
  assert.throws(()=>calculateGold(data,{price:NaN}));
});

test("thresholds are the first cent reaching the weighted score; no break at 50",()=>{
  for(const changes of [{},{m2:25},{cape:20,equity:50}]) {
    const model=calculateGold(data,changes);
    assert.equal(model.cuts.length,4);
    for(const [i,price] of model.cuts.entries()){
      const before=calculateGold(data,{...changes,price:price-.01});
      const after=calculateGold(data,{...changes,price});
      assert.ok(before.score<CUTS[i] && after.score>=CUTS[i]);
      assert.equal(before.tier,i);
      assert.equal(after.tier,i+1);
      assert.deepEqual(before.cuts,after.cuts);
    }
    assert.equal(model.score,model.factors.reduce((s,f)=>s+f.points,0));
  }
});
test("CAPE affects the first two factors only; GDP is context only",()=>{
  const base=calculateGold(data);
  const changed=calculateGold(data,{cape:data.window.cape*4});
  assert.ok(Math.abs(changed.factors[0].median/base.factors[0].median-.5)<.0001);
  assert.ok(Math.abs(changed.factors[1].median/base.factors[1].median-.25)<.0001);
  assert.deepEqual(changed.factors[2],base.factors[2]);
  const money=calculateGold(data,{m2:data.window.m2*1.2});
  assert.deepEqual(money.factors.slice(0,2),base.factors.slice(0,2));
  assert.notDeepEqual(money.cuts,base.cuts);
  const alt=calculateGold({...data,window:{...data.window,gdp:20}});
  assert.deepEqual(alt.cuts,base.cuts);
  assert.equal(alt.score,base.score);
  assert.notEqual(alt.buffett,base.buffett);
});
test("history is continuous, excludes the live quarter and uses previous-quarter denominators",()=>{
  const feeds=Array.from({length:5},()=>new Map());
  const date=new Date("2026-12-24T00:00:00Z");
  for(let i=0;i<=WINDOW+1;i++){
    const key=offset=>new Date(Date.UTC(2006,6+i*3+offset,1)).toISOString().slice(0,7);
    feeds[0].set(key(0),1e6*(i+1));
    feeds[1].set(key(2),1000*(i+1));
    feeds[2].set(key(0),35000);
    feeds[3].set(key(2),25);
    feeds[4].set(key(2),10*i);
  }
  const w=buildWindow(feeds,date);
  assert.equal(w.period,"2026-Q3");
  assert.equal(w.m2,81);
  assert.equal(w.equity,81);
  assert.ok(w.levels.flat().every(v=>v===810));
  feeds[4].delete("2018-03");
  assert.throws(()=>buildWindow(feeds,date),/Missing gold/);
});
test("missing input cannot be coerced to zero; require the correct series",()=>{
  assert.throws(()=>series("observation_date,GDP\n2026-01-01,35000","M2SL"));
  assert.equal(series("Date,Price\n2026-07,1\n2026-08,.\n2026-09,3","Price").size,2);
  assert.throws(()=>series("Date,Price\n2026-07,1\n2026-07,2","Price"));
});
