import Link from "next/link";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/layout/logo";
import { ConafNav } from "@/components/conaf/nav";
import { currentUser, getT } from "@/lib/conaf/server";

export default async function ConafShell({ children }: { children: React.ReactNode }) {
  // the proxy already turns visitors without a session away; this is the second lock
  const user = await currentUser();
  if (!user) redirect("/login");
  const { lang, t } = await getT();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <Wordmark className="h-6" />
            <span className="rounded-full border border-line-strong px-2 py-0.5 text-[12px] font-medium text-dim">CONAF · {t.pilot}</span>
          </Link>
          <ConafNav lang={lang} user={user} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-16 pt-6 sm:px-6">{children}</main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-[1240px] px-4 py-5 text-[12.5px] text-faint sm:px-6">{t.footer}</p>
      </footer>
    </div>
  );
}
