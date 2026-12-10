import { redirect } from "next/navigation";
import { PartnerSidebar } from "@/components/partner/nav";
import { dataEnd, warmPartner } from "@/lib/partners/data";
import { fmtDate } from "@/lib/partners/i18n";
import { currentUser, getT, partnerOf } from "@/lib/partners/server";

export default async function PartnerShell({ children, params }: { children: React.ReactNode; params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  // the proxy already turns visitors without a session away; this is the second lock
  const user = await currentUser(p);
  if (!user) redirect("/login");
  warmPartner(p);
  const { lang, t } = await getT(p);
  const end = await dataEnd().catch(() => null);
  return (
    <div className="min-h-dvh">
      <PartnerSidebar user={user} dataEnd={end} />
      <div className="flex min-h-dvh flex-col lg:pl-[264px]">
        {/* on every page: what this is, and how fresh the data are */}
        <p className="h-7 truncate border-b border-line bg-panel px-4 text-center text-[12px] leading-[27px] text-faint sm:px-8">
          {t.demo}
          {end && (
            <>
              {" · "}
              {t.overview.dataThrough} <span className="text-dim">{fmtDate(end, lang)}</span>
            </>
          )}
        </p>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-16 pt-6 sm:px-8 lg:pt-8">{children}</main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-[1320px] px-4 py-5 text-[12.5px] text-faint sm:px-8">{t.footer}</p>
        </footer>
      </div>
    </div>
  );
}
