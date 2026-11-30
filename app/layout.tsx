import type { Metadata } from "next";
import "./globals.css";
import "./analysis.css";

export const metadata: Metadata = {
  title: "의약품 이상사례 분석 | ADR Insight",
  description: "2019~2025년 의약품 이상사례 보고 추이와 증상·효능군별 통계를 비교하는 연구용 대시보드",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
