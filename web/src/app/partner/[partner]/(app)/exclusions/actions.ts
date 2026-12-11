"use server";

import { revalidatePath } from "next/cache";
import { partnerAlertsApi } from "@/lib/partners/alerts";
import type { ExclusionReason } from "@/lib/partners/model";
import { getPartner } from "@/lib/partners/registry";
import { currentUser } from "@/lib/partners/server";

/** Every report and decision carries the analyst signed in on this dashboard, never a value from the form. */
async function analyst(partner: string): Promise<{ id: string; by: string }> {
  const p = getPartner(partner);
  const by = p ? await currentUser(p) : null;
  if (!p || !by) throw new Error("unauthorized");
  return { id: p.id, by };
}

export type ReportInput = {
  lat: number;
  lon: number;
  radius_km: number;
  scope: "all" | "day";
  date: string;
  reason: ExclusionReason;
  comment: string;
  unit: string | null;
  detection: { date: string; sensor: "M" | "V"; frp: number };
};

export type ActionResult = { ok: boolean; error?: string };

const fail = (e: unknown): ActionResult => ({ ok: false, error: e instanceof Error ? e.message : "error" });

export async function reportFalsePositive(partner: string, r: ReportInput): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, "exclusions", {
      method: "POST",
      body: {
        lat: Math.round(r.lat * 1e5) / 1e5,
        lon: Math.round(r.lon * 1e5) / 1e5,
        radius_km: r.radius_km,
        scope: r.scope,
        date: r.scope === "day" ? r.date : null,
        reason: r.reason,
        comment: r.comment.trim() || null,
        unit: r.unit,
        detection: r.detection,
        by: a.by,
      },
    });
    revalidatePath("/exclusions");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function decideExclusion(partner: string, id: number, decision: "approve" | "reject", note: string): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, `exclusions/${id}/${decision}`, { method: "POST", body: { by: a.by, note: note.trim() || null } });
    revalidatePath("/exclusions");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function withdrawExclusion(partner: string, id: number): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, `exclusions/${id}`, { method: "DELETE", body: { by: a.by } });
    revalidatePath("/exclusions");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
