import type { ColumnDef } from "@tanstack/react-table";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { formatQty } from "@/features/forecast/components/period-label";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FormulaHint } from "./column-cells";
import { TotalNeedDialog } from "./total-need-dialog";

export function getPlanningColumns({
  periodsLength,
  onWorkOrder,
  onOpenPo,
  canReadPurchasePo = false,
}: {
  periodsLength: number;
  onWorkOrder: (row: ResponseForecastRmDTO) => void;
  onOpenPo?: (row: ResponseForecastRmDTO) => void;
  canReadPurchasePo?: boolean;
}): ColumnDef<ResponseForecastRmDTO>[] {
  return [
    {
      id: "total_need",
      header: () => (
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-[9px] font-black uppercase tracking-wider text-warning">
            Total Need
          </span>
          <span className="text-[8px] font-mono italic text-warning/70">
            (Horizon {periodsLength} Bln)
          </span>
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex flex-col items-center justify-center rounded-xl border border-warning/25 bg-warning/10 px-2 py-1.5 min-w-[90px]">
          <TotalNeedDialog row={row.original} maxHorizon={periodsLength} />
        </div>
      ),
    },
    {
      id: "recommendation",
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Rekomendasi
          <FormulaHint
            title="Rekomendasi"
            formula="Rekomendasi = max(0, Total Need − Available Stock)"
            description="Nilai dihitung backend dari Total Need dan Available Stock untuk horizon efektif RM."
          />
        </span>
      ),
      cell: ({ row }) => {
        const recQty = row.original.recommendation_quantity;
        if (recQty <= 0) {
          return (
            <span className="inline-flex items-center justify-center whitespace-nowrap rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
              ✓ Cukup
            </span>
          );
        }
        return (
          <span className="inline-flex items-center justify-center whitespace-nowrap rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
            Beli {formatQty(recQty)}
          </span>
        );
      },
    },
    {
      id: "workorder",
      header: () => <span className="text-[9px] uppercase">Workorder</span>,
      cell: ({ row }) => {
        const status = row.original.work_order_status;
        const quantity = row.original.work_order_quantity;
        const label =
          status && quantity !== null
            ? `${status}: ${formatQty(quantity)}`
            : "ORDER";
        const ariaLabel =
          status && quantity !== null
            ? `Buka Workorder ${status} ${formatQty(quantity)}`
            : "Buat Workorder";
        return (
          <Can perm={PERMISSIONS.forecastRm.adjust}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={ariaLabel}
              onClick={() => onWorkOrder(row.original)}
              className={cn(
                "h-7 whitespace-nowrap text-[10px] font-black",
                status === "APPROVED"
                  ? "border-success/25 bg-success/10 text-success"
                  : status === "DRAFT"
                    ? "border-warning/25 bg-warning/10 text-warning"
                    : "border-primary/25 text-primary hover:bg-primary/10",
              )}
            >
              {label}
            </Button>
          </Can>
        );
      },
    },
    {
      id: "current_stock",
      header: () => <span className="text-[9px] uppercase">Stok</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          {formatQty(row.original.current_stock)}
        </span>
      ),
    },
    {
      id: "net_stock",
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Net Stock
          <FormulaHint
            title="Net Stock"
            formula="Net Stock = Stok Saat Ini − Effective Safety Stock"
            description="Effective Safety Stock dan Net Stock diterima langsung dari backend sesuai mode Forecast aktif."
          />
        </span>
      ),
      cell: ({ row }) => {
        const physicalStock = row.original.current_stock;
        const netStock = row.original.net_stock;
        return (
          <div className="flex min-w-24 flex-col">
            <span
              className={cn(
                "font-mono text-sm font-bold tabular-nums",
                netStock < 0 ? "text-destructive" : "text-foreground",
              )}
            >
              {formatQty(netStock)}
            </span>
            <span className="border-t border-border/70 pt-0.5 text-[9px] font-semibold uppercase tracking-tight text-muted-foreground">
              Phys:{" "}
              <span className="font-mono text-[10px] normal-case tabular-nums">
                {formatQty(physicalStock)}
              </span>
            </span>
          </div>
        );
      },
    },
    {
      id: "current_stock_open_po",
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Stok + Open PO
          <FormulaHint
            title="Current Stock + Open PO"
            formula="Available Stock = Net Stock + Open PO Quantity"
            description="Available Stock, Net Stock, dan Open PO Quantity diterima langsung dari backend."
          />
        </span>
      ),
      cell: ({ row }) => {
        const quantity = row.original.open_po_quantity;
        const formatted = formatQty(quantity);
        return (
          <div className="flex min-w-24 flex-col">
            <span className="font-mono text-sm font-bold tabular-nums text-info">
              {formatQty(row.original.available_stock)}
            </span>
            <span className="border-t border-border/70 pt-0.5 text-[9px] font-semibold uppercase tracking-tight text-muted-foreground">
              Open PO:{" "}
              {canReadPurchasePo && quantity > 0 && onOpenPo ? (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 font-mono text-[10px] tabular-nums text-info"
                  aria-label={`Lihat rincian Open PO ${row.original.rm_name}`}
                  onClick={() => onOpenPo(row.original)}
                >
                  {formatted}
                </Button>
              ) : (
                <span
                  className="font-mono text-[10px] normal-case tabular-nums"
                  aria-label={`Open PO ${row.original.rm_name}: ${formatted}`}
                >
                  {formatted}
                </span>
              )}
            </span>
          </div>
        );
      },
    },
  ];
}
