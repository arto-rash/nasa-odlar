import { describe, expect, it } from "vitest";
import { readSession, signSession } from "@/lib/conaf/session";
import { seasonOf, seasonWeek, spearman, SEASON_WEEKS } from "@/lib/conaf/season";
import { ALL_PROVINCES, REGIONS } from "@/lib/conaf/regions";
import { guessColumns, num, parseCsv, parseDate, toFires, utmToLatLon } from "@/lib/conaf/tabular";

describe("CONAF seasons (1 July – 30 June)", () => {
  it("files a week under the season its Monday falls in", () => {
    expect(seasonOf("2026-06-29")).toBe(2025);
    expect(seasonOf("2026-07-06")).toBe(2026);
    expect(seasonOf("2027-01-04")).toBe(2026);
  });
  it("numbers weeks from 1 July and never past the last column", () => {
    expect(seasonWeek("2026-07-06")).toBe(0);
    expect(seasonWeek("2026-07-13")).toBe(1);
    expect(seasonWeek("2027-06-28")).toBeLessThan(SEASON_WEEKS);
  });
});

describe("regions", () => {
  it("covers ODLAR's 56 Chilean provinces once each in 16 regions", () => {
    expect(REGIONS).toHaveLength(16);
    expect(ALL_PROVINCES).toHaveLength(55); // + Easter Island, kept apart
    expect(new Set(ALL_PROVINCES.map((p) => p.slug)).size).toBe(55);
    expect(ALL_PROVINCES.find((p) => p.name === "Biobío")?.slug).toBe("cl-provincia-de-bio-bio");
    expect(ALL_PROVINCES.find((p) => p.name === "Chañaral")?.slug).toBe("cl-provincia-de-chanaral");
  });
});

describe("spearman", () => {
  it("is 1 for the same order and -1 for the reverse", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 400])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    expect(spearman([1, 2], [1, 2])).toBeNull();
  });
});

describe("reading CONAF files", () => {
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
    const m = guessColumns(t.header);
    const [f] = toFires(t, m);
    expect(f.date).toBe("2023-02-03");
    expect(f.ha).toBe(1234.5);
    expect(f.lat).toBeGreaterThan(-37.6);
    expect(f.lat).toBeLessThan(-37.3);
    expect(f.lon).toBeGreaterThan(-73);
    expect(f.lon).toBeLessThan(-72.5);
  });
  it("converts UTM 19S near Valparaíso", () => {
    const [lat, lon] = utmToLatLon(265000, 6340000, 19);
    expect(lat).toBeCloseTo(-33.05, 1);
    expect(lon).toBeCloseTo(-71.5, 1);
  });
});

describe("session cookie", () => {
  it("round-trips and rejects tampering", async () => {
    process.env.CONAF_SESSION_SECRET = "x".repeat(40);
    const token = (await signSession("a@b.cl"))!;
    expect(await readSession(token)).toBe("a@b.cl");
    expect(await readSession(token.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).toBeNull();
    expect(await readSession(undefined)).toBeNull();
  });
});
