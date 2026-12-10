import "server-only";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { type Dict, dictFor, isLang, LANG_COOKIE } from "./i18n";
import { getPartner } from "./registry";
import { readSession, SESSION_COOKIE } from "./session";
import type { Lang, PartnerConfig, PartnerView } from "./types";

/** The partner of this route, or a 404. */
export async function partnerOf(params: Promise<{ partner: string }>): Promise<PartnerConfig> {
  const p = getPartner((await params).partner);
  if (!p) notFound();
  return p;
}

export async function getLang(p: PartnerConfig): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v, p.languages) ? v : p.languages[0];
}

export async function getT(p: PartnerConfig) {
  const lang = await getLang(p);
  return { lang, t: dictFor(lang, p) };
}

/** A page's browser-tab title, in the language the visitor chose (its sidebar name). */
export const navMetadata =
  (key: keyof Dict["nav"]) =>
  async ({ params }: { params: Promise<{ partner: string }> }): Promise<Metadata> => {
    const { t } = await getT(await partnerOf(params));
    return { title: t.nav[key] };
  };

export async function currentUser(p: PartnerConfig): Promise<string | null> {
  return readSession(p.id, (await cookies()).get(SESSION_COOKIE)?.value);
}

export type { PartnerView } from "./types";
export const viewOf = (p: PartnerConfig): PartnerView => ({
  id: p.id, org: p.org, orgFull: p.orgFull, logo: p.logo, languages: p.languages, bounds: p.bounds,
  seasonStart: p.seasonStart, groups: p.groups, focus: p.focus, shapes: p.shapes, country: p.country, hasValidation: !!p.validation,
});
