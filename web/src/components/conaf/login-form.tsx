"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { login, type LoginState } from "@/app/conaf/login/actions";
import { cn } from "@/lib/cn";
import { DICT, type Lang } from "@/lib/conaf/i18n";
import { setLang } from "./nav";

const LIMIT = { es: "Demasiados intentos. Espere unos minutos.", en: "Too many attempts. Wait a few minutes." };
const CONFIG = { es: "El acceso no está configurado en este servidor.", en: "Access is not configured on this server." };

export function LoginForm({ lang, next }: { lang: Lang; next: string }) {
  const t = DICT[lang];
  const router = useRouter();
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });
  const field = "mt-1.5 w-full rounded-xl border border-line-strong bg-bg-elev px-3.5 py-2.5 text-[15px] outline-none transition focus:border-ember-400";
  return (
    <form action={action} className="mt-7 space-y-4">
      <input type="hidden" name="next" value={next} />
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
          {state.error === "limit" ? LIMIT[lang] : state.error === "config" ? CONFIG[lang] : t.login.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={cn("w-full rounded-xl bg-ember-500 px-4 py-2.5 text-[15px] font-medium text-white transition hover:bg-ember-400", pending && "opacity-60")}
      >
        {t.login.submit}
      </button>
      <div className="flex justify-center gap-1 pt-1 text-[12.5px]">
        {(["es", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              setLang(l);
              router.refresh();
            }}
            className={cn("rounded-full px-2.5 py-1", l === lang ? "bg-panel-hover text-text" : "text-faint hover:text-text")}
          >
            {l === "es" ? "Español" : "English"}
          </button>
        ))}
      </div>
    </form>
  );
}
