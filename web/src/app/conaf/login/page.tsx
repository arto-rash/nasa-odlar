import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/layout/logo";
import { LoginForm } from "@/components/conaf/login-form";
import { currentUser, getT } from "@/lib/conaf/server";

export const metadata: Metadata = { title: "Acceso" };

export default async function ConafLogin({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentUser()) redirect("/");
  const { lang, t } = await getT();
  const { next } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex items-center gap-3">
          <Wordmark className="h-7" />
          <span className="rounded-full border border-line-strong px-2 py-0.5 text-[12px] font-medium text-dim">CONAF · {t.pilot}</span>
        </div>
        <h1 className="font-display text-[28px] leading-tight">{t.login.title}</h1>
        <p className="mt-2 text-[14.5px] text-dim">{t.login.lead}</p>
        <LoginForm lang={lang} next={next ?? "/"} />
        <p className="mt-6 text-[13px] text-faint">{t.login.help}</p>
      </div>
    </main>
  );
}
