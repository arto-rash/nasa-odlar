import { groupName } from "@/lib/partners/registry";
import type { PartnerView } from "@/lib/partners/types";
import type { ComboOption } from "./combobox";

/** Regions (with their code), each followed by its provinces, for a Combobox. */
export function regionOptions(partner: Pick<PartnerView, "groups">, { units = true, all }: { units?: boolean; all?: string } = {}): ComboOption[] {
  const out: ComboOption[] = all ? [{ value: "all", label: all }] : [];
  for (const g of partner.groups) {
    out.push({ value: g.id, label: g.code ? `${g.code} · ${groupName(g)}` : groupName(g), hint: units && g.units.length > 1 ? String(g.units.length) : undefined });
    if (units && g.units.length > 1) for (const u of g.units) out.push({ value: u.slug, label: u.name, hint: groupName(g, true), indent: true });
  }
  return out;
}
