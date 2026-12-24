export const WEIGHTS = [40,30,30];
export const CUTS = [10,20,70,90];
export const WINDOW = 80;
const positive = n => Number.isFinite(n) && n>0;

export function quarterIndex(tag) {
  const match = typeof tag==="string" && tag.match(/^(20\d\d)-Q([1-4])$/);
  return match ? Number(match[1])*4 + Number(match[2])-1 : NaN;
}
export function quarterName(q) {
  return Math.floor(q/4)+"-Q"+(q%4+1);
}
export function quarterOf(date) {
  return date.getUTCFullYear()*4 + Math.floor(date.getUTCMonth()/3);
}

// The normal CAPE and fixed gold stock are common constants on both sides
// of each relative valuation. They cancel when converting past ratios to USD/oz.
export function denominators({equity,cape,m2}) {
  if (![equity,cape,m2].every(positive)) throw new Error("Invalid factor input");
  return [equity/Math.sqrt(cape),equity/cape,m2];
}

export function isGold(x) {
  if (!x || x.version!==2 || typeof x.checkedAt!=="string" || !Number.isFinite(Date.parse(x.checkedAt))) return false;
  const {spot,window:w}=x;
  return !!(spot && positive(spot.price) && typeof spot.asOf==="string" &&
    Number.isFinite(Date.parse(spot.asOf)) && Date.parse(spot.asOf)<=Date.parse(x.checkedAt)+60000 &&
    w && quarterIndex(w.period)<quarterOf(new Date(x.checkedAt)) && quarterIndex(w.period)>=2025*4 &&
    [w.equity,w.cape,w.m2,w.gdp].every(positive) &&
    Array.isArray(w.levels) && w.levels.length===3 && w.levels.every(row=>
      Array.isArray(row) && row.length===WINDOW && row.every((v,i)=>positive(v) && (!i || v>=row[i-1]))));
}

// Each historic quarter carries one equal vote within its factor. Use the
// same integer counts for spot scores and for inverting the step function.
export function calculateGold(data,options={}) {
  const w=data.window;
  const { price=data.spot.price,equity=w.equity,m2=w.m2,cape=w.cape }=options;
  if (!positive(price)) throw new Error("Invalid gold price");
  const current=denominators({equity,m2,cape}), base=denominators(w);
  const events=[];
  let votes=0;
  const factors=w.levels.map((samples,i)=>{
    const levels=samples.map(p=>Math.ceil(p*(current[i]/base[i])*100-1e-8)/100);
    const count=levels.filter(v=>price>=v).length;
    votes+=count*WEIGHTS[i];
    for(const level of levels) events.push({level,weight:WEIGHTS[i]});
    const quantile=q=>{
      const pos=q*(WINDOW-1), j=Math.floor(pos);
      return levels[j]+(levels[j+1]-levels[j])*(pos-j);
    };
    return {rank:count*100/WINDOW,points:count*WEIGHTS[i]/WINDOW,
      low:quantile(.2),median:quantile(.5),high:quantile(.7)};
  });
  events.sort((a,b)=>a.level-b.level);
  let cumulative=0;
  const cuts=[];
  for (const event of events) {
    cumulative+=event.weight;
    while (cuts.length<CUTS.length && cumulative>=CUTS[cuts.length]*WINDOW) cuts.push(event.level);
  }
  const score=votes/WINDOW;
  return {price,equity,m2,cape,buffett:100*equity/w.gdp,score,cuts,factors,tier:CUTS.filter(v=>score>=v).length};
}
