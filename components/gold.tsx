"use client";

import { useEffect, useState } from "react";
import { calculateGold, isGold, quarterIndex, quarterName, quarterOf, CUTS, WEIGHTS, WINDOW, type GoldData } from "../lib/gold-model.mjs";

const base=process.env.NEXT_PUBLIC_BASE_PATH || "";
const langKey="btc-dashboard-language";
const fmt=(n:number,d=0)=>n.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
const usd=(n:number,d=2)=>"$"+fmt(n,d);
const trillion=(n:number)=>usd(n)+"T";
const neutral={spot:0,equity:0,cape:0,m2:0};
const sources=[
  ["Gold API","https://gold-api.com/assets/gold"],
  ["World Bank · DataHub","https://datahub.io/core/gold-prices"],
  ["Shiller CAPE","https://github.com/datasets/s-and-p-500"],
  ["Fed · Equity","https://fred.stlouisfed.org/series/BOGZ1FL883164113Q"],
  ["Fed · M2","https://fred.stlouisfed.org/series/M2SL"],
  ["BEA · GDP","https://fred.stlouisfed.org/series/GDP"]
];

export default function Gold({initial}:{initial:GoldData}) {
  const [data,setData]=useState(initial);
  const [lang,setLang]=useState<"zh"|"en">("zh");
  const [now,setNow]=useState(Date.parse(initial.checkedAt));
  const [delta,setDelta]=useState(neutral);
  const [open,setOpen]=useState(false);
  const zh=lang==="zh";
  const t=(cn:string,en:string)=>zh?cn:en;
  const title=t("黄金估值","Gold Valuation");

  useEffect(()=>{
    try {if(localStorage.getItem(langKey)==="en") setLang("en");} catch {}
    let mounted=true;
    const refresh=()=>{
      setNow(Date.now());
      const urls=new Set([new URL(base+"/data/gold.json",location.origin).href,"https://evansgh-shi.github.io/btc-position-rsi-x3/data/gold.json"]);
      for(const url of urls) void (async()=>{
        try {
          const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(7000)});
          if(!response.ok) return;
          const x:unknown=await response.json();
          if(mounted && isGold(x)) setData(prev=>x.checkedAt>prev.checkedAt && x.window.period>=prev.window.period && x.spot.asOf>=prev.spot.asOf ? x : prev);
        } catch { /* Continue to show the last valid, dated snapshot. */ }
      })();
    };
    refresh();
    const timer=window.setInterval(refresh,300000);
    return ()=>{mounted=false;window.clearInterval(timer);};
  },[]);
  useEffect(()=>{document.title=title+" · XAU/USD";document.documentElement.lang=zh?"zh-CN":"en";},[title,zh]);

  const w=data.window;
  const active=Object.values(delta).some(v=>v!==0);
  const shifted=(x:number,d:number)=>x*(1+d/100);
  const m=calculateGold(data,{price:+shifted(data.spot.price,delta.spot).toFixed(2),
    equity:shifted(w.equity,delta.equity),cape:shifted(w.cape,delta.cape),m2:shifted(w.m2,delta.m2)});
  const bands=zh?["极度低估","低估","合理区间","高估","极度高估"]:["Deeply undervalued","Undervalued","Fair range","Overvalued","Extremely overvalued"];
  const labels=zh?["CAPE 半修正","CAPE 完全修正","黄金 / 美国 M2"]:["CAPE · half adjustment","CAPE · full adjustment","Gold / US M2"];
  const fields:[keyof typeof neutral,string,string,number,number][]=[
    ["spot",t("黄金价格","Gold price"),usd(m.price),-60,80],
    ["equity",t("美国股票市值","US public equities"),trillion(m.equity),-40,40],
    ["cape","Shiller CAPE",fmt(m.cape,2)+"×",-50,50],
    ["m2",t("美国 M2","US M2"),trillion(m.m2),-30,40],
  ];
  const refs=[
    [fields[1][1],fields[1][2],3],["Shiller CAPE",fields[2][2],2],
    [fields[3][1],fields[3][2],4],[t("美国 GDP","US GDP"),trillion(w.gdp),5],
    [t("巴菲特指标 · 参考","Buffett ratio · context"),fmt(m.buffett,1)+"%",3]
  ] as const;
  const start=quarterName(quarterIndex(w.period)-WINDOW+1);
  const delayed=now-Date.parse(data.spot.asOf)>86400000;
  const old=quarterOf(new Date(now))-quarterIndex(w.period)>2;
  const fair=usd(m.cuts[1])+" – "+usd(m.cuts[2]);
  return <div className="sp-page au">
    <header className="sp-top">
      <nav aria-label={t("资产导航","Assets")}><a href={base+"/"}>{t("BTC 仓位","BTC Allocation")}</a><a href={base+"/sp500/"}>{t("标普 500 估值","S&P 500 Valuation")}</a><a href={base+"/hype/"}>{t("HYPE 估值","HYPE Valuation")}</a><span aria-current="page">{title}</span></nav>
      <div className="language-switch" role="group" aria-label={t("界面语言","Language")}>{(["zh","en"] as const).map(l=><button type="button" key={l} aria-pressed={lang===l} onClick={()=>{setLang(l);try{localStorage.setItem(langKey,l)} catch {}}}>{l==="zh"?"中文":"EN"}</button>)}</div>
    </header>
    <main>
      <div className="au-head au-row">
        <div><div className="au-row"><h1>{title}</h1><span className="au-symbol">XAU/USD</span></div>
          <p>{t("滚动 20 年 · 80 个季度","Rolling 20 years · 80 quarters")} <time>{start} – {w.period}</time></p>
        </div>
        <div className="au-actions">
          {active&&<button onClick={()=>setDelta(neutral)}>{t("恢复市场数据","Reset")}</button>}
          <button aria-expanded={open} aria-controls="au-controls" onClick={()=>setOpen(!open)}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 6h4m4 0h8M2 14h9m4 0h3"/><circle cx="8" cy="6" r="2"/><circle cx="13" cy="14" r="2"/></svg>
            {open?t("收起调整","Hide controls"):t("调整情景","Adjust scenario")}</button>
        </div>
      </div>
      {(delayed||old)&&<p className="sp-stale" role="status">{delayed?t("休市或报价延迟，显示最后有效金价。","Market closed or delayed. Last available price shown. "):""}{old&&t("季度数据更新滞后。","Quarterly inputs delayed.")}</p>}
      <section hidden={!open} id="au-controls">
        <div className="au-fields">{fields.map(([key,label,value,min,max])=><label key={key}>
          <span className="au-row">{label}<b>{value}</b></span>
          <span className="au-row"><input type="range" aria-label={label} min={min} max={max} step={1} value={delta[key]} onChange={e=>setDelta({...delta,[key]:+e.target.value})}/><output>{delta[key]>0?"+":""}{delta[key]}%</output></span>
        </label>)}</div>
        <p>{t("相对最新数据模拟。调整金价只改变分数和所在档位，调整其他三项会重算分界价。","Relative to market data. Price changes the score and band; the other inputs change the boundaries.")}</p>
      </section>
      {active&&<p className="au-simulation" role="status">{t("情景模拟中 · 实际现货价","Simulation · market spot")} {usd(data.spot.price)}</p>}
      <section className="au-hero" aria-label={t("估值概览","Snapshot")}>
        <div className="au-quote">
          <span>{active?t("模拟金价","Scenario price"):t("现货金价","Spot gold")} · {t("美元 / 盎司","USD / oz")}</span>
          <strong>{usd(m.price)}</strong>
          <time dateTime={data.spot.asOf}>{data.spot.asOf.slice(0,16).replace("T"," ")} UTC</time>
        </div>
        <div className="au-score">
          <span>{t("综合估值分数","Composite score")}</span>
          <div><strong>{fmt(m.score,2)}</strong><small>/ 100</small><b className={"au-tag level-"+m.tier}>{bands[m.tier]}</b></div>
          <div className="au-bar" aria-hidden="true"><i style={{left:m.score+"%"}}/></div>
        </div>
        <div className="au-range">
          <span>{t("合理价格区间","Fair price range")}</span>
          <strong className="au-main">{fair}</strong>
          <small>{t("综合分数 20 至不足 70 分","Score from 20 to below 70")}</small>
        </div>
      </section>
      <div className="au-grid">
        <section className="au-panel">
          <div className="au-row"><h2>{t("动态价格区间","Dynamic price bands")}</h2><span>{t("美元 / 盎司","USD / oz")}</span></div>
          <div className="au-ladder">
            <div className="au-columns"><span>{t("估值状态","Valuation")}</span><span>{t("分数","Score")}</span><span>{t("对应金价","Gold price")}</span></div>
            {bands.map((label,i)=>{
              const selected=i===m.tier;
              const priceLabel=i===0?"< "+usd(m.cuts[0]):i===4?"≥ "+usd(m.cuts[3]):usd(m.cuts[i-1])+" – "+usd(m.cuts[i]);
              return <div key={i} aria-current={selected?"true":undefined} className={"au-band level-"+i}>
                <span>{label}</span>
                <span>{i===0?"< 10":i===4?"≥ 90":CUTS[i-1]+" – "+CUTS[i]}</span>
                <b>{priceLabel}</b>
              </div>;
            })}
          </div>
          <p>{t("每档含下限、不含上限。高亮行对应当前金价。","Bands include the lower bound and exclude the upper. The active band is highlighted.")}</p>
        </section>
        <section className="au-panel au-factors">
          <div className="au-row"><h2>{t("三因子贡献","Factor contributions")}</h2><span>{t("历史分位 × 权重","Percentile × weight")}</span></div>
          {m.factors.map((f,i)=><article key={i}>
            <div className="au-row"><h3>{labels[i]}</h3><b>{fmt(f.points,2)} {t("分","pts")}</b></div>
            <div className="au-track"><i style={{width:f.rank+"%"}}/></div>
            <div className="au-row"><span>{t("分位","Rank")} {fmt(f.rank,2)}% · {t("权重","Weight")} {WEIGHTS[i]}%</span>
              <span>P20–P70 &nbsp;{usd(f.low,0)} – {usd(f.high,0)}</span></div>
          </article>)}
        </section>
      </div>
      <section className="au-summary">
        <div className="au-row"><h2>{t("宏观参考值","Macro inputs")}</h2><span>{w.period} · {t("万亿美元","USD trillions")}</span></div>
        <div className="au-refs">{refs.map(([name,value,source])=><div key={name}><a href={sources[source][1]} target="_blank" rel="noopener noreferrer">{name}</a><b>{value}</b></div>)}</div>
      </section>
      <details className="au-notes"><summary>{t("计算方法与数据口径","Method and data")}</summary>
        <p>{t("比较黄金相对美股市值和美国 M2 的历史水平。半修正分母为美股市值 × √(基准 CAPE / 当季 CAPE)，完全修正则直接乘以该比值。固定的基准 CAPE 与黄金存量在比较时相消。巴菲特指标为美股市值 ÷ 美国 GDP，仅作参考。","Gold is compared with US public equities and US M2. The half adjustment multiplies equity by the square root of reference CAPE / observed CAPE; the full adjustment uses the ratio directly. Constant reference CAPE and gold stock cancel in comparisons. The Buffett ratio is equity / GDP, for context only.")}</p>
        <p>{t("每个季度末月的黄金均价匹配上季度股市市值、CAPE 与 M2。当前现货用最近可用的完整宏观季度。将 80 个历史比值按当前分母换算为可比金价，计算不高于当前价格的样本占比，再按 40%、30%、30% 加权。","Quarter-end monthly gold averages use the preceding quarter’s equities, CAPE and M2. Spot uses the latest complete macro quarter. The share of 80 equivalent historical prices at or below spot gives each rank. Weights are 40%, 30% and 30%.")}</p>
        <p>{t("取综合分数首次达到 10、20、70、90 分的最低金价作为分界，精确到美分。单因子 P20–P70 为插值分位，不等于综合区间。综合分数不是概率或仓位，历史数据可能修订。","Each boundary is the lowest cent at which the score reaches 10, 20, 70 or 90. Individual interpolated P20–P70 ranges differ from the combined bands. Scores are not probabilities or allocations. Data may be revised.")}</p>
      </details>
    </main>
    <footer className="sp-footer"><div>{sources.map(([name,url])=><a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}</div><span>{t("仅供估值研究","For valuation research only")}</span></footer>
  </div>;
}
