import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/partner/login-form";
import { Brand } from "@/components/partner/nav";
import { warmPartner } from "@/lib/partners/data";
import { currentUser, getT, partnerOf } from "@/lib/partners/server";

export const metadata: Metadata = { title: "Login" };

export default async function PartnerLogin({ params, searchParams }: { params: Promise<{ partner: string }>; searchParams: Promise<{ next?: string }> }) {
  const p = await partnerOf(params);
  if (await currentUser(p)) redirect("/");
  // most visits start here: have the dashboard's data ready by the time they sign in
  warmPartner(p);
  const { t } = await getT(p);
  const { next } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8">
          <Brand large />
        </div>
        <h1 className="font-display text-[28px] leading-tight">{t.login.title}</h1>
        <p className="mt-2 text-[14.5px] text-dim">{t.login.lead}</p>
        <LoginForm next={next ?? "/"} />
        <p className="mt-6 text-[13px] text-faint">{t.login.help}</p>
      </div>
    </main>
  );
}
