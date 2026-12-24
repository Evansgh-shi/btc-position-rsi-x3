"use client";

import { useEffect, useState } from "react";
import { calculateGold, CUTS, WEIGHTS, isGold, type GoldData } from "../lib/gold-model.mjs";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const langKey = "btc-dashboard-language";
const fmt = (n:number,d=0)=>n.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
const usd = (n:number,d=0)=>"$"+fmt(n,d);
const pct = (n:number,d=2)=>fmt(n,d)+"%";
const trn = (n:number)=>usd(n,2)+"T";
const day = 86400000;
const urls = ["https://gold-api.com/assets/gold","https://www.sifma.org/research/reports/fact-book","https://www.voimagold.com/charts/","https://fred.stlouisfed.org/series/DFII10","https://www.gold.org/goldhub/data/how-much-gold","https://www.gold.org/goldhub/research/gold-demand-trends"];
const neutral = {spot:0, assets:0, stock:0, money:0, real:0, purchases:0};

export default function Gold({initial}:{initial:GoldData}) {
  const [data,setData] = useState(initial);
  const [lang,setLang] = useState<"zh"|"en">("zh");
  const [now,setNow] = useState(Date.parse(initial.checkedAt));
  const [delta,setDelta] = useState(neutral);
  const [open,setOpen] = useState(false);
  const zh = lang==="zh";
  const t = (cn:string,en:string)=>zh?cn:en;
  const title=t("黄金估值","Gold Valuation");

  useEffect(()=>{
    try {if (localStorage.getItem(langKey)==="en") setLang("en");} catch {}
    let mounted=true;
    const refresh=()=>{
      setNow(Date.now());
      const urls=new Set([new URL(base+"/data/gold.json",location.origin).href,"https://evansgh-shi.github.io/btc-position-rsi-x3/data/gold.json"]);
      for (const url of urls) void (async()=>{
        try {
          const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(7000)});
          if (!response.ok) return;
          const x:unknown=await response.json();
          if (mounted && isGold(x)) setData(prev=>x.checkedAt>prev.checkedAt && x.spot.asOf>=prev.spot.asOf ? x : prev);
        } catch { /* Keep the dated export while offline. */ }
      })();
    };
    refresh();
    const timer=window.setInterval(refresh,300000);
    return ()=>{mounted=false;window.clearInterval(timer);};
  },[]);
  useEffect(()=>{document.title=title+" · XAU/USD";document.documentElement.lang=zh?"zh-CN":"en";},[title,zh]);

  const actual=calculateGold(data);
  const active=Object.values(delta).some(v=>v!==0);
  const shifted=(x:number,change:number)=>x*(1+change/100);
  const state = {...data,real:{...data.real,value:data.real.value+delta.real/100},
    flow:{...data.flow,net:data.flow.net+delta.purchases},money:{...data.money,value:shifted(data.money.value,delta.money)}};
  const m=calculateGold(state,{
    price:shifted(actual.price,delta.spot),tonnes:shifted(actual.tonnes,delta.stock),
    equity:shifted(actual.equity,delta.assets),bonds:shifted(actual.bonds,delta.assets)
  });
  const bands=zh?["深度低估","偏低估","合理偏低","合理偏高","高估","显著高估"]:["Deep value","Undervalued","Lower fair range","Upper fair range","Overvalued","Very expensive"];
  const labels=zh?["投资金 / 全球股债","投资金 / 全球广义货币","美国 10 年实际利率","央行净购金 / 矿产金"]:["Gold / stocks + bonds","Gold / broad money","US 10Y real yield","Net official buying / mine supply"];
  const ages=[data.markets.year+"",data.money.month,data.real.date,data.flow.period+" · 4Q"];
  const fields: [keyof typeof neutral,string,number,number,number,string,string][]=[
    ["spot",t("现货金价","Spot price"),-60,100,1,"%",usd(m.price,2)],
    ["assets",t("全球股债规模","Stocks + bonds"),-30,40,1,"%",trn(m.assets)],
    ["stock",t("私人投资金存量","Private stock"),-30,30,1,"%",fmt(m.tonnes)+" t"],
    ["money",t("全球广义货币","Broad money"),-30,40,1,"%",trn(state.money.value)],
    ["real",t("美国实际利率","Real yield"),-400,400,5," bp",pct(state.real.value)],
    ["purchases",t("央行净购金量","Official buying"),-1000,1000,10," t",fmt(state.flow.net,1)+" t"]
  ];
  const ratio=m.factors[0].ratio;
  const refs=[
    [t("全球股票市值","Global equities"),trn(m.equity),String(data.markets.year),1],
    [t("全球债券余额","Debt outstanding"),trn(m.bonds),String(data.markets.year),1],
    [t("全球广义货币","World broad money"),trn(state.money.value),data.money.month,2],
    [t("私人投资金","Private investment gold"),fmt(m.tonnes)+" t",data.stock.period,4],
    [t("央行净购金 · 近四季","Net purchases · 4Q"),fmt(state.flow.net,1)+" t",data.flow.period,5],
    [t("矿产金产量 · 近四季","Mine supply · 4Q"),fmt(state.flow.mine,1)+" t",data.flow.period,5]
  ] as const;
  const old=(time:string,days:number)=>now-Date.parse(time)>days*day;
  const qEnd=(period:string)=>new Date(Date.UTC(+period.slice(0,4),Number(period.slice(-1))*3,0)).toISOString();
  const slow = old(data.real.date,7)||old(data.money.month+"-01",130)||old(data.markets.year+"-12-31",610)
    ||old(qEnd(data.stock.period),165)||old(qEnd(data.flow.period),165);
  return <div className="sp-page au">
    <header className="sp-top">
      <nav aria-label={t("资产导航","Assets")}><a href={base+"/"}>{t("BTC 仓位","BTC Allocation")}</a><a href={base+"/sp500/"}>{t("标普 500 估值","S&P 500 Valuation")}</a><a href={base+"/hype/"}>{t("HYPE 估值","HYPE Valuation")}</a><span aria-current="page">{title}</span></nav>
      <div className="language-switch" role="group" aria-label={t("界面语言","Language")}>{(["zh","en"] as const).map(l=><button type="button" key={l} aria-pressed={lang===l} onClick={()=>{setLang(l);try{localStorage.setItem(langKey,l)} catch {}}}>{l==="zh"?"中文":"EN"}</button>)}</div>
    </header>
    <main>
      <div className="au-head au-row">
        <div><p className="eyebrow">GOLD · XAU/USD</p><h1>{title}</h1></div>
        <div className="au-quote"><strong>{usd(data.spot.price,2)}</strong> {t("美元 / 盎司","USD / oz")}<time>{data.spot.asOf.slice(0,16).replace("T"," ")} UTC</time></div>
      </div>
      {(old(data.spot.asOf,1)||slow)&&<p className="sp-stale" role="status">{old(data.spot.asOf,1)?t("休市或金价更新延迟。","Market closed or delayed quote. "):""}{slow&&t("部分宏观数据更新滞后。","Some macro data are delayed.")}{t("下方保留最近有效数据。","Showing last valid observations.")}</p>}
      <div className="au-tools au-row">
        <span>{active?t("模拟中 · 上方现货报价保持不变","Simulation · spot quote above unchanged"):t("市场数据 · 各项按发布频率更新","Market data · refreshed as released")}</span>
        <div>{active&&<button onClick={()=>setDelta(neutral)}>{t("恢复市场数据","Reset")}</button>}<button aria-expanded={open} aria-controls="au-controls" onClick={()=>setOpen(!open)}>{open?t("收起调整","Hide controls"):t("调整情景","Adjust scenario")}</button></div>
      </div>
      <section hidden={!open} id="au-controls">
        <div className="au-fields">{fields.map(([key,label,min,max,step,unit,value])=><label key={key}>
          <span className="au-row">{label}<b>{value}</b></span>
          <span className="au-row"><input type="range" aria-label={label} min={min} max={max} step={step} value={delta[key]} onChange={e=>setDelta({...delta,[key]:+e.target.value})}/><output>{delta[key]>0?"+":""}{delta[key]}{unit}</output></span>
        </label>)}</div>
        <p>{t("调整量相对最新市场数据。1 bp = 0.01 个百分点；模拟只在本页生效。","Changes are relative to market data. 1 bp = 0.01 percentage points. This simulation only affects this page.")}</p>
      </section>
      <div className="au-grid">
        <section className="au-panel au-range">
          <div className="au-row"><h2>{t("股债配置情景","Allocation scenario")}</h2><span className="au-flag">{bands[m.tier]}</span></div>
          <p>{t("假设私人投资金市值为全球股债规模的 2%–3%","Assuming private gold equals 2%–3% of global stocks and bonds")}</p>
          <strong className="au-main">{usd(m.cuts[1])} – {usd(m.cuts[3])}</strong>
          <div className="au-row"><span>{t("当前股债占比","Gold / stocks + bonds")}</span><b>{pct(ratio)}</b></div>
          <div className="au-bar"><i style={{left:Math.max(0,Math.min(100,(ratio-1)*100/3))+"%"}}/></div>
          <div className="au-row au-labels"><span>1%</span><span>2%</span><span>3%</span><span>4%</span></div>
          <div className="au-ladder">{bands.map((band,i)=><div key={i} aria-current={m.tier===i?"true":undefined}>
            <span>{band}</span><span>{i===0?"< 1.5%":i===5?"≥ 3.5%":CUTS[i-1]+"–"+CUTS[i]+"%"}</span>
            <b>{i===0?"< "+usd(m.cuts[0]):i===5?"≥ "+usd(m.cuts[4]):usd(m.cuts[i-1])+" – "+usd(m.cuts[i])}</b>
          </div>)}</div>
          <p>{t("按最新股债规模和私人投资金存量换算，分界价取整展示。","Boundaries use the latest asset totals and private stock. Prices are rounded.")}</p>
        </section>
        <section className="au-panel">
          <div className="au-row"><h2>{t("四因子估值压力","Four-factor pressure")}</h2><span className="au-badge">{t("试算","Experimental")}</span></div>
          <p>{t("与 2015–2025 年的 11 个年度样本对比，分数越高，估值压力越大。","Higher scores indicate more valuation pressure versus 11 annual observations from 2015 to 2025.")}</p>
          <div className="au-row"><strong className="au-main">{fmt(m.score,1)} <small>/ 100</small></strong><span>{m.score>70?t("压力偏高","Elevated"):m.score<=20?t("压力偏低","Low"):t("中间区间","Intermediate")}</span></div>
          <div className="au-stack" aria-hidden="true">{m.factors.map((f,i)=><i key={i} style={{width:f.points+"%"}}/>)}</div>
          <div className="au-factors">{m.factors.map((f,i)=><article key={i}>
            <div className="au-row"><h3>{labels[i]}</h3><b>{pct(f.ratio)}</b></div>
            <div className="au-row"><span>{ages[i]} · {t("权重 ","Weight ")}{WEIGHTS[i]}%</span><span>{t("贡献 ","Points ")}{fmt(f.points,1)}{zh?" 分":""}</span></div>
          </article>)}</div>
          <p>{t("实际利率上升会增加压力，央行购金占比上升会抵消部分压力。","Higher real yields increase pressure; stronger official buying offsets it.")}</p>
        </section>
      </div>
      <section className="au-summary">
        <h2>{t("私人投资金与全球资产","Private gold vs global assets")}</h2>
        <div className="au-totals">
          <div><span>{t("私人投资金市值","Private gold value")}</span><strong>{trn(m.value)}</strong></div>
          <div><span>{t("相对全球股票","vs global equities")}</span><strong>{pct(100*m.value/m.equity)}</strong></div>
          <div><span>{t("相对全球债券","vs global debt")}</span><strong>{pct(100*m.value/m.bonds)}</strong></div>
          <div><span>{t("相对广义货币","vs broad money")}</span><strong>{pct(m.factors[1].ratio)}</strong></div>
        </div>
        <div className="au-refs">{refs.map(([name,value,date,source])=><div key={name}><a href={urls[source]}>{name}</a><b>{value}</b><time>{date}</time></div>)}</div>
        <p>{t("存量基准：金条与金币","Stock basis: bars & coins")} {fmt(data.stock.bars)} t + ETF {fmt(data.stock.etf)} t + OTC {fmt(data.stock.otc)} t{t("（估算），不含央行、首饰及工业用金。T 表示万亿美元。"," (estimate). Excludes official holdings, jewellery and industrial gold. T = trillion USD.")}</p>
      </section>
      <details className="au-notes"><summary>{t("为什么区间与压力分数可能不同？","Why can the range and score disagree?")}</summary>
        <p>{t("情景区间回答的是：如果私人投资金占全球股债的 2%–3%，一盎司黄金对应多少钱？分界价 = 配置比例 × 全球股债规模 ÷ 私人投资金盎司数。它不随现货价格自行移动，也不是历史分位或目标价。","The scenario asks what an ounce would cost if private gold were worth 2%–3% of global stocks and bonds. Price = share × assets ÷ private ounces. The band does not move with spot and is not a historical percentile or price target.")}</p>
        <p>{t("压力分数回答的是：相对历史，今天的比值和持有成本有多高？每项在年度样本间线性插值到 0–100，超出样本取端点。央行项用 100 减分位，其余正向加权。≤20 为偏低，>70 为偏高。该分数不是概率、仓位或回测结果。","Pressure compares each reading with its annual reference range. Ranks interpolate between samples and clip at 0 and 100. Official buying uses 100 minus rank before weighting. Low ≤20, elevated >70. This is not a probability, position or backtest.")}</p>
        <p>{t("历史以固定 62,400 吨近似，搭配 12 月均价、广义货币、年末股债和实际利率、全年央行购金与矿产金。当前采用各来源最近可用值，央行和矿产金取同一报告近四季。数据频率不同，且小样本可能放大差异。","Historical estimates use a fixed 62,400 tonnes with December prices and money, year-end markets and yields, and full-year buying and mining. Current data use latest releases including four quarters from the same WGC report. Small samples and mixed dates limit comparability.")}</p>
      </details>
    </main>
    <footer className="sp-footer"><div>{["Gold API","SIFMA","Voima","FRED · DFII10","WGC · Stock","WGC · Demand"].map((name,i)=><a key={name} href={urls[i]}>{name}</a>)}</div><span>{t("仅用于估值研究，不构成投资建议。","For research only. Not investment advice.")}</span></footer>
  </div>;
}
