// Shared by the collector, build-time rendering, and browser validation.
export function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gain += Math.max(change, 0) / period;
    loss += Math.max(-change, 0) / period;
  }
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (gain === 0 && loss === 0) return 50;
  return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
}

// WolfyXBT's documented block-based cycle (independent implementation).
export function wolfyWave(height) {
  if (!Number.isSafeInteger(height) || height < 0) throw new Error("区块高度无效");
  const phase = (height % 210000 + 78750) % 210000;
  return { wwi: phase < 157500 ? phase / 157500 : (210000 - phase) / 52500,
    wavePhase: phase < 157500 ? "rising" : "falling" };
}

export function weightedAllocation(rsiValue, fear, wwi) {
  const marketContribution = 80 * arcsineArea(100 - rsiValue - fear);
  const cycleContribution = 20 * (1 - wwi);
  return { marketContribution, cycleContribution, position: marketContribution + cycleContribution };
}

// Integral of 1/(pi * sqrt(70² - t²)) from -70 to the clipped signal.
export function arcsineArea(signal) {
  const normalized = Math.max(-1, Math.min(1, signal / 70));
  return 0.5 + Math.asin(normalized) / Math.PI;
}

function periodCloses(rows, mode) {
  const groups = new Map();
  for (const row of rows) {
    const date = new Date(row.time);
    if (mode === "month") groups.set(`${date.getUTCFullYear()}-${date.getUTCMonth()}`, row.price);
    else {
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      groups.set(date.toISOString().slice(0, 10), row.price);
    }
  }
  return [...groups.values()];
}

function pointAt(rows, index, fear, blockHeight) {
  if (index < 200) throw new Error("200 日均线历史不足");
  const row = rows[index];
  // Previous 200 completed UTC daily candles, excluding the forming daily candle.
  const ma200 = rows.slice(index - 200, index).reduce((sum, item) => sum + item.price, 0) / 200;
  const trend = row.price >= ma200 ? "up" : "down";
  // Use only information known at this date, including its forming week/month.
  const activeRsi = rsi(periodCloses(rows.slice(0, index + 1), trend === "up" ? "month" : "week"));
  if (activeRsi === null) throw new Error("RSI(14) 历史不足");
  const wave = blockHeight === null ? null : wolfyWave(blockHeight);
  const allocation = fear === null || !wave ? null : weightedAllocation(activeRsi, fear, wave.wwi);
  return { date: new Date(row.time).toISOString().slice(0, 10), price: row.price,
    rsi: activeRsi, fear, ma200, trend, blockHeight, wwi: wave?.wwi ?? null, wavePhase: wave?.wavePhase ?? null,
    position: allocation?.position ?? null, marketContribution: allocation?.marketContribution ?? null, cycleContribution: allocation?.cycleContribution ?? null };
}

export function buildMarketData({ daily, ticker, fearItems, fearLatest, blockHeights, chainTip, fetchedAt = Date.now(), endpoint }) {
  if (!Array.isArray(daily) || daily.length < 900) throw new Error("日线历史不足");
  const rows = daily.map(k => ({ time: Number(k[0]), price: Number(k[4]) }));
  if (rows.some((r, i) => !Number.isFinite(r.time) || !Number.isFinite(r.price) || r.price <= 0 || (i > 0 && r.time - rows[i - 1].time !== 86400000))) throw new Error("日线缺失或无效");
  const fears = fearItems.map(f => ({ time: Number(f.timestamp) * 1000, value: Number(f.value) }))
    .filter(f => Number.isFinite(f.time) && Number.isFinite(f.value) && f.value >= 0 && f.value <= 100)
    .sort((a, b) => a.time - b.time);
  const now = Number(fetchedAt), today = Math.floor(now / 86400000) * 86400000;
  if (!chainTip || !Number.isSafeInteger(chainTip.height) || chainTip.height < 0 || !Number.isFinite(chainTip.observedAt)
    || now - chainTip.observedAt > 30 * 60000 || chainTip.observedAt > now
    || !["mempool.space", "blockstream.info"].includes(chainTip.source) || !(blockHeights instanceof Map)) throw new Error("区块数据缺失或过期");
  let priorHeight = -1;
  for (const row of rows) {
    if (row.time >= today) break;
    const height = blockHeights.get(row.time);
    if (height === undefined) continue;
    if (!Number.isSafeInteger(height) || height < priorHeight || height > chainTip.height) throw new Error("历史区块高度无效");
    priorHeight = height;
  }
  if (!fears.length || now - fears.at(-1).time > 2 * 86400000 || fears.at(-1).time > now) throw new Error("恐贪指数缺失或过期");
  const currentFearTime = Number(fearLatest?.timestamp) * 1000, currentFearValue = fearLatest?.value;
  if (!Number.isFinite(currentFearTime) || !Number.isFinite(currentFearValue) || currentFearValue < 0 || currentFearValue > 100 || now - currentFearTime > 2 * 3600000 || currentFearTime > now || currentFearTime < fears.at(-1).time) throw new Error("CMC 当前恐贪指数缺失、过期或时间无效");
  if (rows.at(-1).time !== today) throw new Error("日线未更新至今日");
  if (![ticker.lastPrice, ticker.priceChangePercent, ticker.highPrice, ticker.lowPrice, ticker.closeTime].every(x => Number.isFinite(Number(x)))) throw new Error("价格响应无效");
  if (Number(ticker.lastPrice) <= 0 || Math.abs(now - Number(ticker.closeTime)) > 30 * 60000) throw new Error("价格时间已过期");
  rows.at(-1).price = Number(ticker.lastPrice);
  const history = [];
  // Keep the complete common history after a full monthly RSI warm-up.
  // This avoids changing the available start date when the trend switches.
  const firstMonth = new Date(rows[0].time);
  const firstMonthIndex = firstMonth.getUTCFullYear() * 12 + firstMonth.getUTCMonth();
  let fearIndex = -1;
  for (let index = 200; index < rows.length; index++) {
    const time = rows[index].time;
    const date = new Date(time);
    if (date.getUTCFullYear() * 12 + date.getUTCMonth() - firstMonthIndex < 14) continue;
    while (fearIndex + 1 < fears.length && fears[fearIndex + 1].time <= time) fearIndex++;
    const fear = fears[fearIndex];
    // Retain the complete BTC price history; missing CMC observations stay empty.
    if (time < today) history.push(pointAt(rows, index, !fear || time - fear.time > 2 * 86400000 ? null : fear.value, blockHeights.get(time) ?? null));
  }
  // The latest index is intraday. Do not backdate it into completed historical days.
  const livePoint = pointAt(rows, rows.length - 1, currentFearValue, chainTip.height);
  history.push(livePoint);
  const current = history.at(-1);
  if (!current || current.date !== new Date(now).toISOString().slice(0, 10) || history.filter(p => p.position !== null).length < 300) throw new Error("可用历史仓位不足");
  const result = {
    current: { ...current, change24h: Number(ticker.priceChangePercent), high24h: Number(ticker.highPrice), low24h: Number(ticker.lowPrice),
      rsiFrame: current.trend === "up" ? "月线 RSI(14)" : "周线 RSI(14)" },
    history,
    meta: { schemaVersion: 6, modelId: "arcsine-70-80-20-wwi", priceSource: "Binance BTC/USDT", fearSource: "CoinMarketCap Fear & Greed", fearSourceId: "cmc",
      updatedAt: new Date(now).toISOString(), priceUpdatedAt: new Date(Number(ticker.closeTime)).toISOString(),
      fearUpdatedAt: new Date(currentFearTime).toISOString(), fearHistoryStart: new Date(fears[0].time).toISOString().slice(0, 10),
      fearSourceUrl: "https://coinmarketcap.com/charts/fear-and-greed-index/",
      blockSource: chainTip.source, blockObservedAt: new Date(chainTip.observedAt).toISOString(),
      formula: "80 × [0.5 + arcsin(clamp((100 − RSI − F&G)/70, −1, 1))/π] + 20 × (1 − WWI)",
      endpoint, degraded: false, rsiMethod: "Wilder RMA(14), UTC, forming period" },
  };
  if (!isMarketData(result)) throw new Error("计算结果校验失败");
  return result;
}

export function isMarketData(value) {
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-8;
  const pointValid = p => {
    if (!p || ![p.price, p.rsi, p.ma200].every(Number.isFinite) || p.price <= 0 || p.ma200 <= 0
      || p.rsi < 0 || p.rsi > 100 || !["up", "down"].includes(p.trend) || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)
      || !Number.isFinite(Date.parse(p.date)) || (p.fear !== null && (!Number.isFinite(p.fear) || p.fear < 0 || p.fear > 100))) return false;
    if (p.blockHeight !== null && (!Number.isSafeInteger(p.blockHeight) || p.blockHeight < 0)) return false;
    const wave = p.blockHeight === null ? null : wolfyWave(p.blockHeight);
    if (wave ? !close(p.wwi, wave.wwi) || p.wavePhase !== wave.wavePhase : p.wwi !== null || p.wavePhase !== null) return false;
    if (!wave || p.fear === null) return [p.position, p.marketContribution, p.cycleContribution].every(v => v === null);
    const expected = weightedAllocation(p.rsi, p.fear, wave.wwi);
    return p.position >= 0 && p.position <= 100 && Object.keys(expected).every(key => close(p[key], expected[key]));
  };
  return !!value && value.meta?.schemaVersion === 6 && value.meta.modelId === "arcsine-70-80-20-wwi" && value.meta.degraded === false
    && value.meta.fearSourceId === "cmc" && value.meta.fearSource === "CoinMarketCap Fear & Greed"
    && value.meta.fearSourceUrl === "https://coinmarketcap.com/charts/fear-and-greed-index/"
    && /^\d{4}-\d{2}-\d{2}$/.test(value.meta.fearHistoryStart)
    && Number.isFinite(Date.parse(value.meta.updatedAt)) && Number.isFinite(Date.parse(value.meta.fearUpdatedAt))
    && Number.isFinite(Date.parse(value.meta.priceUpdatedAt)) && Number.isFinite(Date.parse(value.meta.blockObservedAt))
    && ["mempool.space", "blockstream.info"].includes(value.meta.blockSource)
    && pointValid(value.current) && Number.isFinite(value.current.position)
    && [value.current.change24h, value.current.high24h, value.current.low24h].every(Number.isFinite)
    && Array.isArray(value.history) && value.history.length >= 2 && value.history.every((p, i) => pointValid(p)
      && (!i || Date.parse(p.date) > Date.parse(value.history[i - 1].date))
      && (p.date >= value.meta.fearHistoryStart || p.position === null))
    && Object.keys(value.history.at(-1)).every(key => value.history.at(-1)[key] === value.current[key]);
}
