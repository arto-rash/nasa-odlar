import type { Metadata } from "next";
import { ExportForm } from "@/components/partner/export-form";
import { Card } from "@/components/partner/ui";
import { dataEnd } from "@/lib/partners/data";
import { groupById, unitBySlug } from "@/lib/partners/registry";
import { getT, partnerOf } from "@/lib/partners/server";

export const metadata: Metadata = { title: "Export" };
export const dynamic = "force-dynamic";

export default async function PartnerDownload({ params, searchParams }: { params: Promise<{ partner: string }>; searchParams: Promise<{ area?: string }> }) {
  const p = await partnerOf(params);
  const { t } = await getT(p);
  const { area } = await searchParams;
  const initial = area && (area === "all" || groupById(p, area) || unitBySlug(p, area)) ? area : (p.focus[0] ?? p.groups[0].id);
  const end = (await dataEnd().catch(() => null)) ?? new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.export.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.export.lead}</p>
      </div>
      <Card>
        <ExportForm initialArea={initial} dataEnd={end} hasStats={Boolean(p.publicStats)} />
      </Card>
    </div>
  );
}
