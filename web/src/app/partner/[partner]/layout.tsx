import type { Metadata, Viewport } from "next";
import { Geologica } from "next/font/google";
import { notFound } from "next/navigation";
import { InlineScript } from "@/components/layout/inline-script";
import { PartnerProvider } from "@/components/partner/context";
import { getPartner } from "@/lib/partners/registry";
import { getLang, viewOf } from "@/lib/partners/server";
import "../../globals.css";
import "./partner.css";

// Its own root: partner dashboards share ODLAR's look but not its navigation or
// language routing (the partner's languages, chosen by cookie).
const geologica = Geologica({ subsets: ["latin", "latin-ext"], variable: "--font-geologica", axes: ["SHRP"], display: "swap" });

const HTML_LANG: Record<string, string> = { es: "es-CL", en: "en", az: "az", pt: "pt", fr: "fr" };

export async function generateMetadata({ params }: { params: Promise<{ partner: string }> }): Promise<Metadata> {
  const p = getPartner((await params).partner);
  return {
    title: { default: `ODLAR · ${p?.org ?? ""}`, template: `%s · ODLAR · ${p?.org ?? ""}` },
    robots: { index: false, follow: false },
    icons: { icon: "/icon.png", apple: "/apple-icon.png" },
  };
}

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

export default async function PartnerRoot({ children, params }: { children: React.ReactNode; params: Promise<{ partner: string }> }) {
  const p = getPartner((await params).partner);
  if (!p) notFound();
  const lang = await getLang(p);
  return (
    <html lang={HTML_LANG[lang] ?? lang} data-theme="dark" suppressHydrationWarning className={geologica.variable}>
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="min-h-dvh">
        <PartnerProvider partner={viewOf(p)} lang={lang} words={{ area: p.area, groupLabel: p.groupLabel, unitLabel: p.unitLabel }}>
          {children}
        </PartnerProvider>
      </body>
    </html>
  );
}
