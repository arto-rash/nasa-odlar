"use client";

import { createContext, useContext, useMemo } from "react";
import { dictFor, type Dict } from "@/lib/partners/i18n";
import type { Lang, PartnerView, Text } from "@/lib/partners/types";

type Ctx = { partner: PartnerView; lang: Lang; t: Dict };
const PartnerCtx = createContext<Ctx | null>(null);

/** Partner, language and filled-in text for every client component of a dashboard. */
export function PartnerProvider({
  partner, lang, words, children,
}: {
  partner: PartnerView;
  lang: Lang;
  words: { area: Text; groupLabel: { one: Text; many: Text }; unitLabel: { one: Text; many: Text } };
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ partner, lang, t: dictFor(lang, { ...words, org: partner.org, seasonStart: partner.seasonStart }) }), [partner, lang, words]);
  return <PartnerCtx.Provider value={value}>{children}</PartnerCtx.Provider>;
}

export function usePartner(): Ctx {
  const v = useContext(PartnerCtx);
  if (!v) throw new Error("usePartner outside a partner dashboard");
  return v;
}
