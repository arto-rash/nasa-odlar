import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { readSession, SESSION_COOKIE } from "./lib/conaf/session";

// English lives at the bare address, so this rewrites "/explore" to the
// internal "/en/explore". Next keeps that rewrite internal only when its origin
// matches the server's own, and it spells loopback as "localhost" in the
// rewrite: so the standalone server must run with HOSTNAME=localhost, not
// 127.0.0.1, or every English page is proxied to itself and fails.
const intl = createMiddleware(routing);

// conaf.odlar.app (and conaf.localhost in development) is the gated CONAF pilot:
// every page needs the signed session cookie except the login page, and its paths
// map onto the internal /conaf segment. odlar.app never serves /conaf itself.
const hostOf = (req: NextRequest) => (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].trim();
const isConaf = (host: string) => host.split(":")[0].startsWith("conaf.");

/** Absolute URL on the address the visitor used (the server itself only knows localhost). */
function publicUrl(req: NextRequest, host: string, path: string): URL {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? req.nextUrl.protocol.replace(":", "");
  return new URL(path, `${proto}://${host}`);
}

export default async function proxy(req: NextRequest) {
  const host = hostOf(req);
  const { pathname, search } = req.nextUrl;

  if (isConaf(host)) {
    if (pathname === "/conaf" || pathname.startsWith("/conaf/")) {
      return NextResponse.redirect(publicUrl(req, host, (pathname.slice(6) || "/") + search));
    }
    const signedIn = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
    if (!signedIn && pathname !== "/login") {
      const next = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(publicUrl(req, host, `/login${next}`));
    }
    const url = req.nextUrl.clone();
    url.pathname = `/conaf${pathname === "/" ? "" : pathname}`;
    const res = NextResponse.rewrite(url);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }

  if (pathname === "/conaf" || pathname.startsWith("/conaf/")) {
    // to the subdomain (a bare IP address has none: then the page simply is not here)
    if (/^[\d.:[\]]+$/.test(host)) return new NextResponse(null, { status: 404 });
    return NextResponse.redirect(publicUrl(req, `conaf.${host.replace(/^www\./, "")}`, (pathname.slice(6) || "/") + search));
  }
  return intl(req);
}

export const config = { matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"] };
