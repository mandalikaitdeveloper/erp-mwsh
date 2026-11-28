import { Link } from "@tanstack/react-router";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { cn } from "@/lib/utils";
import type { ItemIssuanceType } from "../issuance.service";

const TAB_CLASS = "inline-flex h-10 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary";

/** The two tabs are routes (user 2026-11-27). The active tab carries `aria-current`. */
// A tab opens with the default list state; an empty `sortBy` value would not parse, so each key is set.
const LIST_SEARCH = { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

export function IssuanceTabs({ type, active }: { type: ItemIssuanceType; active: "period" | "rekap" }) {
  const rekapSearch = { ...latestClosedPeriod(), ...LIST_SEARCH };
  const current = (tab: "period" | "rekap") => (active === tab ? "page" : undefined);
  return (
    <nav aria-label="Tampilan Issuance" className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
      {type === "fg" ? (
        <>
          <Link to="/item/issuance/fg" search={LIST_SEARCH} aria-current={current("period")} className={cn(TAB_CLASS)}>Per Periode</Link>
          <Link to="/item/issuance/fg/rekap" search={rekapSearch} aria-current={current("rekap")} className={cn(TAB_CLASS)}>Rekap Bulanan</Link>
        </>
      ) : (
        <>
          <Link to="/item/issuance/rm" search={LIST_SEARCH} aria-current={current("period")} className={cn(TAB_CLASS)}>Per Periode</Link>
          <Link to="/item/issuance/rm/rekap" search={rekapSearch} aria-current={current("rekap")} className={cn(TAB_CLASS)}>Rekap Bulanan</Link>
        </>
      )}
    </nav>
  );
}
