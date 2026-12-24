import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Sp500 from "../../components/sp500";
import { isValuation } from "../../lib/sp500-model.mjs";

export const metadata: Metadata = { title: "标普 500 估值 | CAPE＋分批释放现金", description: "分开查看 Shiller CAPE、标普 500 收盘与 252 日回撤，核对定投与储备释放档位。" };

export default function Sp500Page() {
  const data: unknown = JSON.parse(readFileSync(join(process.cwd(), "public/data/sp500.json"), "utf8"));
  if (!isValuation(data)) throw new Error("Invalid S&P 500 valuation snapshot");
  return <Sp500 initial={data} />;
}
