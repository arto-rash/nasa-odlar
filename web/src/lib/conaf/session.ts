// Signed session cookie for the CONAF dashboard. Web Crypto only, so the same
// code verifies the cookie in the proxy (before any page renders) and on the server.
// Temporary pilot access: accounts come from the CONAF_USERS env variable (see
// auth.ts); this replaces nothing in ODLAR's own account system.

export const SESSION_COOKIE = "conaf_session";
export const SESSION_HOURS = 12;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function secret(): string | null {
  const s = process.env.CONAF_SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

export async function signSession(email: string): Promise<string | null> {
  const s = secret();
  if (!s) return null;
  const payload = b64url(enc.encode(JSON.stringify({ e: email, x: Date.now() + SESSION_HOURS * 3600_000 })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(s), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** The signed-in email, or null for a missing, forged or expired cookie. */
export async function readSession(token: string | undefined): Promise<string | null> {
  const s = secret();
  if (!s || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(s), fromB64url(sig) as BufferSource, enc.encode(payload));
    if (!ok) return null;
    const { e, x } = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return typeof e === "string" && typeof x === "number" && x > Date.now() ? e : null;
  } catch {
    return null;
  }
}
