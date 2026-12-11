import "server-only";
import type { RiskLevel } from "@/lib/types";
import { alertsConfigured, partnerAlertsApi } from "./alerts";

/**
 * The partner's own data from the gateway (/v1/partners/{id}/…, shared token): its risk
 * model and its record with reviewed false positives taken out (ml/odlar/partners), and
 * the false-positive reports themselves. odlar.app never reads any of it.
 */

export type ModelValidation = {
  /** number of seasons tested and their span, e.g. 14 and "2012–13 – 2025–26" */
  seasons: number;
  span: string;
  units: number;
  activity: { model: number; average: number; random: number };
  extreme10: { model: number; average: number };
  busy: { model: number; average: number };
  seasons_won: number;
  seasons_total: number;
  no_forecast_activity: number;
  /** the model with no weather forecast (only what is known on the day): the headline */
  no_forecast?: {
    busy: { model: number; average: number; random: number };
    extreme10: { model: number; average: number };
    busy_won: number;
  };
  /** the live model replayed with the forecasts actually issued (Nov–Apr of the listed seasons) */
  issued_forecast?: {
    seasons: string[];
    busy: { model: number; average: number };
    extreme10: { model: number; average: number };
  };
  /** the live model over every season, its forecasts carrying real forecast errors: the headline */
  realistic?: {
    busy: { model: number; average: number; random: number };
    extreme10: { model: number; average: number };
    activity: { model: number; average: number };
    won: number;
  };
};

export type PartnerRiskUnit = {
  slug: string;
  probability: number;
  level: RiskLevel;
  extreme: number;
  extreme_alarm: boolean;
  expected7: number;
  normal7: number;
  busy_line: number;
  recent7: number;
};

export type PartnerRisk = {
  partner: string;
  as_of: string;
  scored_at: string;
  model: { version: string; trained_at: string; trained_through: string; exclusions: number[]; excluded_detections: number; validation: ModelValidation | null };
  extreme_alarm_at: number;
  units: PartnerRiskUnit[];
};

export type AppliedExclusion = {
  id: number;
  label: string;
  lat: number;
  lon: number;
  radius_km: number;
  scope: "all" | "day";
  date: string | null;
  reason: string;
  removed: number;
  removed_by_year: Record<string, number>;
  units: string[];
};

export type ExclusionReason = "industry" | "mine" | "flare" | "volcano" | "burn" | "persistent" | "other";

export type ExclusionReport = {
  id: number;
  lat: number;
  lon: number;
  radius_km: number;
  scope: "all" | "day";
  date: string | null;
  reason: ExclusionReason;
  label: string | null;
  comment: string | null;
  unit: string | null;
  detection: { date?: string; sensor?: "M" | "V"; frp?: number } | null;
  evidence: { detections?: number; months_active?: number; months_in_record?: number; days_last_year?: number; first?: string; last?: string } | null;
  source: "partner" | "odlar";
  status: "pending" | "approved" | "rejected";
  reported_by: string;
  decided_by: string | null;
  decided_at: string | null;
  note: string | null;
  created_at: string;
};

export const modelConfigured = alertsConfigured;

export function partnerRisk(partner: string): Promise<PartnerRisk> {
  return partnerAlertsApi<PartnerRisk>(partner, "model/risk");
}

export async function appliedExclusions(partner: string): Promise<AppliedExclusion[]> {
  return (await partnerAlertsApi<{ exclusions: AppliedExclusion[] }>(partner, "model/exclusions")).exclusions;
}

export function partnerUnitWeekly<T>(partner: string, slug: string): Promise<T[]> {
  return partnerAlertsApi<T[]>(partner, `model/series/${slug}/weekly`);
}

export async function exclusionReports(partner: string): Promise<ExclusionReport[]> {
  return (await partnerAlertsApi<{ data: ExclusionReport[] }>(partner, "exclusions")).data;
}
