import "server-only";
import { scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Pilot accounts, from the server's env only (never the repo):
 *   CONAF_USERS="email:salt:hash,email2:salt2:hash2"
 * where hash = scrypt(password, salt, 32) in hex. `node web/scripts/conaf-user.mjs
 * <email> <password>` prints a line to paste in. Emails are compared lower-cased.
 */
function accounts(): Map<string, { salt: string; hash: string }> {
  const out = new Map<string, { salt: string; hash: string }>();
  for (const entry of (process.env.CONAF_USERS ?? "").split(",")) {
    const [email, salt, hash] = entry.trim().split(":");
    if (email && salt && hash) out.set(email.toLowerCase(), { salt, hash });
  }
  return out;
}

export function checkPassword(email: string, password: string): boolean {
  const acc = accounts().get(email.trim().toLowerCase());
  // same work for unknown accounts, so timing does not reveal which emails exist
  const salt = acc?.salt ?? "0000000000000000";
  const got = scryptSync(password, salt, 32);
  const want = Buffer.from(acc?.hash ?? "00".repeat(32), "hex");
  return Boolean(acc) && want.length === got.length && timingSafeEqual(got, want);
}
