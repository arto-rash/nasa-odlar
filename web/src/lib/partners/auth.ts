import "server-only";
import { scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Partner accounts, from the server's env only (never the repo), one variable per partner:
 *   PARTNER_USERS_CONAF="email:salt:hash,email2:salt2:hash2"
 * where hash = scrypt(password, salt, 32) in hex. `node web/scripts/partner-user.mjs
 * <email> [password]` prints an entry. Emails are compared lower-cased. Temporary:
 * the admin dashboard will keep accounts in the database.
 */
export const usersEnvKey = (partner: string) => `PARTNER_USERS_${partner.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;

function accounts(partner: string): Map<string, { salt: string; hash: string }> {
  const out = new Map<string, { salt: string; hash: string }>();
  for (const entry of (process.env[usersEnvKey(partner)] ?? "").split(",")) {
    const [email, salt, hash] = entry.trim().split(":");
    if (email && salt && hash) out.set(email.toLowerCase(), { salt, hash });
  }
  return out;
}

export function checkPassword(partner: string, email: string, password: string): boolean {
  const acc = accounts(partner).get(email.trim().toLowerCase());
  // same work for unknown accounts, so timing does not reveal which emails exist
  const salt = acc?.salt ?? "0000000000000000";
  const got = scryptSync(password, salt, 32);
  const want = Buffer.from(acc?.hash ?? "00".repeat(32), "hex");
  return Boolean(acc) && want.length === got.length && timingSafeEqual(got, want);
}
