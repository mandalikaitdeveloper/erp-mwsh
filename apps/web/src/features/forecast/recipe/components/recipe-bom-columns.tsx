import type { ColumnDef } from "@tanstack/react-table";
import type { QueryFGRecipeBOMDTO, ResponseFGRecipeBOMDTO, ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { History, ShieldCheck, TrendingUp } from "lucide-react";
import { BomAmount } from "./bom-amount";
import { bomSafetySourceLabel } from "../bom-safety-text";

export function bomPeriods(period: QueryFGRecipeBOMDTO, history = false): { month: number; year: number }[] {
  const anchor = period.start_year * 12 + period.start_month - 1;
  return Array.from({ length: history ? 4 : period.horizon }, (_, index) => {
    const absolute = anchor + (history ? index - 4 : index);
    return { month: absolute % 12 + 1, year: Math.floor(absolute / 12) };
  });
}

export function BomPeriodValues({ entries, periods, history = false, needsBuy = false, missingLabel }: {
  entries?: ResponseFGRecipeBOMDTO["forecast"];
  periods: { month: number; year: number }[];
  history?: boolean;
  needsBuy?: boolean;
  missingLabel?: string;
}) {
  return <div className="flex items-start justify-center gap-2">
    {periods.map(({ month, year }) => <div key={`${year}-${month}`} className="flex min-w-12 flex-col items-center gap-1">
      <span className="text-[9px] font-bold tabular-nums text-muted-foreground">{month}/{String(year).slice(-2)}</span>
      <span className={`rounded-md border px-2 py-1 text-xs font-bold tabular-nums ${history ? "border-border bg-card text-muted-foreground" : needsBuy ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success"}`}><BomAmount amount={entries?.find(entry => entry.month === month && entry.year === year)?.amount} missingLabel={missingLabel} /></span>
    </div>)}
  </div>;
}

export function recipeBomColumns(period: QueryFGRecipeBOMDTO): ColumnDef<ResponseFGRecipeDTO>[] {
  return [
    ...[true, false].map(history => ({
      id: history ? "bom-sales" : "bom-forecast",
      meta: { label: history ? "Sales" : "Forecast" },
      header: () => {
        const Icon = history ? History : TrendingUp;
        return <div className="flex flex-col items-center gap-1"><span className={`flex items-center gap-1 text-[10px] font-black uppercase ${history ? "text-muted-foreground" : "text-success"}`}><Icon className="size-3" aria-hidden />{history ? "Sales" : "Forecast"}</span><span className="text-[9px] text-muted-foreground">{history ? "4 bulan terakhir" : `${period.horizon} bulan ke depan`}</span></div>;
      },
      enableSorting: false,
      cell: ({ row }) => {
        const calculation = row.original.calculation;
        const missingLabel = !calculation ? "Perhitungan belum tersedia" : !calculation.eligible ? "FG tidak memenuhi syarat" : history ? "Belum ada pengeluaran" : "Belum ada Forecast";
        return <BomPeriodValues periods={bomPeriods(period, history)} history={history} entries={history ? calculation?.history : calculation?.forecast} missingLabel={missingLabel} />;
      },
    } satisfies ColumnDef<ResponseFGRecipeDTO>)),
    // One Safety Stock: Safety Stock Toko and Gudang are inside Forecast M1, not a separate BOM line.
    ...([
      ["safety_stock", "Safety Stock"],
    ] as const).map(([field, label]) => ({
      id: `bom-${field.replaceAll("_", "-")}`, enableSorting: false,
      meta: { label: label },
      header: () => <span className="flex items-center justify-center gap-1 text-[10px] font-black uppercase text-info"><ShieldCheck className="size-3" aria-hidden />{label}</span>,
      cell: ({ row }) => {
        const calculation = row.original.calculation;
        // The server names the source it used; the caption states the formula without a hover.
        const source = calculation?.eligible ? calculation.safety_source : undefined;
        return <div className="flex flex-col items-center gap-1 text-center">
          <span className="inline-flex rounded-md border border-info/25 bg-info/10 px-3 py-1 text-xs font-bold tabular-nums text-info"><BomAmount amount={calculation?.[field]} missingLabel={!calculation ? "Perhitungan belum tersedia" : !calculation.eligible ? "FG tidak memenuhi syarat" : "Belum ada Safety Stock"} /></span>
          {source && <span className="whitespace-nowrap text-[9px] leading-3 text-muted-foreground">{bomSafetySourceLabel(source, calculation?.safety_window_months)}</span>}
        </div>;
      },
    } satisfies ColumnDef<ResponseFGRecipeDTO>)),
  ];
}
