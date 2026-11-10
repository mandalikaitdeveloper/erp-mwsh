import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import type {
    OutletSafetyStockDetailRowDTO,
    OutletSafetyStockSummaryRowDTO,
    OutletSafetyStockWeekDTO,
} from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { STATUS_LABEL, formatNumber, formatPercent, formatWeekDate, isMutedStatus } from "../format";

export function createDetailColumns(weeks: OutletSafetyStockWeekDTO[]): ColumnDef<OutletSafetyStockDetailRowDTO>[] {
    return [
        {
            id: "outlet",
            accessorKey: "outlet_code",
            enableSorting: false,
            header: () => (
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    TOKO / OUTLET
                </span>
            ),
            cell: ({ row }) => (
                <div className="min-w-36 space-y-0.5">
                    <span className="block font-mono text-xs font-bold text-foreground">
                        {row.original.outlet_code}
                    </span>
                    <span
                        className="block line-clamp-1 text-[10px] text-muted-foreground"
                        title={row.original.outlet_name ?? undefined}
                    >
                        {row.original.outlet_name ?? "Nama tidak tersedia"}
                    </span>
                </div>
            ),
            meta: {
                label: "TOKO / OUTLET",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "product",
            accessorKey: "product_code",
            enableSorting: false,
            header: () => (
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    VARIANT / SKU
                </span>
            ),
            cell: ({ row }) => (
                <div className="min-w-48 space-y-1">
                    <div>
                        <span className="block font-mono text-xs font-bold text-foreground">
                            {row.original.product_code}
                        </span>
                        <span
                            className="block line-clamp-1 text-[10px] text-muted-foreground"
                            title={row.original.product_name ?? undefined}
                        >
                            {row.original.product_name ?? "Nama tidak tersedia"}
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                        <StatusPill
                            className={cn(
                                row.original.product_status === "ACTIVE" && "border-success/25 bg-success/10 text-success",
                                row.original.product_status === "FAVOURITE" && "border-info/25 bg-info/10 text-info",
                                row.original.product_status === "NEW_LAUNCHING" && "border-primary/25 bg-primary/10 text-primary",
                                row.original.product_status === "DISCONTINUE" && "border-destructive/25 bg-destructive/10 text-destructive",
                                row.original.product_status === "PENDING" && "border-warning/25 bg-warning/10 text-warning",
                            )}
                        >
                            {STATUS_LABEL[row.original.product_status]}
                        </StatusPill>
                        {row.original.insufficient_history && (
                            <StatusPill className="border-warning/25 bg-warning/10 text-warning">
                                Histori kurang
                            </StatusPill>
                        )}
                    </div>
                </div>
            ),
            meta: {
                label: "VARIANT / SKU",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        ...weeks.map((week, index): ColumnDef<OutletSafetyStockDetailRowDTO> => ({
            id: `week_${week.start}`,
            enableSorting: false,
            header: () => (
                <div className="flex flex-col items-end py-0.5">
                    <span className="font-mono text-[9px] font-bold text-muted-foreground">
                        {formatWeekDate(week.start)} – {formatWeekDate(week.end)}
                    </span>
                    {week.incomplete && (
                        <Badge
                            variant="outline"
                            className="mt-0.5 rounded-full border-border bg-muted/50 px-1 py-0 text-[8px] font-semibold text-muted-foreground shadow-none"
                        >
                            Minggu tidak lengkap
                        </Badge>
                    )}
                </div>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.original.weeks[index] ?? 0)}
                </span>
            ),
            meta: {
                label: `${formatWeekDate(week.start)} – ${formatWeekDate(week.end)}`,
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        })),
        {
            id: "total_sales",
            accessorKey: "total_sales",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    TOTAL
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatNumber(row.original.total_sales)}
                </span>
            ),
            meta: {
                label: "TOTAL",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "weekly_average",
            accessorKey: "weekly_average",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    RATA-RATA/MG
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {formatNumber(row.original.weekly_average)}
                </span>
            ),
            meta: {
                label: "RATA-RATA/MG",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "standard_deviation",
            accessorKey: "standard_deviation",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    SIMPANGAN (σ)
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {formatNumber(row.original.standard_deviation)}
                </span>
            ),
            meta: {
                label: "SIMPANGAN (σ)",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "safety_stock",
            accessorKey: "safety_stock",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-primary">
                    SAFETY STOCK
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs font-bold tabular-nums text-primary">
                    {formatNumber(row.original.safety_stock)}
                </span>
            ),
            meta: {
                label: "SAFETY STOCK",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "buffer_weeks",
            accessorKey: "buffer_weeks",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    BUFFER (MG)
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.original.buffer_weeks)}
                </span>
            ),
            meta: {
                label: "BUFFER (MG)",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
    ];
}

export function createSummaryColumns(): ColumnDef<OutletSafetyStockSummaryRowDTO>[] {
    return [
        {
            id: "product",
            accessorKey: "product_code",
            enableSorting: false,
            header: () => (
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    VARIANT / SKU
                </span>
            ),
            cell: ({ row }) => (
                <div className="min-w-48 space-y-1">
                    <div>
                        <span className="block font-mono text-xs font-bold text-foreground">
                            {row.original.product_code}
                        </span>
                        <span
                            className="block line-clamp-1 text-[10px] text-muted-foreground"
                            title={row.original.product_name ?? undefined}
                        >
                            {row.original.product_name ?? "Nama tidak tersedia"}
                        </span>
                    </div>
                    <StatusPill
                        className={cn(
                            row.original.product_status === "ACTIVE" && "border-success/25 bg-success/10 text-success",
                            row.original.product_status === "FAVOURITE" && "border-info/25 bg-info/10 text-info",
                            row.original.product_status === "NEW_LAUNCHING" && "border-primary/25 bg-primary/10 text-primary",
                            row.original.product_status === "DISCONTINUE" && "border-destructive/25 bg-destructive/10 text-destructive",
                            row.original.product_status === "PENDING" && "border-warning/25 bg-warning/10 text-warning",
                        )}
                    >
                        {STATUS_LABEL[row.original.product_status]}
                    </StatusPill>
                </div>
            ),
            meta: {
                label: "VARIANT / SKU",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "outlet_count",
            accessorKey: "outlet_count",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    JUMLAH OUTLET
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-foreground">
                    {row.original.outlet_count}
                </span>
            ),
            meta: {
                label: "JUMLAH OUTLET",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "total_sales",
            accessorKey: "total_sales",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    TOTAL PENJUALAN
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.original.total_sales)}
                </span>
            ),
            meta: {
                label: "TOTAL PENJUALAN",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "safety_stock",
            accessorKey: "safety_stock",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-primary">
                    SAFETY STOCK (TOTAL)
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs font-bold tabular-nums text-primary">
                    {formatNumber(row.original.safety_stock)}
                </span>
            ),
            meta: {
                label: "SAFETY STOCK (TOTAL)",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "sales_to_stock_ratio",
            accessorKey: "sales_to_stock_ratio",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    PENJUALAN ÷ SS
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(row.original.sales_to_stock_ratio)}
                </span>
            ),
            meta: {
                label: "PENJUALAN ÷ SS",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
        {
            id: "buffer_percentage",
            accessorKey: "buffer_percentage",
            enableSorting: false,
            header: () => (
                <span className="block text-right text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    BUFFER
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                    {formatPercent(row.original.buffer_percentage)}
                </span>
            ),
            meta: {
                label: "BUFFER",
                getCellClassName: (row) => (isMutedStatus(row.product_status) ? "bg-destructive/5" : ""),
            },
        },
    ];
}
