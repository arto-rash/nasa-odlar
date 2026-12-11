import { ExclusionsBoard } from "@/components/partner/exclusions-board";
import { appliedExclusions, exclusionReports, modelConfigured, type AppliedExclusion, type ExclusionReport } from "@/lib/partners/model";
import { currentUser, getT, navMetadata, partnerOf } from "@/lib/partners/server";

export const generateMetadata = navMetadata("exclusions");
export const dynamic = "force-dynamic";

/** False-positive reports: from the map or proposed by ODLAR, confirmed by a second person. */
export default async function PartnerExclusions({ params }: { params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  const { t } = await getT(p);
  const x = t.exclusions;
  const me = (await currentUser(p)) ?? "";
  let data: { reports: ExclusionReport[]; applied: AppliedExclusion[] } | null = null;
  let problem: string | null = modelConfigured ? null : x.notConfigured;
  if (modelConfigured) {
    try {
      const [reports, applied] = await Promise.all([exclusionReports(p.id), appliedExclusions(p.id).catch(() => [])]);
      data = { reports, applied };
    } catch {
      problem = x.failed;
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.nav.exclusions}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{x.lead}</p>
      </div>
      {data ? <ExclusionsBoard {...data} me={me} /> : <p className="rounded-xl border border-line bg-panel p-5 text-[14px] text-dim">{problem}</p>}
    </div>
  );
}
