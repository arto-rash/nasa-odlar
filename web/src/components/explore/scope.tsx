"use client";

import { createContext, useContext } from "react";

/**
 * Explore limited to one country, for partner dashboards (conaf.odlar.app):
 * detections, fires and region shapes of that country only, the map opening on
 * it, and the page embedded in the dashboard instead of filling the window.
 * odlar.app's own Explore never sets it, so nothing there changes.
 */
export type ExploreScope = {
  country: string;
  bounds: [[number, number], [number, number]];
};

const ScopeCtx = createContext<ExploreScope | null>(null);

export const ExploreScopeProvider = ScopeCtx.Provider;
export const useExploreScope = () => useContext(ScopeCtx);
