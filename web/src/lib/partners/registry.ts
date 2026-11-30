// Every partner dashboard. Adding an organisation = one config file + one line here
// (and its accounts in the server env). Lookups go through these functions only, so
// the admin dashboard can later serve the same configs from the database instead.
import { CONAF } from "./conaf/config";
import type { Group, PartnerConfig, Unit } from "./types";

const PARTNERS: PartnerConfig[] = [CONAF];

export const ROOT_DOMAINS = ["odlar.app", "localhost"];

export function getPartner(id: string): PartnerConfig | undefined {
  return PARTNERS.find((p) => p.id === id);
}

/** conaf.odlar.app (or conaf.localhost:3000 in development) → CONAF. */
export function partnerForHost(host: string): PartnerConfig | undefined {
  const h = host.split(":")[0].toLowerCase();
  for (const root of ROOT_DOMAINS) {
    if (!h.endsWith(`.${root}`)) continue;
    const sub = h.slice(0, -root.length - 1);
    return PARTNERS.find((p) => p.subdomain === sub);
  }
}

export const listPartners = () => PARTNERS;

export const groupById = (p: PartnerConfig, id: string): Group | undefined => p.groups.find((g) => g.id === id);

export function unitBySlug(p: PartnerConfig, slug: string): { group: Group; unit: Unit } | undefined {
  for (const group of p.groups) {
    const unit = group.units.find((u) => u.slug === slug);
    if (unit) return { group, unit };
  }
}

export const allUnits = (p: PartnerConfig) => p.groups.flatMap((g) => g.units.map((u) => ({ ...u, group: g.id })));

export const groupName = (g: Group, short = false) => (short ? (g.short ?? g.name) : g.name);
