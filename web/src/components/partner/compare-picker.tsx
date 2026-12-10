"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { groupName } from "@/lib/partners/registry";
import { Combobox } from "./combobox";
import { usePartner } from "./context";

const MAX_COMPARE = 4;

/** The regions on the compare page: chips to remove, a searchable menu to add (up to four;
 *  a region already chosen is not offered again). */
export function ComparePicker({ ids }: { ids: string[] }) {
  const { partner, t } = usePartner();
  const router = useRouter();
  const go = (next: string[]) => router.push(`/compare?r=${next.join(",")}`, { scroll: false });
  const label = (id: string) => {
    const g = partner.groups.find((x) => x.id === id);
    return g ? (g.code ? `${g.code} · ${groupName(g)}` : groupName(g)) : id;
  };
  const free = partner.groups.filter((g) => !ids.includes(g.id));
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
      {ids.map((id) => (
        <span key={id} className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-bg-elev py-1.5 pl-3 pr-1.5">
          {label(id)}
          {ids.length > 2 && (
            <button type="button" onClick={() => go(ids.filter((x) => x !== id))} aria-label={`${t.compare.remove} ${label(id)}`} className="grid size-5 place-items-center rounded text-faint hover:bg-panel-hover hover:text-text">
              <X className="size-3.5" />
            </button>
          )}
        </span>
      ))}
      {ids.length < MAX_COMPARE && free.length > 0 && (
        <Combobox
          value={null}
          onChange={(id) => go([...ids, id])}
          options={free.map((g) => ({ value: g.id, label: groupName(g), hint: g.code }))}
          placeholder={
            <span className="inline-flex items-center gap-1.5">
              <Plus className="size-3.5" /> {t.compare.add}
            </span>
          }
          ariaLabel={t.compare.add}
          searchPlaceholder={t.regions.search}
          none={t.regions.none}
          className="w-[200px]"
          buttonClassName="border-dashed"
        />
      )}
    </div>
  );
}
