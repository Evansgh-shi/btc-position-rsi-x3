import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BTC 仓位仪表盘",
  description: "使用反正弦积分与狼波周期按 80/20 加权的 BTC 仓位仪表盘",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
