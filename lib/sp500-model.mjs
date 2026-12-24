export const CAPE_LIMIT = 35;
export const WINDOW = 252;
export const DAILY_BUDGET = 50;
export const CAPE_SOURCE = "https://flashfinanceusa.com/data/markets/shiller-pe-cape-ratio/";
export const CLOSE_SOURCE = "https://fred.stlouisfed.org/series/SP500";
export const CASH_RULES = [
  { id: "normal", from: null, daily: 50, release: 100 },
  { id: "wait", from: 0, daily: 0, release: 0 },
  { id: "five", from: 5, daily: 25, release: 20 },
  { id: "ten", from: 10, daily: 50, release: 50 },
  { id: "fifteen", from: 15, daily: 50, release: 70 },
  { id: "twenty", from: 20, daily: 50, release: 100 },
];

export function drawdownPct(close, high) {
  return 100 * ((high - close) / high);
}

export function cashRule(cape, close, high) {
  if (cape < CAPE_LIMIT) return CASH_RULES[0];
  return CASH_RULES.slice(1).findLast(rule => close <= high * (100 - rule.from) / 100);
}

export function priceReferences(rows) {
  if (rows.length < WINDOW) throw new Error("Fewer than 252 confirmed closes");
  const last = rows.at(-1);
  const window = rows.slice(-WINDOW);
  const high = window.reduce((best, p) => p.close >= best.close ? p : best);
  let lastHighReset = null;
  for (let i = WINDOW - 1; i < rows.length; i++) {
    const point = rows[i];
    if (rows.slice(i - WINDOW + 1, i).every(p => point.close >= p.close)) lastHighReset = point.date;
  }
  return { close: last.close, closeDate: last.date, high: high.close, highDate: high.date, lastHighReset };
}

export function isValuation(value) {
  const day = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
  return !!value && Number.isFinite(value.cape) && value.cape > 0 && /^\d{4}-(0[1-9]|1[0-2])$/.test(value.capeMonth)
    && Number.isFinite(value.close) && value.close > 0 && Number.isFinite(value.high) && value.high >= value.close
    && day(value.closeDate) && day(value.highDate) && value.highDate <= value.closeDate
    && (value.lastHighReset === null || (day(value.lastHighReset) && value.lastHighReset <= value.closeDate))
    && (value.lastCapeResetMonth === null || (/^\d{4}-(0[1-9]|1[0-2])$/.test(value.lastCapeResetMonth) && value.lastCapeResetMonth <= value.capeMonth))
    && typeof value.checkedAt === "string" && Number.isFinite(Date.parse(value.checkedAt));
}
