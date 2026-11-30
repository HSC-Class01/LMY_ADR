import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "약물안전 탐색 | ADR Insight",
  description: "공공 의약품 안전정보와 이상사례 데이터를 탐색하는 연구용 AI 에이전트",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
