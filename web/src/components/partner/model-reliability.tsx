"use client";

import { fmt, fmtDate } from "@/lib/partners/i18n";
import type { PartnerRisk } from "@/lib/partners/model";
import { usePartner } from "./context";
import { Card } from "./ui";

const pct = (v: number) => String(Math.round(v * 100));
const times = (a: number, b: number, lang: string) => {
  const x = (Math.round((a / b) * 10) / 10).toFixed(1);
  return lang === "es" ? x.replace(".", ",") : x;
};

/** How the partner's own model scored in the season-by-season test against the average of
 *  past years (odlar.validation.partner_experiments), and what it was trained on. */
export function ModelReliability({ model, excluded }: { model: PartnerRisk; excluded?: number }) {
  const { lang, t } = usePartner();
  const v = model.model.validation;
  if (!v) return null;
  const m = t.model;
  const nf = v.no_forecast;
  const is = v.issued_forecast;
  const rl = v.realistic;
  return (
    <Card className="p-5">
      <h2 className="text-[15px] font-medium">{t.forecast.reliability}</h2>
      {rl ? (
        <ul className="mt-2.5 space-y-2 text-[13.5px] text-dim">
          <li>
            {m.rReal
              .replace("{seasons}", String(v.seasons))
              .replace("{range}", v.span.replace(" – ", lang === "es" ? " a " : " to "))
              .replace("{x}", times(rl.busy.model, rl.busy.average, lang))
              .replace("{model}", pct(rl.busy.model))
              .replace("{avg}", pct(rl.busy.average))
              .replace("{random}", pct(rl.busy.random))}
          </li>
          <li>
            {m.rReal2
              .replace("{x}", times(rl.extreme10.model, rl.extreme10.average, lang))
              .replace("{model}", pct(rl.extreme10.model))
              .replace("{avg}", pct(rl.extreme10.average))
              .replace("{ax}", times(rl.activity.model, rl.activity.average, lang))
              .replace("{amodel}", pct(rl.activity.model))
              .replace("{aavg}", pct(rl.activity.average))
              .replace("{won}", String(rl.won))
              .replace("{total}", String(v.seasons_total))}
          </li>
          {is && (
            <li>
              {m.rIssued
                .replace("{seasons}", is.seasons.join(lang === "es" ? " y " : " and "))
                .replace("{model}", pct(is.busy.model))
                .replace("{avg}", pct(is.busy.average))
                .replace("{xmodel}", pct(is.extreme10.model))
                .replace("{xavg}", pct(is.extreme10.average))}
            </li>
          )}
          {nf && <li>{m.rNoFc.replace("{model}", pct(nf.busy.model)).replace("{avg}", pct(nf.busy.average))}</li>}
        </ul>
      ) : nf ? (
        <ul className="mt-2.5 space-y-2 text-[13.5px] text-dim">
          <li>
            {m.rBusy
              .replace("{seasons}", String(v.seasons))
              .replace("{range}", v.span.replace(" – ", lang === "es" ? " a " : " to "))
              .replace("{model}", pct(nf.busy.model))
              .replace("{avg}", pct(nf.busy.average))
              .replace("{random}", pct(nf.busy.random))
              .replace("{won}", String(nf.busy_won))
              .replace("{total}", String(v.seasons_total))}
          </li>
          <li>{m.rWorst.replace("{model}", pct(nf.extreme10.model)).replace("{avg}", pct(nf.extreme10.average))}</li>
          {is && (
            <li>
              {m.rIssued
                .replace("{seasons}", is.seasons.join(lang === "es" ? " y " : " and "))
                .replace("{model}", pct(is.busy.model))
                .replace("{avg}", pct(is.busy.average))
                .replace("{xmodel}", pct(is.extreme10.model))
                .replace("{xavg}", pct(is.extreme10.average))}
            </li>
          )}
        </ul>
      ) : (
      <ul className="mt-2.5 space-y-2 text-[13.5px] text-dim">
        <li>
          {m.rActivity
            .replace("{seasons}", String(v.seasons))
            .replace("{range}", v.span.replace(" – ", lang === "es" ? " a " : " to "))
            .replace("{model}", pct(v.activity.model))
            .replace("{avg}", pct(v.activity.average))
            .replace("{random}", pct(v.activity.random))}
        </li>
        <li>{m.rExtreme.replace("{model}", pct(v.extreme10.model)).replace("{avg}", pct(v.extreme10.average))}</li>
        <li>
          {m.rSeasons
            .replace("{won}", String(v.seasons_won))
            .replace("{total}", String(v.seasons_total))
            .replace("{nofc}", pct(v.no_forecast_activity))}
        </li>
      </ul>
      )}
      <p className="mt-3 text-[12.5px] text-faint">
        {m.trained
          .replace("{version}", model.model.version)
          .replace("{date}", fmtDate(model.model.trained_through, lang))
          .replace("{n}", fmt(excluded ?? model.model.excluded_detections ?? 0, lang))}{" "}
        {t.forecast.use}
      </p>
    </Card>
  );
}
