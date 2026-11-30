import type { Metadata } from "next";
import { ExportForm } from "@/components/conaf/export-form";
import { Card } from "@/components/conaf/ui";
import { dataEnd } from "@/lib/conaf/data";
import { provinceBySlug, regionById } from "@/lib/conaf/regions";
import { getT } from "@/lib/conaf/server";

export const metadata: Metadata = { title: "Exportar" };
export const dynamic = "force-dynamic";

export default async function ConafExport({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  const { lang, t } = await getT();
  const { area } = await searchParams;
  const initial = area && (area === "chile" || regionById(area) || provinceBySlug(area)) ? area : "biobio";
  const end = (await dataEnd().catch(() => null)) ?? new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.export.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{t.export.lead}</p>
      </div>
      <Card>
        <ExportForm lang={lang} initialArea={initial} dataEnd={end} />
      </Card>
    </div>
  );
}
