import test from "node:test";
import assert from "node:assert/strict";
import { rsi, wolfyWave, arcsineArea, weightedAllocation, buildMarketData, isMarketData } from "../lib/market-model.mjs";

test("Wilder RSI matches a reference series", () => {
  const series = [44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28,46.00];
  assert.ok(Math.abs(rsi(series.slice(0, 15)) - 70.464135) < .00001);
  assert.ok(Math.abs(rsi(series) - 66.249619) < .00001);
  assert.equal(rsi([1,2,3]), null);
  assert.equal(rsi(Array(20).fill(5)), 50);
});

test("WWI hits the documented low, halving and high and repeats every 210k blocks", () => {
  assert.deepEqual(wolfyWave(761250), {wwi:0,wavePhase:"rising"});
  assert.deepEqual(wolfyWave(840000), {wwi:.5,wavePhase:"rising"});
  assert.deepEqual(wolfyWave(918750), {wwi:1,wavePhase:"falling"});
  assert.deepEqual(wolfyWave(945000), {wwi:.5,wavePhase:"falling"});
  assert.deepEqual(wolfyWave(971250), wolfyWave(761250));
  assert.throws(()=>wolfyWave(-1),/区块/);
});

test("arcsine area normalizes to 1, is symmetric, and clips at ±70", () => {
  assert.equal(arcsineArea(-100), 0);
  assert.equal(arcsineArea(-70), 0);
  assert.equal(arcsineArea(-35), 1/3);
  assert.equal(arcsineArea(0), 0.5);
  assert.ok(Math.abs(arcsineArea(35) - 2/3) < 1e-12);
  assert.equal(arcsineArea(70), 1);
  assert.equal(arcsineArea(100), 1);
  for (let x=-100; x<=100; x++) {
    assert.ok(arcsineArea(x) <= arcsineArea(x+1));
    assert.ok(Math.abs(arcsineArea(x) + arcsineArea(-x) - 1) < 1e-12);
  }
});

test("80/20 weights add directly without a fixed base, and use the full 0–100 scale", () => {
  assert.deepEqual(weightedAllocation(0,0,0), {marketContribution:80,cycleContribution:20,position:100});
  assert.deepEqual(weightedAllocation(100,100,1), {marketContribution:0,cycleContribution:0,position:0});
  assert.deepEqual(weightedAllocation(50,50,.5), {marketContribution:40,cycleContribution:10,position:50});
  assert.equal(weightedAllocation(0,0,1).position,80);
  assert.equal(weightedAllocation(100,100,0).position,20);
  assert.equal(weightedAllocation(72.24813774557848,59,.9949777777777777).position.toFixed(2), "28.32");
  assert.equal(weightedAllocation(24.829883364940017,2,.04884444444444445).position.toFixed(2), "99.02");
});

function fixture() {
  const day = 86400000, start = Date.UTC(2023, 0, 1), count = 1000;
  const now = start + (count - 1) * day + 3600000;
  const daily = Array.from({length:count}, (_, i) => [start+i*day,0,0,0,String(40000+i*10+3000*Math.sin(i/30))]);
  const fearItems = Array.from({length:400}, (_, i) => ({timestamp:String((start+(count-1-i)*day)/1000),value:String(30+i%40)}));
  const ticker = {lastPrice:daily.at(-1)[4],priceChangePercent:'1.2',highPrice:'60000',lowPrice:'40000',closeTime:now};
  const fearLatest={timestamp:now/1000,value:30};
  const blockHeights=new Map(daily.slice(0,-1).map(([time],i)=>[time,800000+144*i]));
  const chainTip={height:800000+144*(count-1),observedAt:now,source:'mempool.space'};
  return { daily, fearItems, fearLatest, blockHeights, chainTip, ticker, fetchedAt:now, endpoint:'test' };
}

test("historical positions do not use future prices or fear values", () => {
  const f = fixture(), a = buildMarketData(f);
  f.daily.at(-1)[4] = '99999'; f.ticker.lastPrice = '99999'; f.fearItems[0].value = '99'; f.fearLatest.value = 99;
  const b = buildMarketData(f);
  assert.deepEqual(a.history.slice(0,-1), b.history.slice(0,-1));
  assert.notEqual(a.current.position, b.current.position);
  assert.ok(isMarketData(a));
  assert.ok(a.history.length > 366, "history must no longer be capped at one year");
});

test("invalid, stale or missing data cannot become a valid position", () => {
  const f=fixture();
  assert.throws(() => buildMarketData({...f,fearItems:[]}), /恐贪/);
  assert.throws(() => buildMarketData({...f,ticker:{...f.ticker,closeTime:0}}), /过期/);
  assert.throws(() => buildMarketData({...f,daily:f.daily.slice(0,300)}), /不足/);
  assert.equal(isMarketData({meta:{degraded:true}}), false);
  assert.throws(() => buildMarketData({...f,fearLatest:{...f.fearLatest,timestamp:f.fearLatest.timestamp-7201}}), /当前恐贪/);
  assert.throws(() => buildMarketData({...f,fearLatest:{...f.fearLatest,timestamp:f.fearLatest.timestamp+1}}), /当前恐贪/);
  assert.throws(() => buildMarketData({...f,chainTip:{...f.chainTip,observedAt:0}}), /区块数据/);
});

test('pre-CMC dates retain price but never contain fabricated allocation', () => {
  const f=fixture(), data=buildMarketData(f), first=data.meta.fearHistoryStart;
  const early=data.history.filter(p=>p.date<first);
  assert.ok(early.length>0);
  for(const p of early){assert.ok(p.price>0);assert.equal(p.position,null);assert.equal(p.fear,null);assert.equal(p.marketContribution,null);assert.ok(Number.isFinite(p.wwi));}
  assert.ok(data.history.filter(p=>p.date>=first).every(p=>p.position!==null));
  const invalid=structuredClone(data);invalid.history[0].position=50;
  assert.equal(isMarketData(invalid),false);
});

test('current allocation uses live CMC value without rewriting completed daily history', () => {
  const f=fixture(), a=buildMarketData(f);
  f.fearLatest.value=49;
  const b=buildMarketData(f);
  assert.deepEqual(a.history.slice(0,-1),b.history.slice(0,-1));
  assert.equal(b.current.fear,49);
  assert.equal(b.current.position, weightedAllocation(b.current.rsi,49,b.current.wwi).position);
  assert.equal(b.meta.fearUpdatedAt,new Date(f.fearLatest.timestamp*1000).toISOString());
  assert.equal(isMarketData({...b,meta:{...b.meta,schemaVersion:5}}),false);
  assert.equal(isMarketData({...b,meta:{...b.meta,modelId:'direct-linear-70-30-wwi'}}),false);
  assert.equal(isMarketData({...b,meta:{...b.meta,fearSourceId:'alternative'}}),false);
});

test('missing historical heights stay missing and a new tip updates only the latest point', () => {
  const f=fixture(), time=f.daily.at(-4)[0], date=new Date(time).toISOString().slice(0,10);
  f.blockHeights.delete(time);
  const a=buildMarketData(f), gap=a.history.find(p=>p.date===date);
  assert.ok(gap.fear>0);assert.equal(gap.wwi,null);assert.equal(gap.position,null);
  f.chainTip.height+=2;
  const b=buildMarketData(f);
  assert.deepEqual(a.history.slice(0,-1), b.history.slice(0,-1));
  assert.notEqual(a.current.position,b.current.position);
  const fake=structuredClone(b);fake.current.wwi+=.1;
  assert.equal(isMarketData(fake),false);
});
