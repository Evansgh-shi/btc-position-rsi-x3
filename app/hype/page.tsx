import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import HypeDashboard from "../../components/hype";
import { isHype } from "../../lib/hype-model.mjs";

export const metadata: Metadata = {
  title:"HYPE 估值 | Hyperliquid",
  description:"流通市值与三项年化收入倍数的滚动 365 天分位，附持仓量、USDC 和美元利率预期。"
};

export default function HypePage() {
  const data:unknown = JSON.parse(readFileSync(join(process.cwd(),"public/data/hype.json"),"utf8"));
  if (!isHype(data)) throw new Error("Invalid HYPE snapshot");
  return <HypeDashboard initial={data} />;
}
