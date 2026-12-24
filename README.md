# BTC 动态仓位仪表盘

按 80/20 结合反正弦市场信号和狼波周期的 BTC 仓位参考网页。

## 黄金估值页

`/gold/` 展示 XAU/USD 与两种独立口径。私人投资黄金只计金条金币、黄金 ETF 和 OTC（估算），不含官方储备、首饰及工业用金。每吨 = 1,000,000 ÷ 31.1034768 金衡盎司。

- 配置情景：配置比例 ×（全球股票市值 + 债券未偿额）÷ 私人投资金盎司数。用 1.5%、2%、2.5%、3%、3.5% 分档，2%–3% 是情景假设而非历史置信区间。输入改变时重算，价格只影响所在档位。
- 四因子压力（实验）：投资金市值/股债 40%，投资金市值/全球广义货币 25%，美国 10 年期实际利率 20%，央行及其他官方机构净购买/矿产金 15%（反向）。各自按 2015–2025 年度样本排序，在相邻样本的序位间插值并限制到 0–100，再按权重相加。分数本身不是历史分位，≤20、>70 是观察阈值，不是买卖信号。
- 固定参考样本：私人投资金按 62,400 吨近似，[Voima](https://www.voimagold.com/charts/) 的 12 月黄金均价及广义货币、[SIFMA 2026 年鉴](https://www.sifma.org/research/reports/fact-book) 表 1 与表 3 年末全球总额、[FRED DFII10](https://fred.stlouisfed.org/series/DFII10) 年末最后可用值、[WGC 年报](https://www.gold.org/goldhub/research/gold-demand-trends) 次年报告对上年的修订值（2025 使用当年年报）。样本少、频率不同，不是历史交易回测。
- `node scripts/refresh-gold.mjs` 或 GitHub Pages 原行情更新流程采集 [Gold API 现货](https://gold-api.com/assets/gold)、实际利率、[WGC 存量](https://www.gold.org/goldhub/data/how-much-gold)、同一供需报告最近四季或全年合计、Voima 货币及 SIFMA 股债。低频来源成功后当日不重复拉取；失败时沿用最近有效数据和原始日期。浏览器每 5 分钟检查快照。情景控件只影响本页，不写入行情。

## 标普 500 估值页

`/sp500/` 独立显示 Shiller 月度 CAPE（[Flash Finance US](https://flashfinanceusa.com/data/markets/shiller-pe-cape-ratio/)）、CAPE 阈值、最新收盘、过去 252 个交易日最高收盘与回撤（[FRED](https://fred.stlouisfed.org/series/SP500)），不发布历史价格序列。CAPE 低于 35 时为 2x、释放全部剩余储备；否则按 0%、5%、10%、15%、20% 的回撤下限，定投分别为 0x/1x/2x/2x/2x，释放剩余储备 0%/20%/50%/70%/100%。1x 是半档，2x 是原常规档。每档每轮只释放一次，重新达到 252 日最高收盘或 CAPE 跌破 35 后重置。页面不记录购买或显示投资金额。月度最新值可能修订。可单独运行 `node scripts/refresh-sp500.mjs`，原有行情发布管道也会尝试刷新，失败则保留最后快照。

## HYPE 估值页

`/hype/` 以 [CoinGecko 每日流通市值及价格](https://www.coingecko.com/en/coins/hyperliquid/historical_data) 和 [DefiLlama Hyperliquid 协议收入](https://defillama.com/protocol/hyperliquid) 的同名 UTC 日期对齐，不使用 FDV。以过去 30、90 天日均收入及 365 天指数加权日均收入（半衰期 60 天）各乘 365，分别作为三个收入倍数的分母，分子为当日流通市值。三者等权，取连续 365 日综合倍数排名，不在自然年重置。窗口含最新完整日，需 729 天收入；并列值取平均名次，百分位为 (名次−1)/364，≤20% 低估、>70% 高估，其他为合理。图上三条虚线用当前窗口线性插值分位数，不用于历史回测。

独立观察项不参与倍数：Hyperliquid Perps 未平仓量除以 DefiLlama 同日链上 OI 总计；Hyperliquid 链的 USDC 余额及其 7、30 天净变化（净流入代理，非交易所存提款明细）；Yahoo Finance 报价的 [CME 联邦基金期货](https://www.cmegroup.com/markets/interest-rates/stirs/30-day-federal-fund/specs) 以 100 减交割月报价，展示 1/3/6/12 个月后各月隐含利率。运行 `node scripts/refresh-hype.mjs` 或沿用已有行情更新流程，按来源保留最近有效结果及其日期。缺失时不补零；日期过旧会显示提示。

## BTC 模型

```text
x = clip(100 − RSI(14) − 恐贪指数, −70, 70)
A = 0.5 + arcsin(x / 70) / π
参考仓位（%）= 80 × A + 20 × (1 − WWI)
```

- 使用 200 日均线判断趋势。
- 上涨趋势参考月线 RSI(14)。
- 下跌趋势参考周线 RSI(14)。
- 纯反正弦积分：`A` 为密度 `1 / (π√(70² − t²))` 自 −70 积至 x 的面积，总面积为 1。没有四次幂压缩、双触发或固定底仓。
- 狼波按 [WolfyXBT 原版定义](https://github.com/wolfyxbt/wolfy-wave-index#计算公式)从 BTC 区块高度分段线性计算：相位为 `(h + 78,750) mod 210,000`，前 157,500 块从 0 线性升至 1，剩余 52,500 块线性降回 0。周期加权贡献为 0 至 20 个百分点。周期阶段不是价格预测。
- 当前高度来自 mempool.space，失败时查询 Blockstream。历史按 Coin Metrics 日度出块数量累计，以 mempool.space 验证的 2024-04-20 UTC 日末高度 840,128 为锚；日度数据发布滞后时用已结束日期的区块查询补齐。历史按日末高度计算，当前不使用模拟值。
- BTC 价格和 K 线优先使用 Binance 公开数据。
- 恐贪指数使用 CoinMarketCap 官方 Keyless Public API，无需账号或 API Key。币安客户端恐贪小组件同样从 CMC 同步；更新时刻不同仍可能短暂不同。
- 使用币安官方公开行情专用域名 `data-api.binance.vision`，不可用时尝试主域名。
- GitHub Actions 约每 15 分钟采集、校验并发布真实行情快照（调度可能延迟）；浏览器只读取 JSON，不直接跨域请求交易所或 CMC。
- 原 Sites 站点提供同源 `/data/market.json` 服务端接口，缓存检查间隔 5 分钟。优先同步 GitHub 的快照，再尝试交易所和 CMC 采集；失败则保留最后真实 CMC 数据，不回退到不同口径的指数。GitHub 页面可使用该接口作为额外备源。部分 Worker 出口受到交易所地域限制，不能保证该备源逐分钟更新。
- 首屏 HTML 已包含真实仓位，JavaScript 加载失败也能显示数值。刷新失败保留上次真实数据，超过 6 小时明确提示更新延迟，不生成演示仓位。
- RSI 使用 Wilder RMA(14)，从 2017 年起的币安日线按 UTC 聚合周/月，包含计算点当期未收盘值。
- MA200 使用计算点之前 200 个已收盘日线，历史计算不读取未来价格或恐贪值。
- CMC 当前值使用 `/public-api/v3/fear-and-greed/latest` 的实时值和真实更新时间，历史使用 `/historical` 按 500 条分页获取的 UTC 日度数据；不把当前值回填到已结束的历史日期。
- 价格保留 2018-10 起的完整区间；CMC 可用历史从 2023-06-29 开始，缺少 CMC 或区块数据的日期没有组合仓位，不补零、不混用其他指数。当前点使用 CMC 最新读数和实际链顶。
- 快照为 schema v5，独立浏览器缓存，不接受旧模型快照。
- [币安小组件数据源说明](https://www.binance.com/en-TR/support/faq/detail/44741c6a1ff64008826761ee7598d774) · [CMC 官方接口说明](https://coinmarketcap.com/api/documentation/pro-api-reference/keyless-public-api)

## 在线访问

支持右上角中文 / English 切换并记住选择。BTC 价格与 RSI 使用相同的数字字号。
BTC 价格历史始于 2018-10，CMC 仓位历史始于 2023-06-29，图表明确标注缺失区间。
图表提供 30 天、90 天、半年、1 年、3 年、5 年、全部范围；+ / − 缩放，‹ / › 与时间滑块平移，重置返回最近 90 天。

默认「十位档」把模型总仓位四舍五入到最接近的 10 个百分点（85% → 90%），并平滑连接历史日度档位。仪表盘与历史图的切换同步；「精细」使用未经档位取整的仓位，数字显示一位小数。切换只改变显示，不影响原始数据、仓位贡献或模型公式。

- [公开站点](https://btc-position-rsi-x3.hakimi666.chatgpt.site)
- [GitHub Pages](https://evansgh-shi.github.io/btc-position-rsi-x3/)

## 本地运行

```bash
pnpm install
pnpm refresh:market
pnpm dev
```

## 构建

```bash
pnpm build
```

构建产物位于 `dist/`。

GitHub Pages 构建：`DEPLOY_TARGET=github pnpm build`；普通域名构建无需该变量。
`pnpm test` 校验 Wilder RSI、狼波周期锚点、反正弦归一化及 80/20 权重、历史无未来数据与失效数据拒绝策略。
构建还会逐项验证 HTML 引用的 CSS/JavaScript 文件是否存在。

采集失败时工作流会停止发布，已有线上版本继续服务。快照刷新不会自动写入默认分支。
GitHub 的公开仓库定时任务可能在仓库连续 60 天无活动后自动停用；若看到更新延迟，请在 Actions 中检查并重新启用。

> 本项目仅用于量化观察与仓位参考，不构成投资建议。
