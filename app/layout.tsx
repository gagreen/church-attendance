import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "교회 출석 관리",
  description: "교회 주일학교 출석 관리 웹앱",
};

// cover: 하단 메뉴가 기기의 안전 영역(safe-area-inset)을 계산할 수 있게 한다.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // 첫 화면을 그리기 전에 스크립트가 dark 클래스를 붙이므로 서버 HTML과 class가 다를 수 있다.
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
