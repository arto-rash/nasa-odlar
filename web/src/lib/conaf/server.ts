import "server-only";
import { cookies } from "next/headers";
import { DICT, isLang, LANG_COOKIE, type Lang } from "./i18n";
import { readSession, SESSION_COOKIE } from "./session";

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "es";
}

export async function getT() {
  const lang = await getLang();
  return { lang, t: DICT[lang] };
}

export async function currentUser(): Promise<string | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}
