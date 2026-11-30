"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { login, type LoginState } from "@/app/partner/[partner]/login/actions";
import { cn } from "@/lib/cn";
import { usePartner } from "./context";
import { LANG_NAME, setLang } from "./nav";

export function LoginForm({ next }: { next: string }) {
  const { partner, lang, t } = usePartner();
  const router = useRouter();
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });
  const field = "mt-1.5 w-full rounded-lg border border-line-strong bg-bg-elev px-3.5 py-2.5 text-[15px] outline-none transition focus:border-ember-400";
  return (
    <form action={action} className="mt-7 space-y-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="partner" value={partner.id} />
      <label className="block text-[13.5px] text-dim">
        {t.login.email}
        <input name="email" type="email" autoComplete="username" required className={field} />
      </label>
      <label className="block text-[13.5px] text-dim">
        {t.login.password}
        <input name="password" type="password" autoComplete="current-password" required className={field} />
      </label>
      {state.error && (
        <p role="alert" className="text-[13.5px] text-risk-extreme">
          {state.error === "limit" ? t.login.limit : state.error === "config" ? t.login.config : t.login.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={cn("w-full rounded-lg bg-ember-500 px-4 py-2.5 text-[15px] font-medium text-white transition hover:bg-ember-400", pending && "opacity-60")}
      >
        {t.login.submit}
      </button>
      {partner.languages.length > 1 && (
        <div className="flex justify-center gap-1 pt-1 text-[12.5px]">
          {partner.languages.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => {
                setLang(l);
                router.refresh();
              }}
              className={cn("rounded-md px-2.5 py-1", l === lang ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
            >
              {LANG_NAME[l] ?? l}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
