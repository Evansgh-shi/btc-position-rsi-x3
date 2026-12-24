import test from "node:test";
import assert from "node:assert/strict";
import { cashRule, drawdownPct, isValuation, priceReferences } from "../lib/sp500-model.mjs";
import { parseCape, parseCloses } from "../scripts/refresh-sp500.mjs";

test("CAPE overrides drawdown below 35; high-valuation tiers include their lower boundaries", () => {
  assert.equal(cashRule(34.99, 100, 100).id, "normal");
  assert.equal(cashRule(34.99, 100, 100).multiple, 2);
  for (const [close, daily, release] of [[95.01,0,0],[95,1,20],[90.01,1,20],[90,2,50],[85,2,70],[80,2,100]]) {
    const rule = cashRule(35, close, 100);
    assert.deepEqual([rule.multiple,rule.release],[daily,release]);
  }
  assert.equal(drawdownPct(95,100),5);
  assert.equal([.2,.5,.7,1].reduce((left,release) => left*(1-release),10000),0);
});

test("252-session lookback uses closes only and an expired high does not itself reset the cycle", () => {
  const rows = Array.from({length:256}, (_,i) => ({ date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10), close:100-i/100 }));
  rows[255].close = 96;
  assert.throws(() => priceReferences(rows.slice(0,251)), /252/);
  const data = priceReferences(rows);
  assert.equal(data.high,rows[4].close);
  assert.equal(data.highDate,rows[4].date);
  assert.equal(data.lastHighReset,null);
  const reset = priceReferences([...rows,{ date:"2026-01-01",close:101 }]);
  assert.equal(reset.lastHighReset,"2026-01-01");
  assert.ok(isValuation({...reset,cape:36,capeMonth:"2026-01",lastCapeResetMonth:null,checkedAt:"2026-01-02T08:00:00.000Z"}));
});

test("source parsers reject invalid input and skip nontrading observations", () => {
  const dates = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  const html = dates.map((month,i) => `<tr><td>${month} 2026</td><td class="r mono">${i+30}.10x</td><td>irrelevant</td></tr>`).join("");
  assert.deepEqual(parseCape(html), {cape:41.1,capeMonth:"2026-12",lastCapeResetMonth:"2026-05"});
  assert.throws(() => parseCape("<html/>"));
  assert.deepEqual(parseCloses("observation_date,SP500\n2026-01-01,\n2026-01-02,100\n2026-01-05,."), [{date:"2026-01-02",close:100}]);
  assert.throws(() => parseCloses("observation_date,SP500\n2026-01-02,0"));
});
