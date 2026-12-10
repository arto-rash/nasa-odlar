// A partner dashboard: one organisation, one area, its own subdomain and branding.
// Everything here is plain, JSON-serialisable data, so the same shape can later come
// from the admin dashboard's database instead of code (see registry.ts).

export type Lang = "es" | "en" | "az" | "pt" | "fr";

/** Text in each of the partner's languages; the first language listed is the fallback. */
export type Text = Partial<Record<Lang, string>>;

/** An ODLAR region (district or province) inside a group. */
export type Unit = { slug: string; name: string };

/** What the partner reports by: a region, state or county made of ODLAR units. */
export type Group = {
  id: string; // url-safe, stable
  code?: string; // the partner's own code (e.g. CONAF's roman numerals)
  /** Position of the code when sorting by code, where the code itself does not say (Chile's RM is region XIII). */
  codeSort?: number;
  name: string;
  short?: string;
  units: Unit[];
};

export type Connector = { name: string; body: Text };

export type MethodSection = { title: Text; items: Text[] };

export type PartnerConfig = {
  id: string; // url-safe, also the env key: PARTNER_USERS_<ID>
  subdomain: string; // <subdomain>.odlar.app
  /** Organisation name as it is written in the UI ("CONAF"). */
  org: string;
  /** Full name, for titles ("Corporación Nacional Forestal"). */
  orgFull: string;
  logo: { src: string; width: number; height: number; /** shows on dark and light alike */ bothThemes: boolean };
  languages: Lang[]; // first = default
  country: string; // ODLAR country code
  /** Area of interest, in words ("Chile"). */
  area: Text;
  /** Map view: [[west, south], [east, north]]. */
  bounds: [[number, number], [number, number]];
  /** Fire season start month (1–12): 7 = July–June, the southern-hemisphere convention; 1 = calendar year. */
  seasonStart: number;
  /** Names of the group and unit levels, singular and plural ("región"/"regiones", "provincia"/"provincias"). */
  groupLabel: { one: Text; many: Text };
  unitLabel: { one: Text; many: Text };
  groups: Group[];
  /** What the order of `groups` means, offered as a sort ("De norte a sur"). Omit if the order means nothing. */
  orderLabel?: Text;
  /** Groups highlighted on the overview (the partner's priorities). */
  focus: string[];
  /** Units left out of every group, with the reason shown in the method page. */
  excluded?: { slug: string; name: string; reason: Text }[];
  /** Map shapes under public/partners/<id>/: groups and units are light (~1-2 km, for the
   *  dashboard's small maps); map is the units at ~150 m for the interactive map, swapped in
   *  once loaded; borders are the units' borders at full resolution as static vector tiles
   *  ({path}/{z}/{x}/{y}.pbf, layer "borders"). */
  shapes: { groups: string; units: string; map?: string; borders?: { path: string; maxzoom: number };
    /** towns for the map search: [{ n: name, c: "c"|"t"|"v" (city, town, village), s: unit slug, p: [lon, lat] }] */
    places?: string };
  /** The partner's own published statistics, compared season by season (server-side file). */
  publicStats?: { label: Text; source: Text };
  /** The record checked against the partner's own fire records (Validation page). */
  validation?: import("./validation").Validation;
  /** The partner's own statistics by fire cause (region pages); satellites can't see causes. */
  causes?: import("./causes").CausesData;
  connectors: Connector[];
  method: { lead: Text; sections: MethodSection[] };
};

/** What client components need of a partner (no method text or statistics). */
export type PartnerView = Pick<PartnerConfig, "id" | "org" | "orgFull" | "logo" | "languages" | "bounds" | "seasonStart" | "groups" | "focus" | "shapes" | "country"> & {
  /** whether it has a Validation page (the data itself stays on the server) */
  hasValidation: boolean;
};

export const pick = (t: Text | undefined, lang: Lang, fallback: Lang = "en"): string => t?.[lang] ?? t?.[fallback] ?? Object.values(t ?? {})[0] ?? "";
