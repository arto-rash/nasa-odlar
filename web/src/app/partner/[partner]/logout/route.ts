import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/partners/session";

export function GET() {
  // relative redirect: the server itself only knows its loopback address
  const res = new NextResponse(null, { status: 303, headers: { Location: "/login" } });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
