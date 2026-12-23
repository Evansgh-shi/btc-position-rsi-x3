import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BTC 仓位仪表盘",
  description: "以 50% 为中枢，结合 RSI、CMC 恐贪指数和狼波周期的 BTC 仓位参考",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
