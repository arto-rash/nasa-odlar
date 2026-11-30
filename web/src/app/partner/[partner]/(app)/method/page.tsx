import type { Metadata } from "next";
import { Card } from "@/components/partner/ui";
import { getT, partnerOf } from "@/lib/partners/server";
import { pick } from "@/lib/partners/types";

export const metadata: Metadata = { title: "Method" };

export default async function PartnerMethod({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { lang, t } = await getT(p);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.method.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{pick(p.method.lead, lang)}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {p.method.sections.map((s, k) => (
          <Card key={k} title={pick(s.title, lang)}>
            <ul className="space-y-2.5 text-[14px] leading-relaxed text-dim">
              {s.items.map((it, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-2 size-1.5 shrink-0 rounded-sm bg-ember-400" />
                  <span>{pick(it, lang)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
