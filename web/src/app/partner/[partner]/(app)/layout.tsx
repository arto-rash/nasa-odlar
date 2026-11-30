import { redirect } from "next/navigation";
import { PartnerSidebar } from "@/components/partner/nav";
import { dataEnd, warmPartner } from "@/lib/partners/data";
import { currentUser, getT, partnerOf } from "@/lib/partners/server";

export default async function PartnerShell({ children, params }: { children: React.ReactNode; params: Promise<{ partner: string }> }) {
  const p = await partnerOf(params);
  // the proxy already turns visitors without a session away; this is the second lock
  const user = await currentUser(p);
  if (!user) redirect("/login");
  warmPartner(p);
  const { t } = await getT(p);
  const end = await dataEnd().catch(() => null);
  return (
    <div className="min-h-dvh">
      <PartnerSidebar user={user} dataEnd={end} />
      <div className="flex min-h-dvh flex-col lg:pl-[264px]">
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-16 pt-6 sm:px-8 lg:pt-8">{children}</main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-[1320px] px-4 py-5 text-[12.5px] text-faint sm:px-8">{t.footer}</p>
        </footer>
      </div>
    </div>
  );
}
