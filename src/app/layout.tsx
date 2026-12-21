import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import "@/styles/portal.css";
import "@/styles/app.css";
import DomTranslator from "@/i18n/DomTranslator";

// adjustFontFallback off: glyphs missing from Inter (← →) fall back to system-ui, as in the prototype.
const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter", display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  title: "B2Tex portal",
  description: "B2Tex textile export portal: manufacturer, buyer and moderator panels.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {children}
        <DomTranslator />
      </body>
    </html>
  );
}
