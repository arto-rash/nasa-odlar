import type { Metadata, Viewport } from "next";
import { Geologica } from "next/font/google";
import { InlineScript } from "@/components/layout/inline-script";
import { getLang } from "@/lib/conaf/server";
import "../globals.css";

// Its own root: the CONAF pilot shares ODLAR's look but not its navigation or
// language routing (Spanish first, English on request, chosen by cookie).
const geologica = Geologica({ subsets: ["latin", "latin-ext"], variable: "--font-geologica", axes: ["SHRP"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "ODLAR · CONAF", template: "%s · ODLAR · CONAF" },
  robots: { index: false, follow: false },
  icons: { icon: "/icon.png", apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#111213" },
    { media: "(prefers-color-scheme: light)", color: "#f6f5f2" },
  ],
  width: "device-width",
  initialScale: 1,
};

// Same saved theme as odlar.app, applied before first paint.
const THEME_SCRIPT = `try{var t=localStorage.getItem('odlar-theme');document.documentElement.dataset.theme=t==='light'||t==='dark'?t:'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default async function ConafRoot({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang === "es" ? "es-CL" : "en"} data-theme="dark" suppressHydrationWarning className={geologica.variable}>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
