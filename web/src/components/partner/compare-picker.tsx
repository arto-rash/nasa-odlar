"use client";

import { useRouter } from "next/navigation";
import { groupName } from "@/lib/partners/registry";
import { usePartner } from "./context";
import { Select } from "./select";

/** Two menus choosing which groups the compare page puts side by side. */
export function ComparePicker({ a, b }: { a: string; b: string }) {
  const { partner } = usePartner();
  const router = useRouter();
  const go = (na: string, nb: string) => router.push(`/compare?a=${na}&b=${nb}`);
  const options = partner.groups.map((g) => (
    <option key={g.id} value={g.id}>
      {g.code ? `${g.code} · ` : ""}
      {groupName(g)}
    </option>
  ));
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
      <Select value={a} onChange={(e) => go(e.target.value, b)} wrapperClassName="min-w-[200px]" aria-label="A">
        {options}
      </Select>
      <span className="text-faint">vs</span>
      <Select value={b} onChange={(e) => go(a, e.target.value)} wrapperClassName="min-w-[200px]" aria-label="B">
        {options}
      </Select>
    </div>
  );
}
