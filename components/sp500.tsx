"use client";

import { useEffect, useState } from "react";
import { CAPE_LIMIT, CAPE_SOURCE, CASH_RULES, CLOSE_SOURCE, DAILY_BUDGET, cashRule, drawdownPct, isValuation, type RuleId, type Valuation } from "../lib/sp500-model.mjs";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const preferenceKey = "btc-dashboard-language";
const recordKey = "sp500-release-checklist-v1";
const quote = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const strings = {
  zh: {
    title:"标普 500 估值", eyebrow:"S&P 500 · US EQUITIES", subtitle:"CAPE＋分批释放现金", intro:"先看长期估值，再用收盘回撤决定当日定投与现金储备释放档位。",
    btc:"BTC 仓位", reference:"当前参考值", cape:"Shiller CAPE", capeline:"高估阈值", close:"标普 500 收盘", high:"252 个交易日最高收盘", draw:"距 252 日高点回撤", date:"数据日期", threshold:"35 倍为分界", closeOnly:"只用已发布收盘价，不含盘中数据", highNote:"含当日收盘，按交易日计", drawNote:"(最高收盘 − 最新收盘) ÷ 最高收盘", monthly:"月度值 · 当月数据可能修订", daily:"参考定投", reserve:"本档释放储备", save:"当日留存", dailyUnit:"每交易日", current:"当前市场档位", elevated:"CAPE ≥ 35 · 高估区", regular:"CAPE < 35 · 正常定投",
    normal:"正常定投", wait:"暂停定投", five:"5% 回撤档", ten:"10% 回撤档", fifteen:"15% 回撤档", twenty:"20% 回撤档",
    rules:"分档规则", ruleHint:"按每交易日新增 $50 计。释放比例以当时剩余的储备现金为基数，而不是最初的现金。", condition:"CAPE 条件", range:"收盘回撤", target:"触发线（指数点）", any:"不限", marked:"本轮记录", open:"未标记", recorded:"已标记", selectRow:"当前档位",
    caution:"每档在同一轮下跌仅释放一次；重新达到 252 日收盘新高或 CAPE 跌破 35 倍后重置。不卖出已有仓位。", browserOnly:"记录仅保存于当前浏览器。市场达到某一档，不代表你已经执行。请在执行后手动标记。", noOrder:"仅供复核策略参考，不会下单。", already:"已标记本档，本轮不重复释放。", optional:"可在下方记录已执行的档位。", normalRelease:"CAPE 低于阈值，按规则恢复定投并释放剩余投资储备。", mark:"标记已释放", undo:"撤销标记", sources:"数据来源", asOf:"快照检查时间（UTC）", stale:"数据可能滞后；以下为最近一次有效快照，请以来源为准。", lang:"界面语言", na:"—",
  },
  en: {
    title:"S&P 500 Valuation", eyebrow:"S&P 500 · US EQUITIES", subtitle:"CAPE + staged cash release", intro:"Use long-term valuation and closing-price drawdown to determine the daily contribution and cash-release tier.",
    btc:"BTC Allocation", reference:"Current readings", cape:"Shiller CAPE", capeline:"High-valuation threshold", close:"S&P 500 close", high:"Highest close in 252 sessions", draw:"Drawdown from the 252-day high", date:"Observation date", threshold:"35× divides regimes", closeOnly:"Published closes only; no intraday quotes", highNote:"Includes the latest close; trading sessions only", drawNote:"(Highest close − latest close) ÷ highest close", monthly:"Monthly reading; subject to revision", daily:"Daily contribution", reserve:"Cash release at this tier", save:"Daily cash retained", dailyUnit:"per trading day", current:"Current market tier", elevated:"CAPE ≥ 35 · High valuation", regular:"CAPE < 35 · Regular schedule",
    normal:"Regular contribution", wait:"Pause contributions", five:"5% drawdown tier", ten:"10% drawdown tier", fifteen:"15% drawdown tier", twenty:"20% drawdown tier",
    rules:"Cash-release rules", ruleHint:"Assumes $50 of new cash per trading day. Each release uses the remaining reserve, not the starting balance.", condition:"CAPE", range:"Closing drawdown", target:"Trigger (index points)", any:"Any", marked:"This cycle", open:"Not marked", recorded:"Marked", selectRow:"Current tier",
    caution:"Release each tier only once per drawdown cycle. Reset at a new 252-session closing high or when CAPE falls below 35. Existing holdings are not sold.", browserOnly:"Records stay in this browser. A market trigger does not mean you executed it; mark releases manually after execution.", noOrder:"For reviewing the strategy only. No orders are placed.", already:"Already marked; do not repeat this tier in the current cycle.", optional:"Record completed releases below.", normalRelease:"Below the CAPE threshold: resume regular contributions and release remaining investment reserves under the rule.", mark:"Mark released", undo:"Undo marker", sources:"Sources", asOf:"Snapshot checked (UTC)", stale:"Data may be delayed. Showing the last valid snapshot; check the sources before relying on it.", lang:"Interface language", na:"—",
  },
};

type Lang = keyof typeof strings;
type RecordState = { highReset: string | null; capeReset: string | null; checkedAt: string; marked: RuleId[] };
const emptyRecord = { highReset: null, capeReset: null, checkedAt: "", marked: [] } satisfies RecordState;
const dateIsNewer = (next: string | null, previous: string | null) => !!next && (!previous || next > previous);

function reconcile(saved: RecordState, data: Valuation): RecordState {
  if (data.checkedAt < saved.checkedAt) return saved;
  const cleared = data.cape < CAPE_LIMIT || dateIsNewer(data.lastHighReset, saved.highReset) || dateIsNewer(data.lastCapeResetMonth, saved.capeReset);
  return { highReset: dateIsNewer(data.lastHighReset,saved.highReset) ? data.lastHighReset : saved.highReset,
    capeReset: dateIsNewer(data.lastCapeResetMonth,saved.capeReset) ? data.lastCapeResetMonth : saved.capeReset,
    checkedAt: data.checkedAt, marked: cleared ? [] : saved.marked };
}

export default function Sp500({ initial }: { initial: Valuation }) {
  const [language,setLanguage] = useState<Lang>("zh");
  const [data,setData] = useState(initial);
  const [records,setRecords] = useState<RecordState>(emptyRecord);
  const [ready,setReady] = useState(false);
  const [now,setNow] = useState(Date.parse(initial.checkedAt));
  const t = strings[language];
  useEffect(() => {
    try {
      if (localStorage.getItem(preferenceKey) === "en") setLanguage("en");
      const previous = JSON.parse(localStorage.getItem(recordKey) || "null");
      if (previous && Array.isArray(previous.marked)) setRecords({ ...previous, marked: previous.marked.filter((id: RuleId) => CASH_RULES.some(rule => rule.id === id && rule.from && rule.release > 0)) });
    } catch { /* Storage is optional. */ }
    setNow(Date.now());
    setReady(true);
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

  const cycle = reconcile(records, data);
  useEffect(() => {
    if (!ready) return;
    setRecords(previous => reconcile(previous,data));
  }, [data, ready]);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(recordKey, JSON.stringify(records)); } catch { /* Storage is optional. */ }
  }, [records, ready]);

  function changeLanguage(next: Lang) {
    setLanguage(next);
    try { localStorage.setItem(preferenceKey,next); } catch { /* Storage is optional. */ }
  }

  const rule = cashRule(data.cape,data.close,data.high);
  const drawdown = drawdownPct(data.close,data.high);
  const dayClose = Date.parse(data.closeDate);
  const stale = now - dayClose > 5 * 86400000 || now - Date.parse(data.capeMonth + "-01") > 62 * 86400000;
  const isMarked = cycle.marked.includes(rule.id);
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
    <header className="sp-top"><nav aria-label={t.reference}><a href={`${base}/`}>{t.btc}</a><span aria-current="page">{t.title}</span></nav><div className="language-switch" role="group" aria-label={t.lang}>{(["zh","en"] as const).map(l => <button type="button" key={l} aria-pressed={language === l} onClick={() => changeLanguage(l)}>{l === "zh" ? "中文" : "EN"}</button>)}</div></header>
    <main>
      <div className="sp-intro"><p className="eyebrow">{t.eyebrow}</p><h1>{t.title}</h1><p className="sp-subtitle">{t.subtitle}</p><p>{t.intro}</p></div>
      {stale && <p className="sp-stale" role="status">{t.stale}</p>}
      <section aria-labelledby="sp-ref"><h2 id="sp-ref">{t.reference}</h2><div className="sp-grid">
        {cards.map(card => <article key={card.label} className="sp-card"><h3>{card.source ? <a href={card.source} target="_blank" rel="noopener noreferrer">{card.label}</a> : card.label}</h3><strong>{card.value}</strong><p>{card.meta}</p>{card.date && <time dateTime={card.date}>{card.date}</time>}</article>)}
      </div></section>
      <section className="sp-action" aria-labelledby="sp-current"><div className="sp-action-head"><div><p className="eyebrow">{t.current}</p><h2 id="sp-current">{t[rule.id]}</h2></div><span className="sp-regime">{data.cape >= CAPE_LIMIT ? t.elevated : t.regular}</span></div>
        <dl><div><dt>{t.daily}</dt><dd>${rule.daily}</dd><small>{t.dailyUnit}</small></div><div><dt>{t.save}</dt><dd>${DAILY_BUDGET - rule.daily}</dd><small>{t.dailyUnit}</small></div><div><dt>{t.reserve}</dt><dd>{rule.release}%</dd>{!!rule.from && <small>{isMarked ? t.recorded : t.open}</small>}</div></dl>
        <p>{rule.id === "normal" ? t.normalRelease : isMarked ? t.already : rule.release > 0 ? t.optional : t.noOrder}</p>
      </section>
      <section className="sp-rules" aria-labelledby="sp-rules"><h2 id="sp-rules">{t.rules}</h2><p>{t.ruleHint}</p>
        <div className="sp-rule-list">{CASH_RULES.map((item,i) => {
          const active = item.id === rule.id;
          const next = CASH_RULES[i + 1]?.from;
          const range = item.from === null ? t.any : item.from === 0 ? "< 5%" : next !== undefined && next !== null ? `${item.from}% – <${next}%` : `≥ ${item.from}%`;
          const marked = cycle.marked.includes(item.id);
          return <article key={item.id} className={`sp-rule${active ? " active" : ""}`} aria-current={active ? "true" : undefined}>
            <div className="sp-rule-name"><h3>{t[item.id]}</h3>{active && <small>{t.selectRow}</small>}</div>
            <dl><div><dt>{t.condition}</dt><dd>{item.id === "normal" ? "< 35×" : "≥ 35×"}</dd></div><div><dt>{t.range}</dt><dd>{range}</dd></div><div><dt>{t.target}</dt><dd>{item.from ? quote.format(data.high * (100 - item.from) / 100) : t.na}</dd></div><div><dt>{t.daily}</dt><dd>${item.daily}</dd></div><div><dt>{t.reserve}</dt><dd>{item.release}%</dd></div></dl>
            {!!item.from && data.cape >= CAPE_LIMIT && (active || marked) && <button type="button" disabled={!ready || stale || data.checkedAt < cycle.checkedAt} aria-pressed={marked} onClick={() => setRecords({ ...cycle, marked: marked ? cycle.marked.filter(id => id !== item.id) : [...cycle.marked,item.id] })}>{marked ? t.undo : t.mark}</button>}
          </article>;
        })}</div>
        <p className="sp-rule-note">{t.caution}</p><p>{t.browserOnly}</p>
      </section>
    </main>
    <footer className="sp-footer"><div><b>{t.sources}</b><p><a href={CAPE_SOURCE}>Shiller CAPE · Flash Finance US</a> · <a href={CLOSE_SOURCE}>FRED · SP500</a></p><p>{t.asOf} <time dateTime={data.checkedAt}>{data.checkedAt.slice(0,16).replace("T"," ")}</time></p></div><span>{t.noOrder}</span></footer>
  </div>;
}
