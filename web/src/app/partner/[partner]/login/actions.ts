"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword } from "@/lib/partners/auth";
import { getPartner } from "@/lib/partners/registry";
import { SESSION_COOKIE, SESSION_HOURS, signSession } from "@/lib/partners/session";

// at most 10 attempts per address per 10 minutes (one server process, kept in memory)
const attempts = new Map<string, number[]>();
function allowed(ip: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  attempts.set(ip, recent);
  return recent.length <= 10;
}

export type LoginState = { error: "credentials" | "limit" | "config" | null };

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  if (!allowed(ip)) return { error: "limit" };
  const partner = getPartner(String(form.get("partner") ?? ""));
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!partner || !email || !password || !checkPassword(partner.id, email, password)) return { error: "credentials" };
  const token = await signSession(partner.id, email);
  if (!token) return { error: "config" };
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
