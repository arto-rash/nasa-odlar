import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** Every dropdown of the partner dashboards: the browser's own arrow is hidden (it sits
 *  against the edge with no room) and ours is drawn with its own space on the right. */
export function Select({ className, wrapperClassName, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <span className={cn("relative inline-flex", wrapperClassName)}>
      <select
        {...props}
        className={cn(
          "w-full appearance-none rounded-lg border border-line-strong bg-bg-elev py-1.5 pl-3 pr-9 text-[14px] text-text outline-none transition focus:border-ember-400",
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
    </span>
  );
}
