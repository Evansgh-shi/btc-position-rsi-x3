import { buildMarketData } from "./market-model.mjs";
const endpoints = ["https://data-api.binance.vision", "https://api.binance.com"];
const cmcBase = "https://pro-api.coinmarketcap.com/public-api/v3/fear-and-greed";
const dayMs = 86400000;
const coinMetricsBlocks = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=BlkCnt&frequency=1d&start_time=2009-01-03&page_size=10000";
const explorerHosts = ["mempool.space", "blockstream.info"];
export async function fetchMarketJson(url, { fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), timeoutMs = 12000 } = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs);
    let retryDelay = null;
    try {
      const response = await fetcher(url, { signal: controller.signal, headers: { "User-Agent": "btc-position-dashboard/3", "Accept": "application/json" } });
      if (response.status === 429 && attempt < 3) {
        const retryAfter = response.headers.get("retry-after");
        const requested = retryAfter === null ? 0 : /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now());
        await response.body?.cancel();
        if (requested > 20000) throw new Error(`HTTP 429 at ${new URL(url).host}; server requested a longer retry delay`);
        retryDelay = Math.max(Number.isFinite(requested) ? requested : 0, 2000 * 2 ** attempt);
      } else {
        if (!response.ok) {
          await response.body?.cancel();
          if (response.status >= 500 && attempt === 0) retryDelay = 1000;
          else throw new Error(`HTTP ${response.status} at ${new URL(url).host}`);
        } else {
          return await response.json();
        }
      }
    } catch (error) {
      if ((controller.signal.aborted || error instanceof TypeError) && attempt === 0) retryDelay = 1000;
      else if (controller.signal.aborted) throw new Error(`Request timed out: ${new URL(url).hostname}`);
      else throw error;
    } finally { clearTimeout(timer); }
    await pause(retryDelay);
  }
}

export function dailyBlockHeights(body) {
  const rows = body?.data, day0 = Date.UTC(2009, 0, 3);
  const anchorDay = Date.UTC(2024, 3, 20), anchorHeight = 840128;
  if (!Array.isArray(rows) || body.next_page_url || body.next_page_token) throw new Error("区块历史数据不完整");
  const cumulative = new Map();
  let cumulativeBlocks = 0;
  for (const [index, row] of rows.entries()) {
    const time = Date.parse(row.time), count = Number(row.BlkCnt);
    if (row.asset !== "btc" || time !== day0 + index * dayMs || row.BlkCnt == null || !Number.isSafeInteger(count) || count < 0 || count > 2000) throw new Error("区块历史日期或数量无效");
    cumulativeBlocks += count;
    cumulative.set(time, cumulativeBlocks);
  }
  // Anchor cumulative daily counts to the explorer's last block before 2024-04-21 UTC.
  const anchor = cumulative.get(anchorDay);
  if (anchor === undefined || Math.abs(anchor - anchorHeight) > 100) throw new Error("区块历史锚点无效");
  return new Map([...cumulative].map(([time, count]) => [time, Math.max(0, count + anchorHeight - anchor)]));
}

async function collectBlockHistory(today) {
  const blockHeights = dailyBlockHeights(await fetchMarketJson(coinMetricsBlocks));
  let lastDay = [...blockHeights.keys()].at(-1);
  if (lastDay < today - 4 * dayMs) throw new Error("区块历史数据超过四天未更新");
  for (let day = lastDay + dayMs; day < today; day += dayMs) {
    const end = day + dayMs;
    const block = await fetchMarketJson(`https://mempool.space/api/v1/mining/blocks/timestamp/${end / 1000 - 1}`);
    const time = Date.parse(block?.timestamp);
    if (!Number.isSafeInteger(block?.height) || !Number.isFinite(time) || time < day || time >= end) throw new Error("日末区块高度无效");
    blockHeights.set(day, block.height);
  }
  return blockHeights;
}

async function collectChainTip() {
  for (const source of explorerHosts) {
    try {
      const [block] = await fetchMarketJson(`https://${source}/api/blocks`, {timeoutMs: 6500});
      const observedAt = Date.now(), blockTime = block?.timestamp * 1000;
      if (!Number.isSafeInteger(block?.height) || block.height < 0 || !Number.isFinite(blockTime)
        || blockTime < observedAt - 3 * 3600000 || blockTime > observedAt + 2 * 3600000) throw new Error("链顶数据无效或过期");
      return { height: block.height, observedAt, source };
    } catch { /* Try the other Bitcoin explorer. */ }
  }
  throw new Error("无法获取当前比特币区块高度");
}
export function parseCmcLatest(body) {
  const value = body?.data?.value, time = Date.parse(body?.data?.update_time);
  if (!body?.status || Number(body.status.error_code) !== 0 || !Number.isFinite(value) || value < 0 || value > 100 || !Number.isFinite(time)) throw new Error("CMC 当前恐贪数据无效");
  return { value, timestamp: time / 1000 };
}

export function parseCmcHistory(body) {
  if (!body?.status || Number(body.status.error_code) !== 0 || !Array.isArray(body.data)) throw new Error("CMC 历史恐贪响应无效");
  return body.data.map(item => {
    const timestamp = Number(item.timestamp), value = item.value;
    if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp % 86400 !== 0 || !Number.isFinite(value) || value < 0 || value > 100) throw new Error("CMC 历史恐贪数据无效");
    return { timestamp, value };
  });
}

export async function collectCmcFear() {
  const fearLatest = parseCmcLatest(await fetchMarketJson(`${cmcBase}/latest`, {timeoutMs: 18000}));
  const fearItems = [];
  let complete = false;
  for (let start = 1; start <= 10001; start += 500) {
    const page = parseCmcHistory(await fetchMarketJson(`${cmcBase}/historical?start=${start}&limit=500`, {timeoutMs: 18000}));
    if (page.some((item, index) => (index ? page[index - 1].timestamp : fearItems.at(-1)?.timestamp ?? Infinity) <= item.timestamp)) throw new Error("CMC 历史分页时间顺序无效");
    fearItems.push(...page);
    if (page.length < 500) { complete = true; break; }
  }
  if (!complete || fearItems.length < 300) throw new Error("CMC 历史恐贪数据不足或分页未完成");
  return { fearItems, fearLatest };
}

async function marketFrom(endpoint, sentiment, blocks) {
  const daily = [];
  let start = Date.UTC(2017, 7, 17);
  for (let page = 0; page < 10; page++) {
    const part = await fetchMarketJson(`${endpoint}/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&startTime=${start}`);
    if (!Array.isArray(part) || !part.length) break;
    daily.push(...part);
    start = Number(part.at(-1)[0]) + 86400000;
    if (part.length < 1000) break;
  }
  const [ticker, chainTip] = await Promise.all([fetchMarketJson(`${endpoint}/api/v3/ticker/24hr?symbol=BTCUSDT`), collectChainTip()]);
  return buildMarketData({ daily, ticker, ...sentiment, blockHeights: blocks, chainTip, endpoint, fetchedAt: Date.now() });
}
export async function collectMarketData() {
  // Never silently replace CMC with a differently defined sentiment index.
  const today = Math.floor(Date.now() / dayMs) * dayMs;
  const [sentiment, blocks] = await Promise.all([collectCmcFear(), collectBlockHistory(today)]);
  const errors = [];
  for (const endpoint of endpoints) {
    try { return await marketFrom(endpoint, sentiment, blocks); }
    catch (error) { errors.push(`${endpoint}: ${error.message}`); }
  }
  throw new Error(`行情采集失败；未覆盖已有快照。${errors.join("; ")}`);
}
