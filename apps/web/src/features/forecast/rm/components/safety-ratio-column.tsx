import type { ColumnDef } from "@tanstack/react-table";
import { Can } from "@/components/auth/can";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FormulaHint } from "./column-cells";
import { getMutableSafetyAnchor } from "./safety-ratio-state";

type Period = { month: number; year: number };

export function getSafetyRatioColumn({
  periods,
  onEditSafetyRatio,
}: {
  periods: Period[];
  onEditSafetyRatio: (row: ResponseForecastRmDTO) => void;
}): ColumnDef<ResponseForecastRmDTO> {
  return {
    id: "add_ss_ratio",
    meta: { label: "%Safety" },
    header: () => (
      <span className="flex items-center gap-1 text-[9px] uppercase">
        %Safety
        <FormulaHint
          title="% Safety Stock"
          formula="% Safety = (SS Qty ÷ Forecast Bulan 1) × 100"
          description="SS Qty = Z-value × MAE × Faktor Lead Time. Klik nilai untuk tambah rasio manual. Lead time bersumber dari supplier preferred RM ini."
        />
      </span>
    ),
    cell: ({ row }) => {
      const anchor = periods[0];
      const systemRatio =
        row.original.safety_stock_summary?.safety_stock_ratio;
      const manualRatio = row.original.add_ss_ratio;
      const canEdit = anchor
        ? getMutableSafetyAnchor(
            row.original,
            anchor.month,
            anchor.year,
          ) !== null
        : false;
      const display = (
        <span className="text-[10px] font-black tabular-nums">
          {systemRatio == null ? "-" : `${manualRatio.toFixed(1)}%`}
        </span>
      );
      const content =
        systemRatio == null ? (
          display
        ) : (
          <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
              <span className="cursor-help">{display}</span>
            </TooltipTrigger>
            <TooltipContent
              variant="light"
              side="top"
              className="w-56 space-y-1 p-3"
            >
              <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
                Rincian % Safety
              </p>
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">Sistem</span>
                <span className="font-bold tabular-nums text-foreground">
                  {systemRatio.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">Manual</span>
                <span className="font-bold tabular-nums text-warning">
                  {manualRatio >= 0 ? "+" : ""}
                  {manualRatio.toFixed(1)}%
                </span>
              </div>
            </TooltipContent>
          </Tooltip>
        );
      const value = (
        <span className="inline-flex min-w-24 justify-center rounded-md border border-border bg-muted px-2 py-1 text-center text-muted-foreground">
          {content}
        </span>
      );
      if (!canEdit) return value;
      return (
        <Can perm={PERMISSIONS.forecastRm.adjust} fallback={value}>
          <button
            type="button"
            aria-label={`Edit Tambahan Safety ${manualRatio.toFixed(1)}%`}
            onClick={() => onEditSafetyRatio(row.original)}
            className="inline-flex min-w-24 justify-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-center text-warning hover:bg-warning/10"
          >
            {content}
          </button>
        </Can>
      );
    },
  };
}
