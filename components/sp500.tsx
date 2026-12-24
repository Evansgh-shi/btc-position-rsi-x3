"use client";

import { useEffect, useState } from "react";
import { CAPE_LIMIT, CAPE_SOURCE, CASH_RULES, CLOSE_SOURCE, cashRule, drawdownPct, isValuation, type Valuation } from "../lib/sp500-model.mjs";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const preferenceKey = "btc-dashboard-language";
const quote = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const strings = {
  zh: {
    title:"标普 500 估值", eyebrow:"S&P 500 · US EQUITIES", subtitle:"CAPE＋分批释放现金", intro:"先看长期估值，再用收盘回撤决定当日定投与现金储备释放档位。",
    btc:"BTC 仓位", reference:"当前参考值", cape:"Shiller CAPE", capeline:"高估阈值", close:"标普 500 收盘", high:"252 个交易日最高收盘", draw:"距 252 日高点回撤", date:"数据日期", threshold:"35 倍为分界", closeOnly:"只用已发布收盘价，不含盘中数据", highNote:"含当日收盘，按交易日计", drawNote:"(最高收盘 − 最新收盘) ÷ 最高收盘", monthly:"月度值 · 当月数据可能修订", daily:"定投倍数", reserve:"本档释放储备", current:"当前市场档位", elevated:"CAPE ≥ 35 · 高估区", regular:"CAPE < 35 · 正常定投",
    normal:"正常定投", wait:"暂停定投", five:"5% 回撤档", ten:"10% 回撤档", fifteen:"15% 回撤档", twenty:"20% 回撤档",
    rules:"分档规则", ruleHint:"1x 为半档，2x 为常规定投，0x 为暂停。释放比例以当时剩余储备为基数。", condition:"CAPE 条件", range:"收盘回撤", target:"触发线（指数点）", any:"不限", selectRow:"当前档位",
    caution:"每档在同一轮下跌仅释放一次；重新达到 252 日收盘新高或 CAPE 跌破 35 倍后重置。不卖出已有仓位。", noOrder:"仅供复核策略参考，不会下单。", sources:"数据来源", asOf:"快照检查时间（UTC）", stale:"数据可能滞后；以下为最近一次有效快照，请以来源为准。", lang:"界面语言", na:"—",
  },
  en: {
    title:"S&P 500 Valuation", eyebrow:"S&P 500 · US EQUITIES", subtitle:"CAPE + staged cash release", intro:"Use long-term valuation and closing-price drawdown to determine the daily contribution and cash-release tier.",
    btc:"BTC Allocation", reference:"Current readings", cape:"Shiller CAPE", capeline:"High-valuation threshold", close:"S&P 500 close", high:"Highest close in 252 sessions", draw:"Drawdown from the 252-day high", date:"Observation date", threshold:"35× divides regimes", closeOnly:"Published closes only; no intraday quotes", highNote:"Includes the latest close; trading sessions only", drawNote:"(Highest close − latest close) ÷ highest close", monthly:"Monthly reading; subject to revision", daily:"Contribution multiple", reserve:"Reserve release", current:"Current market tier", elevated:"CAPE ≥ 35 · High valuation", regular:"CAPE < 35 · Regular schedule",
    normal:"Regular contribution", wait:"Pause contributions", five:"5% drawdown tier", ten:"10% drawdown tier", fifteen:"15% drawdown tier", twenty:"20% drawdown tier",
    rules:"Cash-release rules", ruleHint:"1x is a half contribution, 2x is the regular contribution and 0x pauses it. Releases are a share of the remaining reserve.", condition:"CAPE", range:"Closing drawdown", target:"Trigger (index points)", any:"Any", selectRow:"Current tier",
    caution:"Release each tier only once per drawdown cycle. Reset at a new 252-session closing high or when CAPE falls below 35. Existing holdings are not sold.", noOrder:"For reviewing the strategy only. No orders are placed.", sources:"Sources", asOf:"Snapshot checked (UTC)", stale:"Data may be delayed. Showing the last valid snapshot; check the sources before relying on it.", lang:"Interface language", na:"—",
  },
};

type Lang = keyof typeof strings;
export default function Sp500({ initial }: { initial: Valuation }) {
  const [language,setLanguage] = useState<Lang>("zh");
  const [data,setData] = useState(initial);
  const [now,setNow] = useState(Date.parse(initial.checkedAt));
  const t = strings[language];
  useEffect(() => {
    try {
      if (localStorage.getItem(preferenceKey) === "en") setLanguage("en");
    } catch { /* Storage is optional. */ }
    setNow(Date.now());
  }, []);
  useEffect(() => { document.documentElement.lang = language === "zh" ? "zh-CN" : "en"; document.title = `${t.title} · ${t.subtitle}`; }, [language,t]);
  useEffect(() => {
    let live = true;
    const urls = [...new Set([`${base}/data/sp500.json`, "https://evansgh-shi.github.io/btc-position-rsi-x3/data/sp500.json"])];
    const refresh = async () => {
      const results = await Promise.allSettled(urls.map(async (url) => {
        const response = await fetch(url, { cache:"no-store", signal:AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error("No snapshot");
        const value: unknown = await response.json();
        if (!isValuation(value)) throw new Error("Invalid snapshot");
        return value;
      }));
      if (!live) return;
      setNow(Date.now());
      for (const result of results) if (result.status === "fulfilled") {
        const value = result.value;
        setData(previous => value.closeDate >= previous.closeDate && value.capeMonth >= previous.capeMonth && value.checkedAt > previous.checkedAt ? value : previous);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5 * 60 * 1000);
    return () => { live = false; window.clearInterval(timer); };
  }, []);

  function changeLanguage(next: Lang) {
    setLanguage(next);
    try { localStorage.setItem(preferenceKey,next); } catch { /* Storage is optional. */ }
  }

  const rule = cashRule(data.cape,data.close,data.high);
  const drawdown = drawdownPct(data.close,data.high);
  const dayClose = Date.parse(data.closeDate);
  const stale = now - dayClose > 5 * 86400000 || now - Date.parse(data.capeMonth + "-01") > 62 * 86400000;
  // Don't label a value just below a threshold with the threshold's displayed percentage.
  const drawLabel = CASH_RULES.some(r => r.from && drawdown < r.from && drawdown.toFixed(2) === r.from.toFixed(2)) ? `< ${Math.ceil(drawdown)}%` : `${quote.format(drawdown)}%`;
  const cards = [
    { label:t.cape, value:`${data.cape.toFixed(2)}×`, meta:t.monthly, date:data.capeMonth, source:CAPE_SOURCE },
    { label:t.capeline, value:`${CAPE_LIMIT}×`, meta:t.threshold },
    { label:t.close, value:quote.format(data.close), meta:t.closeOnly, date:data.closeDate, source:CLOSE_SOURCE },
    { label:t.high, value:quote.format(data.high), meta:t.highNote, date:data.highDate },
    { label:t.draw, value:drawLabel, meta:t.drawNote },
  ];

  return <div className="sp-page">
    <header className="sp-top"><nav aria-label={t.reference}><a href={`${base}/`}>{t.btc}</a><span aria-current="page">{t.title}</span><a href={`${base}/hype/`}>{language === "zh" ? "HYPE 估值" : "HYPE Valuation"}</a><a href={`${base}/gold/`}>{language === "zh" ? "黄金估值" : "Gold Valuation"}</a></nav><div className="language-switch" role="group" aria-label={t.lang}>{(["zh","en"] as const).map(l => <button type="button" key={l} aria-pressed={language === l} onClick={() => changeLanguage(l)}>{l === "zh" ? "中文" : "EN"}</button>)}</div></header>
    <main>
      <div className="sp-intro"><p className="eyebrow">{t.eyebrow}</p><h1>{t.title}</h1><p className="sp-subtitle">{t.subtitle}</p><p>{t.intro}</p></div>
      {stale && <p className="sp-stale" role="status">{t.stale}</p>}
      <section aria-labelledby="sp-ref"><h2 id="sp-ref">{t.reference}</h2><div className="sp-grid">
        {cards.map(card => <article key={card.label} className="sp-card"><h3>{card.source ? <a href={card.source} target="_blank" rel="noopener noreferrer">{card.label}</a> : card.label}</h3><strong>{card.value}</strong><p>{card.meta}</p>{card.date && <time dateTime={card.date}>{card.date}</time>}</article>)}
      </div></section>
      <section className="sp-action" aria-labelledby="sp-current"><div className="sp-action-head"><div><p className="eyebrow">{t.current}</p><h2 id="sp-current">{t[rule.id]}</h2></div><span className="sp-regime">{data.cape >= CAPE_LIMIT ? t.elevated : t.regular}</span></div>
        <dl><div><dt>{t.daily}</dt><dd>{rule.multiple}x</dd></div><div><dt>{t.reserve}</dt><dd>{rule.release}%</dd></div></dl>
      </section>
      <section className="sp-rules" aria-labelledby="sp-rules"><h2 id="sp-rules">{t.rules}</h2><p>{t.ruleHint}</p>
        <div className="sp-rule-list">{CASH_RULES.map((item,i) => {
          const active = item.id === rule.id;
          const next = CASH_RULES[i + 1]?.from;
          const range = item.from === null ? t.any : item.from === 0 ? "< 5%" : next !== undefined && next !== null ? `${item.from}% – <${next}%` : `≥ ${item.from}%`;
          return <article key={item.id} className={`sp-rule${active ? " active" : ""}`} aria-current={active ? "true" : undefined}>
            <div className="sp-rule-name"><h3>{t[item.id]}</h3>{active && <small>{t.selectRow}</small>}</div>
            <dl><div><dt>{t.condition}</dt><dd>{item.id === "normal" ? "< 35×" : "≥ 35×"}</dd></div><div><dt>{t.range}</dt><dd>{range}</dd></div><div><dt>{t.target}</dt><dd>{item.from ? quote.format(data.high * (100 - item.from) / 100) : t.na}</dd></div><div><dt>{t.daily}</dt><dd>{item.multiple}x</dd></div><div><dt>{t.reserve}</dt><dd>{item.release}%</dd></div></dl>
          </article>;
        })}</div>
        <p className="sp-rule-note">{t.caution}</p>
      </section>
    </main>
    <footer className="sp-footer"><div><b>{t.sources}</b><p><a href={CAPE_SOURCE}>Shiller CAPE · Flash Finance US</a> · <a href={CLOSE_SOURCE}>FRED · SP500</a></p><p>{t.asOf} <time dateTime={data.checkedAt}>{data.checkedAt.slice(0,16).replace("T"," ")}</time></p></div><span>{t.noOrder}</span></footer>
  </div>;
}
