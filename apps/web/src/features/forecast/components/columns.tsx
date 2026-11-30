import { SalesHistoryHeader, SalesHistoryValues } from "./forecast-sales-history";
import { applyForecastRowColors } from "./forecast-group-colors";
// apps/web/src/features/forecast/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastPeriodsHeader, M1_SAFETY_LEGEND } from "./forecast-periods-header";
import { ForecastMonthCell } from "./forecast-month-cell";
import { ForecastModelSummary } from "./forecast-model-summary";
import { getMutableSafetyAnchor } from "./safety-ratio-state";
import { formatForecastQty, formatQty } from "./period-label";
import { ForecastProductLabel } from "./forecast-product-label";
import { getPercentageColumns } from "./forecast-percentage-columns";
import { ForecastNeedProduceCell } from "./forecast-need-produce-cell";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { SalesHistoryView } from "../sales-history-view";

type Period = { month: number; year: number };

const RM_SAFETY_ACTIVE_TEXT = "Safety Stock RM = Safety Stock FC × resep BOM.";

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

export function SkuCell({
    row,
    onRun,
    fgForecastActive,
}: {
    row: ResponseForecastDTO;
    onRun: (row: ResponseForecastDTO) => void;
    fgForecastActive: boolean;
}) {
    return (
        <div className="flex items-center gap-2">
            {fgForecastActive && <Can perm={PERMISSIONS.forecast.run}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
                            onClick={() => onRun(row)}
                        >
                            <TrendingUpDown className="size-3.5 text-primary" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Run Forecast FG ini</TooltipContent>
                </Tooltip>
            </Can>}
            <span className="font-mono text-sm font-bold text-foreground">{row.fg_code}</span>
        </div>
    );
}

function RowActions({ row, onReset }: { row: ResponseForecastDTO; onReset: (row: ResponseForecastDTO) => void }) {
    return (
        <Can perm={PERMISSIONS.forecast.adjust}>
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

export function getForecastColumns({
    periods,
    fgForecastActive,
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
    salesHistoryView = 3,
    salesHistoryLabel,
    onSalesHistoryViewChange,
    showModel = false,
    showGrowth = false,
    showPercentages = false,
    growthByPeriod,
    growthLoading = false,
    safetyWindowMonths,
    groupColors,
    readOnly = false,
}: {
    readOnly?: boolean;
    periods: Period[];
    fgForecastActive?: boolean;
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
    /** Display filter: how many Sales History months show. Never the calculation window. */
    salesHistoryView?: number;
    /** States the months the calculation reads (Forecast Settings). */
    salesHistoryLabel?: string;
    onSalesHistoryViewChange?: (view: SalesHistoryView) => void;
    showModel?: boolean;
    showGrowth?: boolean;
    showPercentages?: boolean;
    growthByPeriod?: ReadonlyMap<string, number | null>;
    growthLoading?: boolean;
    safetyWindowMonths?: number;
    groupColors?: ReadonlyMap<string, string>;
}): ColumnDef<ResponseForecastDTO>[] {
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    // When nonaktif, return minimal 3-column set for audit only
    const showFull = fgForecastActive !== false;
    if (!showFull) {
        return applyForecastRowColors([
            {
                id: "fg_code", enableHiding: false,
                meta: { label: "Kode" },
                header: () => (
                    <span className="flex items-center gap-1 text-[9px] uppercase">
                        <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                    </span>
                ),
                cell: ({ row }) => (
                    <span className="font-mono text-sm font-bold text-foreground">
                        {row.original.fg_code}
                    </span>
                ),
            },
            {
                id: "fg_name", enableHiding: false,
                meta: { label: "Nama FG" },
                header: () => <span className="text-[9px] uppercase">Nama FG</span>,
                // FG Forecast inactive hides the Forecast column, so the Model label sits under the name, as in the print.
                cell: ({ row }) => (
                    <ForecastModelSummary showModel={showModel} months={row.original.monthly_data} labelPosition="below">
                        <ForecastProductLabel row={row.original} showGroup={false} />
                    </ForecastModelSummary>
                ),
            },
            {
                id: "sales-history",
                meta: { label: "Sales History · MoM" },
                header: () => <SalesHistoryHeader start={periods[0]} months={salesHistoryView} calculationLabel={salesHistoryLabel} onMonthsChange={onSalesHistoryViewChange} />,
                cell: ({ row }) => <SalesHistoryValues history={row.original.sales_history} months={salesHistoryView} />,
            },
            {
                id: "mape",
                meta: { label: "MAPE" },
                header: () => <span className="text-[9px] uppercase">MAPE</span>,
                cell: ({ row }) => (
                    <span className="font-bold tabular-nums text-foreground">
                        {row.original.mape == null ? "-" : `${row.original.mape.toFixed(2)}%`}
                    </span>
                ),
            },
        ], groupColors);
    }

    const columns: ColumnDef<ResponseForecastDTO>[] = [
        {
            id: "fg_code", enableHiding: false,
            meta: { label: "Kode" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                </span>
            ),
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} fgForecastActive={!readOnly} />,
        },
        {
            id: "fg_name", enableHiding: false,
            meta: { label: "Nama FG" },
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <ForecastProductLabel row={row.original} showGroup={false} />,
        },
        ...(showPercentages ? getPercentageColumns() : []),
        {
            id: "sales-history",
            meta: { label: "Sales History · MoM" },
            header: () => <SalesHistoryHeader start={periods[0]} months={salesHistoryView} calculationLabel={salesHistoryLabel} onMonthsChange={onSalesHistoryViewChange} />,
            cell: ({ row }) => <SalesHistoryValues history={row.original.sales_history} months={salesHistoryView} />,
        },
        {
            id: "forecast-values",
            meta: { label: "Forecast" },
            header: () => showGrowth ? <ForecastPeriodsHeader periods={periods} growthByPeriod={growthByPeriod} loading={growthLoading} safetyWindowMonths={safetyWindowMonths} /> : (
                <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] uppercase">Forecast</span>
                    <span className="text-[8px] font-medium normal-case text-info">{M1_SAFETY_LEGEND}</span>
                </div>
            ),
            cell: ({ row }) => (
                <ForecastModelSummary showModel={showModel} months={row.original.monthly_data}>
                    <div className="flex items-start gap-2">
                        {periods.map((p, index) => (
                            <ForecastMonthCell key={`${p.year}-${p.month}`} period={p} row={row.original}
                                readOnly={readOnly} showPeriod={!showGrowth} safetyHighlighted={showGrowth && safetyWindowMonths !== undefined && index < safetyWindowMonths} />
                        ))}
                    </div>
                </ForecastModelSummary>
            ),
        },
        {
            id: "add_ss_ratio",
            meta: { label: "%Safety" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    %Safety
                    <FormulaHint
                        title="% Safety Stock"
                        formula="% Safety sistem = Safety Stock FC ÷ Base Forecast M1 × 100"
                        description="Base Forecast M1 = hasil engine Model sebelum rasio, tanpa Safety Stock Toko dan Gudang. Rasio dihitung saat run dan disimpan. Forecast M1 Model = Base × (1 + (% Safety sistem + % Safety manual + Manual Ratio) ÷ 100)."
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
                    <span className="flex flex-col items-center gap-0.5 text-[9px] leading-tight tabular-nums">
                        <span className="flex items-center gap-1">
                            <span className="text-[8px] font-semibold uppercase text-muted-foreground">System</span>
                            <span className="font-bold text-foreground">
                                {systemRatio == null ? "-" : `${systemRatio.toFixed(1)}%`}
                            </span>
                        </span>
                        {manualRatio !== 0 && (
                            <span className="flex items-center gap-1">
                                <span className="text-[8px] font-semibold uppercase text-muted-foreground">Manual</span>
                                <span className="font-bold text-warning">
                                    {manualRatio.toFixed(1)}%
                                </span>
                            </span>
                        )}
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
                if (readOnly || !canEdit) return value;
                return (
                    <Can
                    perm={PERMISSIONS.forecast.adjust}
                    fallback={value}
                >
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
        },
        {
            id: "total_forecast",
            meta: { label: "Total Fc" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Fc
                    <FormulaHint
                        title="Total Forecast"
                        formula="Total Fc = Σ Final Forecast M1–Mn (setelah alokasi stok)"
                        description="Final Forecast M1 sudah termasuk Safety Stock Toko dan Gudang."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatForecastQty(row.original.total_forecast)}</span>,
        },
        {
            id: "safety_stock",
            meta: { label: "Safety Stock FC" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stock FC
                    {showPercentages ? (
                        <FormulaHint
                            title="Safety Stock FC (Percentage)"
                            formula={`Safety Stock FC = rata-rata Forecast setelah stok M1–M${safetyWindowMonths ?? "n"} × %Safety FG ÷ 100`}
                            description={`${safetyWindowMonths ?? "n"} = Window Safety Stock (Pengaturan Forecast). Forecast setelah stok = hasil run setelah stok awal, tanpa Safety Stock Toko dan Gudang. Bila horizon lebih pendek, rata-rata memakai bulan yang ada. Nilai disimpan saat run. Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam Forecast M1. ${RM_SAFETY_ACTIVE_TEXT}`}
                        />
                    ) : (
                        <FormulaHint
                            title="Safety Stock FC (Model)"
                            formula="Safety Stock FC = Z-value × MAE × Faktor Lead Time"
                            description={`Faktor Lead Time = √(Lead Time ÷ 30) bila lead time aktif di Pengaturan Forecast, selain itu 1. MAE = MAE engine; bila 0, |Forecast M1 engine − Sales M−1|. Model tidak memakai Window Safety Stock. % Safety manual tidak mengubah angka ini. Nilai disimpan saat run. Saat FG Forecast aktif, Forecast RM menghitung bagian safety M1 untuk FG Model biasa, yaitu FG selain FG Others yang tidak dihitung sebagai anggota grup anchor. Bagian itu adalah Base M1 dikali jumlah % Safety sistem dan % Safety manual, minimal 0, pada bulan pertama run. Tanpa baris Safety Stock FC, bagian ini 0. Kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian itu, minimal 0. Bagian itu, dibulatkan ke unit FG, menjadi safety FG untuk Safety Stock bahan. Angkanya bisa berbeda dari kolom ini. Pada bulan lain, Forecast RM memakai angka kolom ini. Kasus lain memakai aturan yang sudah ada. FG Model tidak mendapat Safety Stock Toko dan Gudang.`}
                        />
                    )}
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-success" aria-label={`Safety Stock FC ${formatForecastQty(row.original.safety_stock)}`}>
                    {formatForecastQty(row.original.safety_stock)}
                </span>
            ),
        },
        {
            id: "total_demand",
            meta: { label: "Total Demand" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Demand
                    <FormulaHint
                        title="Total Demand"
                        formula="Percentage: Total Demand = Total Fc + Safety Stock FC · Model: Total Demand = Total Fc"
                        description="Metode mengikuti baris Forecast M1 tiap FG. Forecast M1 Model sudah termasuk Safety Stock FC, jadi tidak ditambah lagi. FG tanpa baris M1 memakai rumus Percentage. Safety Stock Toko dan Gudang sudah di dalam Total Fc lewat Forecast M1, jadi dihitung satu kali."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{formatForecastQty(row.original.total_demand)}</span>,
        },
        {
            id: "current_stock",
            meta: { label: "Stok" },
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatQty(row.original.current_stock)}</span>,
        },
        {
            id: "need_produce",
            meta: { label: "Need Prod." },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Need Prod." sortKey="need_produce" {...sortProps} />
                    <FormulaHint
                        title="Need Produce"
                        formula="Need Produce = Maks(0, Forecast M1 sebelum stok − Stok)"
                        description="Forecast M1 sebelum stok = Forecast tersimpan + Safety Stock Toko + Safety Stock Gudang. Stok = stok FG awal periode. Angka hijau adalah sisa stok; sisa dialokasikan lagi mulai M1 sampai Mn, dan label menunjukkan bulan terakhir yang tercukupi penuh. Urutan sort mengikuti angka ini."
                    />
                </span>
            ),
            cell: ({ row }) => <ForecastNeedProduceCell row={row.original} />,
        },
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
    return applyForecastRowColors(columns.filter((column) => (!readOnly || column.id !== "actions") && (!showPercentages || column.id !== "add_ss_ratio")), groupColors);
}
