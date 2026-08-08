// apps/web/src/features/forecast/rm/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { getMutableSafetyAnchor } from "./safety-ratio-state";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

type Period = { month: number; year: number };

// Header "?" icon — hover/tap reveals the formula behind a computed column.
// Formulas below are copied verbatim from forecast.service.ts (safety-stock
// block) — keep in sync if the engine formula changes.
function FormulaHint({ title, formula, description }: { title: string; formula: string; description?: string }) {
    return (
        <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Lihat formula ${title}`}
                    className="size-5 cursor-help rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
                >
                    <CircleHelp className="size-3" />
                </Button>
            </TooltipTrigger>
            <TooltipContent variant="light" side="top" className="w-72 space-y-2 p-3">
                <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
                    {title}
                </p>
                <div className="wrap-break-word rounded-md border border-border bg-muted p-2 font-mono text-[10px] leading-relaxed text-foreground">
                    {formula}
                </div>
                {description && (
                    <p className="text-[10px] italic leading-normal text-muted-foreground">{description}</p>
                )}
            </TooltipContent>
        </Tooltip>
    );
}

function SkuCell({ row, onRun }: { row: ResponseForecastRmDTO; onRun: (row: ResponseForecastRmDTO) => void }) {
    return (
        <div className="flex items-center gap-2">
            <Can perm={PERMISSIONS.forecastRm.run}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
                            onClick={() => onRun(row)}
                        >
                            <TrendingUpDown className="size-3.5 text-primary" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Run Forecast RM ini</TooltipContent>
                </Tooltip>
            </Can>
            <span className="font-mono text-sm font-bold text-foreground">{row.rm_code}</span>
        </div>
    );
}

function RowActions({ row, onReset }: { row: ResponseForecastRmDTO; onReset: (row: ResponseForecastRmDTO) => void }) {
    return (
        <Can perm={PERMISSIONS.forecastRm.adjust}>
            <Button
                variant="outline" size="sm"
                className="h-7 text-[10px] py-0 px-2 font-bold text-destructive hover:bg-destructive/10 border-destructive/25"
                onClick={() => onReset(row)}
            >
                Reset
            </Button>
        </Can>
    );
}

export function getForecastRmColumns({
    periods,
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
    fgForecastActive,
    safetyWindowMonths = 4,
}: {
    periods: Period[];
    onEditSafetyRatio: (row: ResponseForecastRmDTO) => void;
    onRunRow: (row: ResponseForecastRmDTO) => void;
    onResetRow: (row: ResponseForecastRmDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
    fgForecastActive: boolean;
    safetyWindowMonths?: number;
}): ColumnDef<ResponseForecastRmDTO>[] {
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    return [
        {
            id: "rm_code", enableHiding: false,
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                </span>
            ),
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} />,
        },
        {
            id: "rm_name", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama RM</span>,
            cell: ({ row }) => <span className="font-medium text-foreground">{row.original.rm_name}</span>,
        },
        {
            id: "sales-history",
            header: () => <span className="text-[9px] uppercase">Riwayat Pemakaian</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {row.original.sales_history.map((h) => (
                        <div key={`${h.year}-${h.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                            <span className="text-[9px] font-medium text-muted-foreground">
                                {formatForecastPeriod(h.month, h.year)}
                            </span>
                            <div className="flex h-9 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">
                                <span className="text-[10px] font-bold tabular-nums text-info">
                                    {formatQty(h.actual_sales)}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            ),
        },
        {
            id: "forecast-values",
            header: () => <span className="text-[9px] uppercase">Forecast</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {periods.map((p) => (
                        <ForecastMonthCell
                            key={`${p.year}-${p.month}`}
                            period={p}
                            row={row.original}
                            fgForecastActive={fgForecastActive}
                        />
                    ))}
                </div>
            ),
        },
        ...(fgForecastActive
            ? ([
                  {
                      id: "add_ss_ratio",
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
                          const systemRatio = row.original.safety_stock_summary?.safety_stock_ratio;
                          const manualRatio = row.original.add_ss_ratio;
                          const effectiveRatio =
                              systemRatio == null ? null : systemRatio + manualRatio;
                          const canEdit = anchor
                              ? getMutableSafetyAnchor(
                                    row.original,
                                    anchor.month,
                                    anchor.year,
                                ) !== null
                              : false;
                          const display = (
                              <span className="text-[10px] font-black tabular-nums">
                                  {effectiveRatio == null
                                      ? "-"
                                      : `${effectiveRatio.toFixed(1)}%`}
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
                                      <TooltipContent variant="light" side="top" className="w-56 space-y-1 p-3">
                                          <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
                                              Rincian % Safety
                                          </p>
                                          <div className="flex items-center justify-between text-[10px]">
                                              <span className="text-muted-foreground">Sistem</span>
                                              <span className="font-bold tabular-nums text-foreground">{systemRatio.toFixed(1)}%</span>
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
                              <Can
                              perm={PERMISSIONS.forecastRm.adjust}
                              fallback={value}
                          >
                              <button
                                  type="button"
                                  aria-label={`Edit Total Safety ${effectiveRatio?.toFixed(1) ?? "-"}%`}
                                  onClick={() => onEditSafetyRatio(row.original)}
                                  className="inline-flex min-w-24 justify-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-center text-warning hover:bg-warning/10"
                              >
                                  {content}
                              </button>
                              </Can>
                          );
                      },
                  },
              ] satisfies ColumnDef<ResponseForecastRmDTO>[])
            : []),
        {
            id: "total_forecast",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Fc
                    <FormulaHint
                        title="Total Forecast"
                        formula="Total Fc = Σ Final Forecast (sepanjang horizon)"
                        description="Akumulasi seluruh forecast bulanan sepanjang horizon yang ditampilkan."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatQty(row.original.total_forecast)}</span>,
        },
        ...(fgForecastActive
            ? ([
                  {
                      id: "safety_stock",
                      header: () => (
                          <span className="flex items-center gap-1 text-[9px] uppercase">
                              Safety Stok
                              <FormulaHint
                                  title="Safety Stock Quantity"
                                  formula="SS Qty = Z-value × MAE × Faktor Lead Time"
                                  description="Faktor Lead Time = √(lead time ÷ 30) jika toggle 'Gunakan Lead Time' aktif, selain itu 1. MAE dari engine forecast."
                              />
                          </span>
                      ),
                      cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatQty(row.original.safety_stock)}</span>,
                  },
              ] satisfies ColumnDef<ResponseForecastRmDTO>[])
            : []),
        {
            id: "total_demand",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Demand
                    <FormulaHint
                        title="Total Demand"
                        formula="Total Demand = Total Forecast + Safety Stock"
                        description="Angka acuan kebutuhan total: total forecast ditambah stok pengaman."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{formatQty(row.original.total_demand)}</span>,
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatQty(row.original.current_stock)}</span>,
        },
        {
            id: "need_produce",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Need Purch." sortKey="need_produce" {...sortProps} />
                    <FormulaHint
                        title="Need Purchase"
                        formula="Need Purchase = max(0, Final Forecast Bulan 1 − Stok Saat Ini)"
                        description="Hanya dihitung untuk bulan pertama (bulan actionable); 0 jika belum actionable."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.need_produce > 0 ? formatQty(row.original.need_produce) : "-"}
                </span>
            ),
        },
        ...(!fgForecastActive
            ? ([
                  {
                      id: "recipe_safety_stock_avg",
                      header: () => (
                          <span className="flex items-center gap-1 text-[9px] uppercase">
                              Safety Stok (Avg {safetyWindowMonths}Bln)
                              <FormulaHint
                                  title={`Safety Stock — Avg ${safetyWindowMonths} Bulan`}
                                  formula={`Safety Stock = AVG(penjualan RM dari BOM, ${safetyWindowMonths} bulan terakhir)`}
                                  description={`Info saja — rata-rata kebutuhan RM ${safetyWindowMonths} bulan terakhir yang diturunkan dari pemakaian FG melalui resep (BOM). Tidak dipakai untuk menghitung kolom lain.`}
                              />
                          </span>
                      ),
                      cell: ({ row }) => <span className="font-mono text-sm tabular-nums text-muted-foreground">{formatQty(row.original.recipe_safety_stock_avg)}</span>,
                  },
              ] satisfies ColumnDef<ResponseForecastRmDTO>[])
            : []),
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
}
