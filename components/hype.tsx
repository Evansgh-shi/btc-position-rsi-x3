"use client";

import { useEffect, useState } from "react";
import { DAY, iso, isHype, regime, type Hype } from "../lib/hype-model.mjs";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const languageKey = "btc-dashboard-language";
const sources = [
  ["CoinGecko","https://www.coingecko.com/en/coins/hyperliquid/historical_data"],
  ["DefiLlama","https://defillama.com/protocol/hyperliquid"],
  ["USDC","https://stablecoins.llama.fi/stablecoincharts/Hyperliquid?stablecoin=2"],
  ["OI","https://api.llama.fi/overview/open-interest?excludeTotalDataChartBreakdown=true"],
  ["CME","https://www.cmegroup.com/markets/interest-rates/stirs/30-day-federal-fund/specs"]
];
const multiple = (n:number) => n.toFixed(2) + "x";
const pct = (n:number) => n.toFixed(1) + "%";
const money = (n:number) => "$" + (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2)+"B" : (n / 1e6).toFixed(2)+"M");
const flow = (n:number) => (n > 0 ? "+" : n < 0 ? "−" : "") + money(Math.abs(n));
const rate = (n:number) => Number(n.toFixed(3)).toFixed(n === +n.toFixed(2) ? 2 : 3) + "%";

function Trend({data,zh}:{data:Hype; zh:boolean}) {
  const [point,setPoint] = useState<number | null>(null);
  const {trend,composite:s} = data;
  const last = trend.length - 1;
  const index = point ?? last;
  const min = Math.min(...trend) - 1, max = Math.max(...trend) + 1;
  const x = (i:number) => i / last * 640;
  const y = (v:number) => 132 * (max - v) / (max - min);
  const path = trend.map((v,i) => (i ? "L" : "M") + x(i).toFixed(2) + "," + y(v).toFixed(2)).join("");
  const date = iso(Date.parse(data.start) + index*DAY);
  const label = zh ? "综合估值走势" : "Composite multiple";
  return <div className="hy-trend">
    <div className="hy-row"><h3>{label}</h3><output>{date} · {multiple(trend[index])}</output></div>
    <div className="hy-plot" onPointerLeave={()=>setPoint(null)}>
      <svg viewBox="0 0 640 132" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#74e4cb" stopOpacity=".21"/><stop offset="1" stopColor="#74e4cb" stopOpacity="0"/></linearGradient></defs>
        <path d={path + " L640,132 L0,132 Z"} fill="url(#wash)"/>
        {[s.high,s.median,s.low].map((v,i)=><line key={i} x1="0" x2="640" y1={y(v)} y2={y(v)} stroke={["#e98e96","#9aa6ba","#6fc8ac"][i]} strokeDasharray="4 5" opacity=".7"/>)}
        <path d={path} fill="none" stroke="#88e7ce" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
        <line x1={x(index)} x2={x(index)} y1="0" y2="132" stroke="#ffffff77"/>
      </svg>
      <i style={{left:pct(index*100/last),top:pct(y(trend[index])*100/132)}}/>
      <input type="range" min={0} max={last} value={index} aria-label={label} aria-valuetext={date+" "+multiple(trend[index])}
        onPointerMove={event=>{const r=event.currentTarget.getBoundingClientRect();setPoint(Math.max(0,Math.min(last,Math.round(last*(event.clientX-r.left)/r.width))))}}
        onChange={e=>setPoint(+e.target.value)} onBlur={()=>setPoint(null)} />
    </div>
    <div className="hy-row hy-dates"><time>{data.start}</time><time>{data.date}</time></div>
  </div>;
}

export default function HypeDashboard({initial}:{initial:Hype}) {
  const [data,setData] = useState(initial);
  const [language,setLanguage] = useState<"zh"|"en">("zh");
  const [now,setNow] = useState(Date.parse(initial.checkedAt));
  const zh = language === "zh";
  const tr = (cn:string,en:string) => zh ? cn : en;
  const title = tr("HYPE 估值","HYPE Valuation");
  useEffect(()=>{
    try { if (localStorage.getItem(languageKey)==="en") setLanguage("en"); } catch {}
    let live = true;
    const refresh = () => {
      setNow(Date.now());
      const paths = new Set([new URL(base + "/data/hype.json",location.origin).href,"https://evansgh-shi.github.io/btc-position-rsi-x3/data/hype.json"]);
      paths.forEach(async url => {
        try {
          const r = await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(7000)});
          if (!r.ok) return;
          const value:unknown = await r.json();
          if (live && isHype(value)) setData(prev=>value.date >= prev.date && value.checkedAt > prev.checkedAt ? value : prev);
        } catch { /* The local export is always usable offline. */ }
      });
    };
    refresh();
    const timer = window.setInterval(refresh,300000);
    return ()=>{live=false; window.clearInterval(timer);};
  },[]);
  useEffect(()=>{document.documentElement.lang=zh?"zh-CN":"en"; document.title=title+" · Hyperliquid";},[zh,title]);
  const {oi,usdc,rates,composite:s} = data;
  const state = regime(s.rank);
  const band = {cheap:tr("低估","Undervalued"),fair:tr("合理","Fair value"),rich:tr("高估","Overvalued")};
  const missing = <p>{tr("等待有效数据","Awaiting valid data")}</p>;
  const stamp = (date:string,days=3) => <time dateTime={date}>{date}{now-Date.parse(date)>days*DAY && <b> · {tr("更新滞后","Delayed")}</b>}</time>;
  const rateDate = rates?.map(r=>r.date).sort()[0];
  return <div className="sp-page hy-page">
    <header className="sp-top">
      <nav aria-label={tr("估值导航","Navigation")}><a href={base+"/"}>{tr("BTC 仓位","BTC Allocation")}</a><a href={base+"/sp500/"}>{tr("标普 500 估值","S&P 500 Valuation")}</a><span aria-current="page">{title}</span><a href={base+"/gold/"}>{tr("黄金估值","Gold Valuation")}</a></nav>
      <div className="language-switch" role="group" aria-label={tr("界面语言","Language")}>{(["zh","en"] as const).map(l=><button type="button" key={l} aria-pressed={l===language} onClick={()=>{setLanguage(l);try{localStorage.setItem(languageKey,l)}catch{}}}>{l==="zh"?"中文":"EN"}</button>)}</div>
    </header>
    <main>
      <div className="hy-heading hy-row">
        <div><p className="eyebrow">HYPERLIQUID · HYPE</p><h1>{title}</h1></div>
        <div className="hy-meta"><span>{tr("滚动 365 天","Rolling 365 days")}</span>{stamp(data.date)} UTC</div>
      </div>
      <div className="hy-layout">
        <section className="hy-model" aria-labelledby="valuation">
          <div className="hy-row hy-summary">
            <div><h2 id="valuation">{tr("综合收入倍数","Composite revenue multiple")}</h2><strong>{multiple(s.current)}</strong><span className={"hy-tag "+state}>{band[state]}</span></div>
            <dl><div><dt>{tr("HYPE 价格","HYPE price")}</dt><dd>${data.price.toFixed(2)}</dd></div><div><dt>{tr("流通市值","Circulating cap")}</dt><dd>{money(data.cap)}</dd></div></dl>
          </div>
          <div className="hy-rank">
            <div className="hy-row"><span>{tr("365 天历史分位","365-day percentile")}</span><b>{pct(s.rank)}</b></div>
            <div className="hy-scale"><i style={{left:pct(s.rank)}}/></div>
            <div className="hy-row hy-dates"><span>{band.cheap} ≤ 20%</span><span>{band.fair}</span><span>{band.rich} &gt; 70%</span></div>
          </div>
          <Trend data={data} zh={zh}/>
          <dl className="hy-bands">{[tr("低估线","Lower"),tr("中位数","Median"),tr("高估线","Upper")].map((label,i)=><div key={i}><dt>{label} · P{[20,50,70][i]}</dt><dd>{multiple([s.low,s.median,s.high][i])}</dd></div>)}</dl>
          <div className="hy-row hy-factors-head"><h2>{tr("三项收入倍数","Revenue multiples")}</h2><span>{tr("各占 ⅓","⅓ each")}</span></div>
          <div className="hy-factors">{data.factors.map((factor,i)=><article key={i}>
            <h3>{[tr("30 天年化","30D annualized"),tr("90 天年化","90D annualized"),"Forward"][i]}</h3>
            <strong>{multiple(factor.current)}</strong>
            <p>{tr("分位","Percentile")} <b>{pct(factor.rank)}</b></p>
            <p>{i===2?tr("预期收入","Forecast"):tr("年化收入","Run rate")} <b>{money(data.incomes[i])}</b></p>
          </article>)}</div>
        </section>
        <aside className="hy-signals" aria-labelledby="signals">
          <h2 id="signals">{tr("未来预测指标","Forward indicators")}</h2>
          <p>{tr("单独观察，不计入综合倍数。","For context only. Excluded from the composite.")}</p>
          <article>
            <h3>{tr("Hyperliquid 未平仓量","Hyperliquid open interest")} · OI</h3>
            {oi ? <><strong>{money(oi.value)}</strong><div className="hy-row"><span>{tr("链上衍生品 OI 份额","On-chain OI share")}</span><b>{pct(oi.value/oi.total*100)}</b></div>
              <div className="hy-share"><i style={{width:pct(oi.value/oi.total*100)}}/></div>
              <p>{tr("分母为 DefiLlama 覆盖的链上 OI","DefiLlama total tracked OI")} · {money(oi.total)}</p>{stamp(oi.date)}</> : missing}
          </article>
          <article>
            <h3>{tr("平台 USDC 余额","Platform USDC balance")}</h3>
            {usdc ? <><strong>{money(usdc.value)}</strong>
              {[usdc.week,usdc.month].map((value,i)=><div key={i} className="hy-row"><span>{i===0?7:30}{tr(" 天余额净变化","D balance change")}</span><b className={value>0?"cheap":value<0?"rich":""}>{flow(value)}</b></div>)}
              <p>{tr("以 Hyperliquid 链上 USDC 余额变化估算净流入趋势，非逐笔充提。","Chain balance changes proxy net flows; they are not a record of deposits and withdrawals.")}</p>{stamp(usdc.date)}</> : missing}
          </article>
          <article>
            <h3>{tr("未来 12 个月美元利率预期","USD rate outlook · 12 months")}</h3>
            {rates && rateDate ? <><strong>{rate(rates[3].rate)}</strong><span>{tr("第 12 个月","Month 12")}</span>
              <dl className="hy-curve">{rates.map(r=><div key={r.month}><dt>{r.month}</dt><dd>{rate(r.rate)}</dd></div>)}</dl>
              <p>{tr("联邦基金期货隐含的各交割月平均有效利率，非全年均值。","Fed funds futures imply a monthly average effective rate, not a full-year average.")}</p>{stamp(rateDate,6)}</> : missing}
          </article>
        </aside>
      </div>
      <details className="hy-notes"><summary>{tr("计算方式与数据口径","Method and data sources")}</summary>
        <p>{tr("每个完整 UTC 日，用当日流通市值（不含未流通代币）分别除以 30 天、90 天日均协议收入的 365 倍，以及未来 12 个月预期收入。Forward 用过去 365 天的协议收入做指数加权，半衰期 60 天，再按 365 天年化。","Each complete UTC day uses circulating market cap, not FDV, divided by 30- and 90-day mean daily protocol revenue × 365 and the next 12 months’ projected revenue. Forward annualizes a trailing 365-day weighted mean with a 60-day half-life.")}</p>
        <p>{tr("三个倍数取算术平均，以截至当日的连续 365 个日值排名。虚线为当前窗口的 20%、50%、70% 分位线，不代表各历史日期当时的阈值。B 为十亿，M 为百万，金额按美元计。","The arithmetic mean is ranked against 365 consecutive days ending on the observation date. Dashed lines show today’s 20th, 50th and 70th percentiles, not past signals. USD: B = billion, M = million.")}</p>
        <p>{tr("美元利率 = 100 − 相应月份的联邦基金期货报价。报价可能延迟，利率日期以四个合约中最早的报价为准。","Implied rate = 100 minus each delivery month’s Fed funds futures quote. Quotes may be delayed. The earliest of the four quote dates is displayed.")}</p>
      </details>
    </main>
    <footer className="sp-footer"><div>{sources.map(([name,url])=><a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}<a href={"https://finance.yahoo.com/quote/ZQ=F/"}>Yahoo Finance</a></div><span>{tr("仅反映历史相对估值，不构成投资建议。","Relative historical valuation only. Not investment advice.")}</span></footer>
  </div>;
}
