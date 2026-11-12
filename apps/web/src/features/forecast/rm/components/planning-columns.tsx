import type { ColumnDef } from "@tanstack/react-table";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import { cn, formatQuantity } from "@/lib/utils";
import { RM_ANCHOR_ROLE_LABELS, anchorFgStockUnit } from "../anchor-role.labels";
import { pairedFgStockBreakdown, stockLineLabel } from "../paired-fg-stock.labels";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FormulaHint } from "./column-cells";
import { TotalNeedDialog } from "./total-need-dialog";
import type { OpenPoPeriod } from "./open-po-columns";

export function getPlanningColumns({
  planningMode = false,
  periodsLength,
  onWorkOrder,
  openPoPeriods = [],
  onOpenPoCell,
  readOnly = false,
  group,
}: {
  readOnly?: boolean;
  planningMode?: boolean;
  periodsLength: number;
  onWorkOrder: (row: ResponseForecastRmDTO) => void;
  openPoPeriods?: OpenPoPeriod[];
  onOpenPoCell?: (row: ResponseForecastRmDTO, period: OpenPoPeriod) => void;
  group?: string;
}): ColumnDef<ResponseForecastRmDTO>[] {
  return [
    ...(planningMode ? ([
      { id: "supplier_group", header: "Grup Supplier", cell: ({ row }) => <div className="text-xs">{row.original.planning ? <>{row.original.planning.group ?? "Belum terklasifikasi"}{!row.original.planning.supplier_priority_valid && <p className="text-destructive">Supplier prioritas tidak valid</p>}</> : "Planning tidak tersedia"}</div> },
      { id: "source", header: "Sumber", cell: ({ row }) => <span className="text-xs">{row.original.planning?.source === "FG_BOM" ? "FG → BOM" : row.original.planning?.source === "RM_ENGINE" ? "Engine RM" : "Planning tidak tersedia"}</span> },
      ...(group === "TESTER" ? ([
        {
          id: "anchor_group",
          header: "Grup",
          cell: ({ row }) => <span className="text-xs">{row.original.planning?.anchor?.group_name ?? "—"}</span>,
        },
        {
          id: "anchor_role",
          header: "Peran",
          cell: ({ row }) => {
            const anchor = row.original.planning?.anchor;
            if (!anchor) return <span className="text-xs">—</span>;
            return (
              <div className="flex flex-col gap-1">
                <span className="text-xs">{RM_ANCHOR_ROLE_LABELS[anchor.role]}</span>
                {anchor.role === "ANCHOR" && anchor.anchor_overridden && (
                  <Badge variant="outline" className="border-warning/40 bg-warning/10 text-[9px] text-warning">
                    Anchor di-override
                  </Badge>
                )}
              </div>
            );
          },
        },
        {
          id: "anchor_sheets",
          header: "Lembar",
          cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.planning?.anchor ? formatQuantity(row.original.planning.anchor.sheets) : "—"}</span>,
        },
        {
          id: "anchor_packs",
          header: "Pack",
          cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.planning?.anchor ? formatQuantity(row.original.planning.anchor.packs) : "—"}</span>,
        },
        {
          id: "anchor_paired_fg_stock",
          header: "Stok FG pasangan",
          cell: ({ row }) => {
            const anchor = row.original.planning?.anchor;
            if (anchor?.paired_fg_stock == null) return <span className="font-mono text-sm tabular-nums">—</span>;
            return <span className="font-mono text-sm tabular-nums">{formatQuantity(anchor.paired_fg_stock)} <span className="text-[9px] text-muted-foreground">{anchorFgStockUnit(anchor.role, "lembar")}</span></span>;
          },
        },
        {
          id: "anchor_coverage_months",
          header: "Coverage (bln)",
          cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.planning?.anchor?.coverage_months != null ? `${formatQuantity(row.original.planning.anchor.coverage_months)} bln` : "—"}</span>,
        },
      ] satisfies ColumnDef<ResponseForecastRmDTO>[]) : []),
    ] satisfies ColumnDef<ResponseForecastRmDTO>[]) : []),
    {
      id: "total_need",
      meta: { label: "Total Need" },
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
        <div className="flex flex-col items-center justify-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1.5 min-w-[90px]">
          {planningMode ? <><span className="font-mono text-sm font-bold">{row.original.planning ? formatQty(row.original.planning.total_need) : "Tidak tersedia"}</span>{row.original.planning && <span className="text-[9px]">{row.original.planning.effective_horizon} Bln</span>}</> : readOnly ? <span className="font-mono text-sm font-bold">{formatQty(row.original.total_need)}</span> : <TotalNeedDialog row={row.original} maxHorizon={periodsLength} />}
        </div>
      ),
    },
    ...(planningMode ? ([{ id: "total_need_two_months", header: "Benchmark 2 Bulan", cell: ({ row }) => <span className="font-mono text-sm">{row.original.planning ? formatQty(row.original.planning.total_need_two_months) : "Tidak tersedia"}</span> }] satisfies ColumnDef<ResponseForecastRmDTO>[]) : []),
    {
      id: "recommendation",
      meta: { label: "Rekomendasi" },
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
        if (planningMode && !row.original.planning) return <span>Tidak tersedia</span>;
        const recQty = planningMode && row.original.planning ? row.original.planning.recommendation_quantity : row.original.recommendation_quantity;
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
      meta: { label: "Workorder" },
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
        if (readOnly) return <span className="text-xs">{status && quantity !== null ? label : "Belum ada"}</span>;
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
      meta: { label: "Stok" },
      header: () => <span className="text-[9px] uppercase">Stok</span>,
      cell: ({ row }) => {
        // paired-fg-stock ui.md items 2 and 7: the sub-text shows in Planning only, not in Master RM.
        const breakdown = planningMode ? pairedFgStockBreakdown(row.original, formatQty) : null;
        return (
          <div className="flex flex-col">
            <span className="font-mono text-sm tabular-nums">
              {formatQty(row.original.current_stock)}
            </span>
            {breakdown && <span className="font-mono text-[9px] tabular-nums text-muted-foreground">{breakdown}</span>}
          </div>
        );
      },
    },
    {
      id: "net_stock",
      meta: { label: "Net Stock" },
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Net Stock
          <FormulaHint
            title="Net Stock"
            formula="Net Stock = Stok Saat Ini − Safety Stock"
            description="Safety Stock dan Net Stock diterima langsung dari backend sesuai mode Forecast aktif."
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
              {stockLineLabel(row.original)}:{" "}
              <span className="font-mono text-[10px] normal-case tabular-nums">
                {formatQty(physicalStock)}
              </span>
            </span>
          </div>
        );
      },
    },
    {
      id: "in_qc",
      meta: { label: "Di QC" },
      header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
          Di QC
          <FormulaHint
            title="Di QC"
            formula="Di QC = HOLD + GOOD di gudang QC (bulan ini)"
            description="Sudah diterima tetapi belum diserahkan dari QC; REJECT tidak dihitung. Mengurangi rekomendasi, bukan Stok fisik."
          />
        </span>
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-foreground">
          {formatQty(row.original.in_qc_quantity ?? 0)}
        </span>
      ),
    },
    {
      id: "current_stock_open_po",
      meta: { label: "Stok + Open PO" },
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
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-info">
          {formatQty(row.original.available_stock)}
        </span>
      ),
    },
    {
      id: "open_po_monthly",
      meta: { label: "Open PO / Bulan" },
      header: () => <span className="flex items-center gap-1 text-[9px] uppercase">Open PO / Bulan</span>,
      cell: ({ row }) => {
        if (openPoPeriods.length === 0) return null;
        return <div className="flex items-center gap-2">{openPoPeriods.map((period) => {
          const quantity = row.original.open_po_monthly.find((entry) => entry.month === period.month && entry.year === period.year)?.quantity ?? 0;
          const label = `Open PO ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}: ${formatQty(quantity)}`;
          return <div key={`${period.year}-${period.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
            <span className="text-[9px] font-medium text-muted-foreground">{formatForecastPeriod(period.month, period.year)}</span>
            {quantity > 0 && onOpenPoCell ? <button type="button" aria-label={label} onClick={() => onOpenPoCell(row.original, period)} className="flex h-9 w-full items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-[10px] font-bold tabular-nums text-primary hover:bg-primary/20">{formatQty(quantity)}</button> : <span aria-label={label} className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-muted/40 text-[10px] font-bold tabular-nums text-muted-foreground">{formatQty(quantity)}</span>}
          </div>;
        })}</div>;
      },
    },
    {
      id: "total_po",
      meta: { label: "Total PO" },
      header: () => <span className="text-[9px] uppercase">Total PO</span>,
      cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-primary" aria-label={`Total PO ${row.original.rm_name}: ${formatQty(row.original.open_po_quantity)}`}>{formatQty(row.original.open_po_quantity)}</span>,
    },
  ];
}
