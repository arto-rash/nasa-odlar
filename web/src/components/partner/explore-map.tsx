"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ExploreScopeProvider } from "@/components/explore/scope";
import es from "@/lib/partners/explore-es.json";
import type { TimelinePoint } from "@/lib/types";
import en from "../../../messages/en.json";
import { usePartner } from "./context";

// The map, its layers and MapLibre are only needed on this page and only in the
// browser: they load here, behind a placeholder, not with every dashboard page.
const ExploreClient = dynamic(() => import("@/components/explore/explore-client").then((m) => m.ExploreClient), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-3 rounded-xl" />,
});

// "Paper & Ember" on the light basemap: red MODIS and violet VIIRS (warm and cool, as amber
// and cyan in the dark theme, so a theme switch does not swap their meaning), a soft halo in
// each dot's own colour for recent weeks, older weeks fade, a thin paper outline, quiet borders.
const PAPER_MAP = { modis: "#c0261c", viirs: "#5b3e8f", outline: "#fffaf2", regionLine: "#9a8b7b" };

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
            <ExploreScopeProvider value={{ country: partner.country, bounds: partner.bounds, light: PAPER_MAP }}>
              <ExploreClient timeline={timeline} initialWeek={initialWeek} />
            </ExploreScopeProvider>
          </Tooltip.Provider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>
  );
}
