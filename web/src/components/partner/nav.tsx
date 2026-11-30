"use client";

import { ChevronDown, Database, Download, FileText, LayoutDashboard, LogOut, Map as MapIcon, Menu, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "@/components/layout/logo";
import { useTheme } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/cn";
import { fmtDate, LANG_COOKIE, type Lang } from "@/lib/partners/i18n";
import { groupName } from "@/lib/partners/registry";
import { usePartner } from "./context";

export const LANG_NAME: Partial<Record<Lang, string>> = { es: "Español", en: "English", az: "Azərbaycan", pt: "Português", fr: "Français" };

export function setLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

/* eslint-disable @next/next/no-img-element -- small fixed partner logo */
export function PartnerLogo({ className }: { className?: string }) {
  const { partner } = usePartner();
  return <img src={partner.logo.src} alt={partner.org} width={partner.logo.width} height={partner.logo.height} className={cn("h-9 w-auto", className)} />;
}

/** ODLAR's wordmark and the partner's logo, side by side. */
export function Brand({ large = false }: { large?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Wordmark className={large ? "h-7" : "h-[22px]"} />
      <span className={cn("w-px bg-line-strong", large ? "h-9" : "h-7")} aria-hidden />
      <PartnerLogo className={large ? "h-11" : "h-9"} />
    </div>
  );
}

/** Dashboard sidebar: the two logos, sections, the 16 regions, and the account at the bottom. */
export function PartnerSidebar({ user, dataEnd }: { user: string; dataEnd: string | null }) {
  const { partner, lang, t } = usePartner();
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const [open, setOpen] = useState(false);
  // the server may see the rewritten /conaf path, the browser the public one: compare without it
  const path = usePathname().replace(/^\/conaf(?=\/|$)/, "") || "/";
  const inRegions = path.startsWith("/region");
  // the list of groups opens by itself on their pages; elsewhere it stays folded so every section shows
  const [regionsToggled, setRegionsOpen] = useState<boolean | null>(null);
  const regionsOpen = regionsToggled ?? inRegions;

  const item = (href: string, label: string, Icon: typeof MapIcon, active: boolean) => (
    <Link
      href={href}
      onClick={() => setOpen(false)}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition",
        active ? "bg-panel-hover font-medium text-text" : "text-dim hover:bg-panel-hover/60 hover:text-text",
      )}
    >
      <Icon className={cn("size-[17px]", active ? "text-[var(--accent-text)]" : "text-faint")} />
      {label}
    </Link>
  );

  const body = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-5">
        <Link href="/" onClick={() => setOpen(false)}>
          <Brand />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        <div className="space-y-0.5">
          {item("/", t.nav.overview, LayoutDashboard, path === "/")}
          <button
            type="button"
            onClick={() => setRegionsOpen(!regionsOpen)}
            className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] transition", inRegions ? "text-text" : "text-dim hover:text-text")}
          >
            <MapIcon className={cn("size-[17px]", inRegions ? "text-[var(--accent-text)]" : "text-faint")} />
            <span className="flex-1">{t.nav.regions}</span>
            <ChevronDown className={cn("size-4 text-faint transition", regionsOpen ? "" : "-rotate-90")} />
          </button>
          {regionsOpen && (
            <ul className="mb-1 ml-[22px] border-l border-line pl-2">
              {partner.groups.map((r) => {
                const active = path === `/region/${r.id}` || r.units.some((u) => path === `/region/${u.slug}`);
                return (
                  <li key={r.id}>
                    <Link
                      href={`/region/${r.id}`}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-baseline gap-2 rounded-md px-2 py-[5px] text-[13px] transition",
                        active ? "bg-panel-hover text-text" : "text-dim hover:text-text",
                      )}
                    >
                      <span className="w-7 shrink-0 text-[11px] tabular text-faint">{r.code}</span>
                      <span className="truncate">{groupName(r, true)}</span>
                      {partner.focus.includes(r.id) && <span className="ml-auto size-1.5 shrink-0 self-center rounded-full bg-ember-500" aria-hidden />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {item("/download", t.nav.export, Download, path === "/download")}
          {item("/data", t.nav.data, Database, path === "/data")}
          {item("/method", t.nav.method, FileText, path === "/method")}
        </div>
      </nav>
      <div className="space-y-3 border-t border-line px-4 py-4 text-[13px]">
        {dataEnd && (
          <p className="text-[12px] text-faint">
            {t.overview.dataThrough} <span className="text-dim">{fmtDate(dataEnd, lang)}</span>
          </p>
        )}
        <div className="flex items-center gap-2">
          <div className="flex flex-1 rounded-lg border border-line p-0.5" role="group" aria-label="Idioma / Language">
            {partner.languages.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setLang(l);
                  router.refresh();
                }}
                aria-pressed={lang === l}
                className={cn("flex-1 rounded-md py-1 text-[12.5px] transition", lang === l ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
              >
                {LANG_NAME[l] ?? l}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Light" : "Dark"}
            className="grid size-8 place-items-center rounded-lg border border-line text-dim transition hover:text-text"
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-faint" title={user}>
            {user}
          </span>
          {/* a route handler, not a page: a full request is wanted */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/logout" className="inline-flex shrink-0 items-center gap-1.5 text-dim transition hover:text-text">
            <LogOut className="size-4" />
            {t.logout}
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* phones and small tablets: a top bar and a drawer */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-bg/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/">
          <Brand />
        </Link>
        <button type="button" onClick={() => setOpen(true)} aria-label="Menu" className="grid size-9 place-items-center rounded-lg border border-line text-dim">
          <Menu className="size-5" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] border-r border-line bg-panel">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-4 grid size-8 place-items-center rounded-lg text-dim">
              <X className="size-5" />
            </button>
            {body}
          </aside>
        </div>
      )}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-line bg-panel lg:block">{body}</aside>
    </>
  );
}
