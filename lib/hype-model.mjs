export const DAY = 86400000;
export const WINDOW = 365;
export const HALF_LIFE = 60;
export const iso = ms => new Date(ms).toISOString().slice(0, 10);
const positive = n => Number.isFinite(n) && n > 0;
const validDate = s => typeof s === "string" && Number.isFinite(Date.parse(s)) && iso(Date.parse(s)) === s;

export function annualize(recent) {
  if (recent.length !== WINDOW || recent.some(v => !Number.isFinite(v) || v < 0)) throw new Error("Incomplete daily revenue");
  const runRate = n => recent.slice(-n).reduce((sum, value) => sum + value, 0) * WINDOW / n;
  let weighted = 0, weights = 0;
  for (const [i, revenue] of recent.entries()) {
    const weight = 2 ** ((i + 1 - WINDOW) / HALF_LIFE);
    weighted += weight * revenue;
    weights += weight;
  }
  const result = [runRate(30), runRate(90), weighted * WINDOW / weights];
  if (!result.every(positive)) throw new Error("Invalid revenue denominator");
  return result;
}

export function summarize(values) {
  if (values.length !== WINDOW || !values.every(positive)) throw new Error("Incomplete valuation window");
  const current = values.at(-1);
  const sorted = [...values].sort((a,b) => a - b);
  const at = q => {
    const index = q * (WINDOW - 1);
    const i = Math.floor(index);
    return sorted[i] + (sorted[i + 1] - sorted[i]) * (index - i);
  };
  // Midrank for ties, with the same 0..N-1 scale as interpolated percentiles.
  const rank = 100 * (sorted.indexOf(current) + sorted.lastIndexOf(current)) / (2 * (WINDOW - 1));
  return { current, rank, low: at(.2), median: at(.5), high: at(.7) };
}

export function valuation(revenue, caps, end) {
  // Keys are UTC day starts in milliseconds. Never fill gaps with another day's quote.
  const start = end - (WINDOW - 1) * DAY;
  const history = Array.from({length: 2 * WINDOW - 1}, (_,i) => revenue.get(start + (i + 1 - WINDOW) * DAY));
  const series = [[], [], [], []];
  let incomes;
  for (let i = 0; i < WINDOW; i++) {
    const cap = caps.get(start + i * DAY);
    if (!positive(cap)) throw new Error("Missing circulating cap on " + iso(start + i * DAY));
    incomes = annualize(history.slice(i, i + WINDOW));
    const ratios = incomes.map(v => cap / v);
    ratios.push((ratios[0] + ratios[1] + ratios[2]) / 3);
    ratios.forEach((v,j) => series[j].push(v));
  }
  return { start: iso(start), date: iso(end), cap: caps.get(end), incomes,
    factors: series.slice(0,3).map(summarize), composite: summarize(series[3]),
    trend: series[3].map(x => +x.toFixed(4)) };
}

export function regime(rank) {
  return rank <= 20 ? "cheap" : rank <= 70 ? "fair" : "rich";
}

export function contract(month, offset) {
  const date = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1));
  const code = "FGHJKMNQUVXZ"[date.getUTCMonth()];
  return { symbol: "ZQ" + code + String(date.getUTCFullYear()).slice(-2) + ".CBT", month: iso(date).slice(0,7) };
}

export function isHype(x) {
  const stats = s => s && [s.current,s.low,s.median,s.high].every(positive) && s.low <= s.median && s.median <= s.high
    && Number.isFinite(s.rank) && s.rank >= 0 && s.rank <= 100;
  const triple = v => Array.isArray(v) && v.length === 3;
  return !!x && x.version === 1 && validDate(x.start) && validDate(x.date)
    && Date.parse(x.date) - Date.parse(x.start) === (WINDOW - 1) * DAY
    && typeof x.checkedAt === "string" && Number.isFinite(Date.parse(x.checkedAt)) && x.date < x.checkedAt.slice(0,10)
    && positive(x.cap) && positive(x.price) && stats(x.composite)
    && triple(x.incomes) && x.incomes.every(positive) && triple(x.factors) && x.factors.every(stats)
    && x.factors.every((s,i) => Math.abs(s.current * x.incomes[i] / x.cap - 1) < 1e-7)
    && Math.abs(x.composite.current - x.factors.reduce((a,b) => a + b.current, 0)/3) < 1e-7
    && Array.isArray(x.trend) && x.trend.length === WINDOW && x.trend.every(positive)
    && Math.abs(x.trend.at(-1) - x.composite.current) <= .000051
    && (x.oi === null || (validDate(x.oi?.date) && positive(x.oi.value) && positive(x.oi.total) && x.oi.value <= x.oi.total))
    && (x.usdc === null || (validDate(x.usdc?.date) && positive(x.usdc.value) && [x.usdc.week,x.usdc.month].every(Number.isFinite)))
    && (x.rates === null || (Array.isArray(x.rates) && x.rates.length === 4 && validDate(x.rates[3]?.month + "-01") && x.rates.every((r,i) =>
      validDate(r?.date) && Number.isFinite(r.rate) && Math.abs(r.rate) < 30 && r.offset === [1,3,6,12][i]
      && r.month === contract(new Date(x.rates[3].month + "-01"), r.offset - 12).month)));
}
