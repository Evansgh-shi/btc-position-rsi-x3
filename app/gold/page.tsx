import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Gold from "../../components/gold";
import { isGold } from "../../lib/gold-model.mjs";
import "./gold.css";

export const metadata:Metadata = {
  title:"黄金估值 | XAU/USD",
  description:"根据 CAPE 半修正、完全修正与美国 M2 的滚动 20 年分位，查看五档动态黄金估值区间和各因子贡献。"
};

export default function GoldPage() {
  const snapshot:unknown=JSON.parse(readFileSync(join(process.cwd(),"public/data/gold.json"),"utf8"));
  if (!isGold(snapshot)) throw new Error("Invalid gold snapshot");
  return <Gold initial={snapshot}/>;
}
