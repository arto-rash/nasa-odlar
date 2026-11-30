"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { ExploreClient } from "@/components/explore/explore-client";
import { ExploreScopeProvider } from "@/components/explore/scope";
import es from "@/lib/partners/explore-es.json";
import type { TimelinePoint } from "@/lib/types";
import en from "../../../messages/en.json";
import { usePartner } from "./context";

/** ODLAR's own Explore (timeline, play/pause, satellite view, fires, forecast
 *  weeks, area drawing) limited to the partner's country, in the partner's language. */
export function PartnerExplore({ timeline, initialWeek }: { timeline: TimelinePoint[]; initialWeek: string }) {
  const { partner, lang } = usePartner();
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } } }));
  // Explore's text in Spanish where the dashboard is in Spanish; English otherwise.
  // The locale stays "en" so its links ("/region/…") match the dashboard's own paths.
  const messages = lang === "es" ? { ...en, ...es } : en;
  return (
    <div className="fixed inset-x-0 bottom-0 top-[61px] z-0 lg:left-[264px] lg:top-0">
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <QueryClientProvider client={client}>
          <Tooltip.Provider delayDuration={120} skipDelayDuration={300}>
            <ExploreScopeProvider value={{ country: partner.country, bounds: partner.bounds }}>
              <ExploreClient timeline={timeline} initialWeek={initialWeek} />
            </ExploreScopeProvider>
          </Tooltip.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );
}
