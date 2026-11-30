#!/usr/bin/env node
// Prints one account entry for a partner dashboard: node scripts/partner-user.mjs <email> [password]
// Without a password, a random one is generated and printed once. Paste the entry
// into the server's env as PARTNER_USERS_<ID> (comma-separated for several accounts); never commit it.
import { randomBytes, scryptSync } from "node:crypto";

const [email, given] = process.argv.slice(2);
if (!email) {
  console.error("usage: node scripts/partner-user.mjs <email> [password]");
  process.exit(1);
}
const password = given ?? randomBytes(12).toString("base64url");
const salt = randomBytes(16).toString("hex");
const hash = scryptSync(password, salt, 32).toString("hex");
console.log(`account entry: ${email.toLowerCase()}:${salt}:${hash}`);
if (!given) console.log(`password: ${password}`);
