// Trillions of USD, metric tonnes and USD per troy ounce.
export const OUNCES = 1e6 / 31.1034768;
export const WEIGHTS = [40, 25, 20, 15];
export const CUTS = [1.5, 2, 2.5, 3, 3.5];

// Fixed 62,400 t proxy for historical private investment stock, NOT actual
// year-by-year holdings. Dec gold & money: Voima; markets: SIFMA tables 1/3;
// real yield: last DFII10; purchases and mining: WGC annual reports.
// year, gold, money, equities, bonds, real %, official net purchases, mine output
const samples = [
  [2015,1068.25,83.325,68.6054,84.6159,.73,576.5,3233.0],
  [2016,1151.40,86.683,71.5829,87.6099,.50,389.8,3263.0],
  [2017,1261.26,97.361,87.6995,95.8524,.44,374.8,3318.9],
  [2018,1247.92,98.811,76.8216,103.6047,.98,656.2,3509.3],
  [2019,1476.04,105.086,91.7761,109.3683,.15,668.5,3531.8],
  [2020,1855.96,122.308,109.1773,127.9737,-1.06,255.0,3474.7],
  [2021,1786.65,130.081,124.6007,132.9222,-1.04,450.1,3568.9],
  [2022,1797.41,129.249,104.9297,133.6595,1.58,1081.9,3624.8],
  [2023,2034.70,134.517,120.9181,141.8444,1.72,1050.8,3644.1],
  [2024,2640.61,136.456,132.6553,145.3083,2.24,1092.4,3650.4],
  [2025,4313.94,151.777,157.7709,160.7041,1.93,863.3,3671.6],
];

const cap = (price, tonnes) => price * tonnes * OUNCES / 1e12;
const reference = samples.map(([,price,money,stocks,bonds,real,net,mine]) => {
  const value = cap(price,62400);
  return [value*100/(stocks+bonds),value*100/money,real,net*100/mine];
});

export function scaledRank(value, history) {
  const sorted = [...history].sort((a,b)=>a-b);
  const top = sorted.length - 1;
  if (value < sorted[0]) return 0;
  if (value > sorted[top]) return 100;
  const i = sorted.findIndex(x=>x>=value);
  if (value === sorted[i]) return (i+sorted.lastIndexOf(value))*50/top;
  return (i-1+(value-sorted[i-1])/(sorted[i]-sorted[i-1]))*100/top;
}

export function calculateGold(data, options = {}) {
  const { price = data.spot.price, equity = data.markets.equity, bonds = data.markets.bonds,
    tonnes = data.stock.bars + data.stock.etf + data.stock.otc } = options;
  if (![price,equity,bonds,tonnes].every(n=>Number.isFinite(n) && n>0)) throw new Error("Invalid scenario");
  const assets = equity + bonds;
  const value = cap(price,tonnes);
  const ratios = [100*value/assets,100*value/data.money.value,data.real.value,100*data.flow.net/data.flow.mine];
  const factors = ratios.map((ratio,i) => {
    const rank = scaledRank(ratio,reference.map(row=>row[i]));
    // Stronger official demand offsets pressure; higher real yields increase it.
    const points = (i===3 ? 100-rank : rank) * WEIGHTS[i]/100;
    return { ratio, rank, points };
  });
  const score = factors.reduce((sum,f)=>sum+f.points,0);
  const cuts = CUTS.map(p => p/100 * assets * 1e12 / (tonnes * OUNCES));
  return { price, equity, bonds, tonnes, assets, value, factors, score, cuts, tier:cuts.filter(p=>price>=p).length };
}

const between = (x,a,b) => Number.isFinite(x) && x>=a && x<=b;
const day = x => typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
const quarter = s => typeof s === "string" && /^20\d\d-Q[1-4]$/.test(s);
export function isGold(x) {
  if (!x || x.version !== 1 || typeof x.checkedAt !== "string" || !Number.isFinite(Date.parse(x.checkedAt))) return false;
  const {spot,markets,money,real,stock,flow}=x;
  const date = x.checkedAt.slice(0,10);
  const period = date.slice(0,4)+"-Q"+Math.ceil(Number(date.slice(5,7))/3);
  return !!(spot && markets && money && real && stock && flow
    && between(spot.price,100,100000) && typeof spot.asOf==="string" && Number.isFinite(Date.parse(spot.asOf))
    && Date.parse(spot.asOf)<=Date.parse(x.checkedAt)+60000
    && day(real.date) && real.date<=date && between(real.value,-20,30)
    && day(money.month+"-01") && money.month<=date.slice(0,7) && between(money.value,50,1000)
    && Number.isInteger(markets.year) && markets.year>=2025 && markets.year<Number(date.slice(0,4))
    && between(markets.equity,30,1500) && between(markets.bonds,30,1500)
    && quarter(stock.period) && stock.period<=period && between(stock.bars,10000,150000)
    && between(stock.etf,100,50000) && between(stock.otc,0,50000)
    && quarter(flow.period) && flow.period<=period && between(flow.net,-5000,5000) && between(flow.mine,1000,8000));
}
