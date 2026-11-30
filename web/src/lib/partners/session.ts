// Signed session cookie for partner dashboards. Web Crypto only, so the same code
// verifies the cookie in the proxy (before any page renders) and on the server.
// A session belongs to one partner: CONAF's cookie never opens another dashboard,
// and each subdomain has its own cookie anyway (no Domain attribute).
// Secret: PARTNER_SESSION_SECRET (≥ 32 chars) in the server env.

export const SESSION_COOKIE = "partner_session";
export const SESSION_HOURS = 12;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function secret(): string | null {
  const s = process.env.PARTNER_SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

export async function signSession(partner: string, email: string): Promise<string | null> {
  const s = secret();
  if (!s) return null;
  const payload = b64url(enc.encode(JSON.stringify({ p: partner, e: email, x: Date.now() + SESSION_HOURS * 3600_000 })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(s), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** The signed-in email for this partner, or null for a missing, forged, expired or other partner's cookie. */
export async function readSession(partner: string, token: string | undefined): Promise<string | null> {
  const s = secret();
  if (!s || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(s), fromB64url(sig) as BufferSource, enc.encode(payload));
    if (!ok) return null;
    const { p, e, x } = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return p === partner && typeof e === "string" && typeof x === "number" && x > Date.now() ? e : null;
  } catch {
    return null;
  }
}
