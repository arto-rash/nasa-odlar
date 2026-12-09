import type { Metadata } from "next";
import { AlertsBoard } from "@/components/partner/alerts-board";
import { alertsConfigured, partnerAlertsApi, type PartnerAlert, type Recipient, type Watch } from "@/lib/partners/alerts";
import { getT, partnerOf } from "@/lib/partners/server";

export const metadata: Metadata = { title: "Alertas" };
export const dynamic = "force-dynamic";

/** Internal alerts: proposals to review, the history, watched areas and recipients. */
export default async function PartnerAlerts({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { t } = await getT(p);
  const a = t.alerts;
  let data: { pending: PartnerAlert[]; history: PartnerAlert[]; watches: Watch[]; recipients: Recipient[]; telegram: boolean } | null = null;
  let problem: string | null = alertsConfigured ? null : a.notConfigured;
  if (alertsConfigured) {
    try {
      const [pending, history, watches, recipients] = await Promise.all([
        partnerAlertsApi<{ data: PartnerAlert[] }>(p.id, "alerts?status=proposed"),
        partnerAlertsApi<{ data: PartnerAlert[] }>(p.id, "alerts"),
        partnerAlertsApi<{ data: Watch[] }>(p.id, "watches"),
        partnerAlertsApi<{ data: Recipient[]; telegram: boolean }>(p.id, "recipients"),
      ]);
      data = { pending: pending.data, history: history.data, watches: watches.data, recipients: recipients.data, telegram: recipients.telegram };
    } catch {
      problem = a.failed;
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.nav.alerts}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{a.lead}</p>
      </div>
      {data ? <AlertsBoard {...data} /> : <p className="rounded-xl border border-line bg-panel p-5 text-[14px] text-dim">{problem}</p>}
    </div>
  );
}
