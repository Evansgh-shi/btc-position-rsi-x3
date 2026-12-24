import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Gold from "../../components/gold";
import { isGold } from "../../lib/gold-model.mjs";
import "./gold.css";

export const metadata:Metadata = {
  title:"黄金估值 | XAU/USD",
  description:"查看私人投资黄金相对全球股债及广义货币的估值，跟踪美国实际利率与央行购金，并模拟配置情景。"
};

export default function GoldPage() {
  const snapshot:unknown=JSON.parse(readFileSync(join(process.cwd(),"public/data/gold.json"),"utf8"));
  if (!isGold(snapshot)) throw new Error("Invalid gold snapshot");
  return <Gold initial={snapshot}/>;
}
