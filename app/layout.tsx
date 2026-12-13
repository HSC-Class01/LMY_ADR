import type { Metadata } from "next";
import "./globals.css";
import "./analysis.css";

export const metadata: Metadata = {
  title: "의약품 통합 검색·안전정보 | ADR Insight",
  description: "증상·의약품명·성분명을 한 번에 검색하고 식약처 공공데이터 기반 의약품 효능, 용법, 주의사항과 안전정보를 확인하세요.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
