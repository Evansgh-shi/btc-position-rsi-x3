import { mkdirSync, writeFileSync, renameSync } from "node:fs";
import { collectMarketData } from "../lib/collect-market.mjs";
import { refreshSp500 } from "./refresh-sp500.mjs";
import { refreshHype } from "./refresh-hype.mjs";
import { refreshGold } from "./refresh-gold.mjs";
const snapshot = await collectMarketData();
mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/market.json.tmp", JSON.stringify(snapshot));
renameSync("public/data/market.json.tmp", "public/data/market.json");
console.log(JSON.stringify({ updatedAt: snapshot.meta.updatedAt, price: snapshot.current.price,
  position: snapshot.current.position, rsi: snapshot.current.rsi, history: snapshot.history.length, endpoint: snapshot.meta.endpoint,
  fear: snapshot.current.fear, fearSource: snapshot.meta.fearSource, fearUpdatedAt: snapshot.meta.fearUpdatedAt,
  fearHistoryStart: snapshot.meta.fearHistoryStart, allocationPoints: snapshot.history.filter(p=>p.position!==null).length,
  blockHeight: snapshot.current.blockHeight, wwi: snapshot.current.wwi,
  marketContribution: snapshot.current.marketContribution, cycleContribution: snapshot.current.cycleContribution }));
await refreshSp500().catch(error => console.warn("S&P 500 refresh failed; retaining its last snapshot:", error.message));
await refreshHype().catch(error => console.warn("HYPE refresh failed; retaining its last snapshot:", error.message));
await refreshGold().catch(error => console.warn("Gold refresh failed; retaining its last snapshot:", error.message));
