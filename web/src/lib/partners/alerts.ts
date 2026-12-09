import "server-only";

/**
 * The gateway's partner alert endpoints (/v1/partners/{id}/…), called only from this
 * server with the shared token; the signed-in analyst is sent as "by" with each change.
 * ODLAR_PARTNER_API_URL / ODLAR_PARTNER_TOKEN can point a local dashboard at a local
 * gateway; otherwise ODLAR_API_URL and ODLAR_FRONTEND_TOKEN are used.
 */
const BASE = (process.env.ODLAR_PARTNER_API_URL ?? process.env.ODLAR_API_URL)?.replace(/\/$/, "");
const TOKEN = process.env.ODLAR_PARTNER_TOKEN ?? process.env.ODLAR_FRONTEND_TOKEN;

export const alertsConfigured = Boolean(BASE && TOKEN);

export type Watch = { id: number; region: { slug: string; name: string }; risk_threshold: string | null; detections_min: number | null; created_by: string; created_at: string };
export type Delivery = { channel: "email" | "telegram"; to: string; status: "sent" | "failed" | "not_available" };
export type PartnerAlert = {
  id: number;
  region: { slug: string; name: string };
  kind: "risk" | "detections";
  as_of: string;
  level: string | null;
  probability: number | null;
  evidence: {
    threshold?: string;
    expected7?: number | null;
    normal7?: number | null;
    recent7?: number | null;
    drivers?: { code: string; value?: number; impact?: number; direction?: string }[];
    days?: { date: string; danger: number | null; tmax: number | null; rh: number | null; wind: number | null }[];
    minimum?: number;
    count?: number;
    viirs?: number;
    modis?: number;
    frp_max?: number | null;
    bbox?: [number, number, number, number];
    points?: [number, number, 0 | 1][];
  };
  status: "proposed" | "approved" | "dismissed";
  decided_by: string | null;
  decided_at: string | null;
  note: string | null;
  created_at: string;
  deliveries: Delivery[];
};
export type Recipient = { id: number; name: string; channel: "email" | "telegram"; email: string | null; locale: string; linked: boolean; created_by: string };

export class AlertsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function partnerAlertsApi<T>(partner: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!BASE || !TOKEN) throw new AlertsError(503, "not configured");
  const res = await fetch(`${BASE}/partners/${partner}/${path}`, {
    method: init.method ?? "GET",
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-Partner-Token": TOKEN },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const b = (await res.json()) as { message?: string };
      message = b.message ?? message;
    } catch {}
    throw new AlertsError(res.status, message);
  }
  return res.json() as Promise<T>;
}
