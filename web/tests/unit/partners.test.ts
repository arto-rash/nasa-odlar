import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scaleStops } from "@/components/map/layers";
import { regionsViewQuery } from "@/lib/map-data";
import { dictFor } from "@/lib/partners/i18n";
import { allUnits, listPartners, partnerForHost } from "@/lib/partners/registry";
import { monthStarts, seasonLabel, seasonOf, seasonWeek, spearman, SEASON_WEEKS } from "@/lib/partners/season";
import { readSession, signSession } from "@/lib/partners/session";
import { guessColumns, num, parseCsv, parseDate, toFires, utmToLatLon, utmZones } from "@/lib/partners/tabular";

const CHILE: [[number, number], [number, number]] = [[-76.2, -56.2], [-66.2, -17.4]];

describe("partner hosts", () => {
  it("serves partners only on their own subdomains, never odlar.app itself", () => {
    expect(partnerForHost("conaf.odlar.app")?.id).toBe("conaf");
    expect(partnerForHost("conaf.localhost:3000")?.id).toBe("conaf");
    expect(partnerForHost("odlar.app")).toBeUndefined();
    expect(partnerForHost("www.odlar.app")).toBeUndefined();
    expect(partnerForHost("localhost:3000")).toBeUndefined();
    expect(partnerForHost("conaf.example.com")).toBeUndefined();
    expect(partnerForHost("nobody.odlar.app")).toBeUndefined();
  });
});

describe("odlar.app's Explore is unchanged without a partner scope", () => {
  it("asks for region shapes exactly as before", () => {
    expect(regionsViewQuery(6, "40,35,50,45").queryKey).toEqual(["regions-view", 6, "40,35,50,45"]);
    expect(regionsViewQuery(6, "40,35,50,45", "cl").queryKey).toEqual(["regions-view", 6, "40,35,50,45", "cl"]);
  });
});

describe("map layers", () => {
  it("scales a zoom interpolation inside its stops (zoom must stay top-level)", () => {
    const r = scaleStops(["interpolate", ["linear"], ["zoom"], 5, 2, 10, ["get", "x"]], 1.5);
    expect(r).toEqual(["interpolate", ["linear"], ["zoom"], 5, ["*", 1.5, 2], 10, ["*", 1.5, ["get", "x"]]]);
  });
});

describe("partner configs", () => {
  for (const p of listPartners()) {
    it(`${p.id}: groups, focus and map shapes agree`, () => {
      const units = allUnits(p);
      expect(new Set(units.map((u) => u.slug)).size).toBe(units.length);
      expect(new Set(p.groups.map((g) => g.id)).size).toBe(p.groups.length);
      for (const f of p.focus) expect(p.groups.some((g) => g.id === f)).toBe(true);
      expect(p.languages.length).toBeGreaterThan(0);
      expect(p.seasonStart).toBeGreaterThanOrEqual(1);
      expect(p.seasonStart).toBeLessThanOrEqual(12);
      const shapes = JSON.parse(readFileSync(join(__dirname, "../../public", p.shapes.units), "utf8")) as GeoJSON.FeatureCollection;
      const inShapes = new Map(shapes.features.map((f) => [String(f.properties?.id), String(f.properties?.group)]));
      for (const u of units) expect(inShapes.get(u.slug)).toBe(u.group);
      const groups = JSON.parse(readFileSync(join(__dirname, "../../public", p.shapes.groups), "utf8")) as GeoJSON.FeatureCollection;
      expect(new Set(groups.features.map((f) => f.properties?.id))).toEqual(new Set(p.groups.map((g) => g.id)));
    });
  }
  it("CONAF covers Chile's 55 mainland provinces in 16 regions", () => {
    const conaf = listPartners().find((p) => p.id === "conaf")!;
    expect(conaf.groups).toHaveLength(16);
    expect(allUnits(conaf)).toHaveLength(55);
    expect(allUnits(conaf).find((u) => u.name === "Chañaral")?.slug).toBe("cl-provincia-de-chanaral");
  });
});

describe("seasons", () => {
  it("July–June: a week belongs to the season its Monday falls in", () => {
    expect(seasonOf("2026-06-29", 7)).toBe(2025);
    expect(seasonOf("2026-07-06", 7)).toBe(2026);
    expect(seasonOf("2027-01-04", 7)).toBe(2026);
    expect(seasonWeek("2026-07-06", 7)).toBe(0);
    expect(seasonWeek("2027-06-28", 7)).toBeLessThan(SEASON_WEEKS);
    expect(seasonLabel(2026, 7)).toBe("2026-2027");
  });
  it("calendar years work the same way", () => {
    expect(seasonOf("2026-01-05", 1)).toBe(2026);
    expect(seasonOf("2025-12-29", 1)).toBe(2025);
    expect(seasonLabel(2026, 1)).toBe("2026");
  });
  it("labels months in season order", () => {
    expect(monthStarts(7).map((m) => m.month)).toEqual([6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5]);
    expect(monthStarts(7)[6].week).toBe(26); // January
    expect(monthStarts(1)[0]).toEqual({ week: 0, month: 0 });
  });
});

describe("text", () => {
  it("fills the partner's words in", () => {
    const conaf = listPartners().find((p) => p.id === "conaf")!;
    const es = dictFor("es", conaf);
    expect(es.login.title).toBe("Acceso CONAF");
    expect(es.overview.focus).toBe("Regiones prioritarias");
    expect(es.region.calendarLead).toContain("julio a junio");
    expect(dictFor("en", conaf).export.all).toBe("All of Chile");
  });
});

describe("spearman", () => {
  it("is 1 for the same order and -1 for the reverse", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 400])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    expect(spearman([1, 2], [1, 2])).toBeNull();
  });
});

describe("reading partners' files", () => {
  it("reads Chilean numbers and dates", () => {
    expect(num("1.234,5")).toBe(1234.5);
    expect(num("12,75")).toBe(12.75);
    expect(num("1234.5")).toBe(1234.5);
    expect(parseDate("03-02-2023")).toBe("2023-02-03");
    expect(parseDate("2023-02-03 14:10")).toBe("2023-02-03");
    expect(parseDate("44960")).toBe("2023-02-03"); // Excel serial day
  });
  it("turns a semicolon CSV with UTM coordinates into fires", () => {
    const t = parseCsv("Nombre;Fecha inicio;UTM Este;UTM Norte;Huso;Superficie total (ha)\nSanta Ana;03-02-2023;690000;5850000;18;1.234,5\n");
    const [f] = toFires(t, guessColumns(t.header), 19, CHILE);
    expect(f.date).toBe("2023-02-03");
    expect(f.ha).toBe(1234.5);
    expect(f.lat).toBeGreaterThan(-37.6);
    expect(f.lat).toBeLessThan(-37.3);
    expect(f.lon).toBeGreaterThan(-73);
    expect(f.lon).toBeLessThan(-72.5);
  });
  it("converts UTM 19S near Valparaíso and lists the zones of an area", () => {
    const [lat, lon] = utmToLatLon(265000, 6340000, 19);
    expect(lat).toBeCloseTo(-33.05, 1);
    expect(lon).toBeCloseTo(-71.5, 1);
    expect(utmZones(CHILE)).toEqual([18, 19]);
  });
});

describe("session cookie", () => {
  it("round-trips, rejects tampering, and never opens another partner's dashboard", async () => {
    process.env.PARTNER_SESSION_SECRET = "x".repeat(40);
    const token = (await signSession("conaf", "a@b.cl"))!;
    expect(await readSession("conaf", token)).toBe("a@b.cl");
    expect(await readSession("other", token)).toBeNull();
    // a changed payload (another email, same signature) must fail; the signature's last
    // base64 character only carries padding bits, so tampering there proves nothing
    const [, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ p: "conaf", e: "x@b.cl", x: Date.now() + 3600_000 })).toString("base64url");
    expect(await readSession("conaf", `${forged}.${sig}`)).toBeNull();
    const flipped = sig.slice(0, 5) + (sig[5] === "A" ? "B" : "A") + sig.slice(6);
    expect(await readSession("conaf", `${token.split(".")[0]}.${flipped}`)).toBeNull();
    expect(await readSession("conaf", undefined)).toBeNull();
  });
});
