"use server";

import { revalidatePath } from "next/cache";
import { partnerAlertsApi, type Recipient } from "@/lib/partners/alerts";
import { getPartner } from "@/lib/partners/registry";
import { currentUser } from "@/lib/partners/server";

/** Every change carries the analyst signed in on this dashboard, never a value from the form. */
async function analyst(partner: string): Promise<{ id: string; by: string }> {
  const p = getPartner(partner);
  const by = p ? await currentUser(p) : null;
  if (!p || !by) throw new Error("unauthorized");
  return { id: p.id, by };
}

export type ActionResult = { ok: boolean; error?: string; telegramLink?: string | null };

const fail = (e: unknown): ActionResult => ({ ok: false, error: e instanceof Error ? e.message : "error" });

export async function decide(partner: string, id: number, decision: "approve" | "dismiss", note: string): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, `alerts/${id}/${decision}`, { method: "POST", body: { by: a.by, note: note.trim() || null } });
    revalidatePath("/alerts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addWatch(partner: string, region: string, risk: string, detections: string): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    const n = Number.parseInt(detections, 10);
    await partnerAlertsApi(a.id, "watches", {
      method: "POST",
      body: { region, risk_threshold: risk || null, detections_min: Number.isFinite(n) && n > 0 ? n : null, by: a.by },
    });
    revalidatePath("/alerts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function removeWatch(partner: string, id: number): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, `watches/${id}`, { method: "DELETE" });
    revalidatePath("/alerts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addRecipient(partner: string, name: string, channel: "email" | "telegram", email: string, locale: string): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    const r = await partnerAlertsApi<{ data: Recipient; telegram_link: string | null }>(a.id, "recipients", {
      method: "POST",
      body: { name: name.trim(), channel, email: channel === "email" ? email.trim() : null, locale, by: a.by },
    });
    revalidatePath("/alerts");
    return { ok: true, telegramLink: r.telegram_link };
  } catch (e) {
    return fail(e);
  }
}

export async function removeRecipient(partner: string, id: number): Promise<ActionResult> {
  try {
    const a = await analyst(partner);
    await partnerAlertsApi(a.id, `recipients/${id}`, { method: "DELETE" });
    revalidatePath("/alerts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function checkNow(partner: string): Promise<ActionResult & { proposed?: number }> {
  try {
    const a = await analyst(partner);
    const r = await partnerAlertsApi<{ proposed: number }>(a.id, "alerts/evaluate", { method: "POST" });
    revalidatePath("/alerts");
    return { ok: true, proposed: r.proposed };
  } catch (e) {
    return fail(e);
  }
}
