"use client";

import { LogOut, Moon, Sun } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useTheme } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/cn";
import { DICT, LANG_COOKIE, type Lang } from "@/lib/conaf/i18n";

const LINKS = [
  { href: "/", key: "overview" },
  { href: "/region/biobio", key: "regions", match: "/region" },
  { href: "/exportar", key: "export" },
  { href: "/datos", key: "data" },
  { href: "/metodologia", key: "method" },
] as const;

export function setLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

export function ConafNav({ lang, user }: { lang: Lang; user: string }) {
  const t = DICT[lang];
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  // the server may see the rewritten /conaf path, the browser the public one: compare without it
  const path = usePathname().replace(/^\/conaf(?=\/|$)/, "") || "/";

  return (
    <div className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <nav className="-mx-1 flex flex-wrap items-center gap-1 text-[14px]">
        {LINKS.map((l) => {
          const active = "match" in l ? path.startsWith(l.match) : path === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              className={cn("rounded-full px-3 py-1.5 transition", active ? "bg-panel-hover text-text" : "text-dim hover:text-text")}
            >
              {t.nav[l.key]}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center gap-1.5 text-[13px]">
        <div className="flex rounded-full border border-line p-0.5" role="group" aria-label="Idioma / Language">
          {(["es", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => {
                setLang(l);
                router.refresh();
              }}
              aria-pressed={lang === l}
              className={cn("rounded-full px-2.5 py-1 uppercase transition", lang === l ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
            >
              {l}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label={theme === "dark" ? "Light" : "Dark"}
          className="grid size-8 place-items-center rounded-full text-dim transition hover:bg-panel-hover hover:text-text"
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <span className="hidden max-w-[180px] truncate px-1 text-faint md:inline" title={user}>
          {user}
        </span>
        {/* a route handler, not a page: a full request is wanted */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/logout" className="grid size-8 place-items-center rounded-full text-dim transition hover:bg-panel-hover hover:text-text" aria-label={t.logout} title={t.logout}>
          <LogOut className="size-4" />
        </a>
      </div>
    </div>
  );
}
