import { type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
    AlertCircle,
    FileSpreadsheet,
    FilterX,
    RefreshCw,
    SearchX,
    Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type {
    ResponseOutletSafetyStockDTO,
    ResponseOutletSafetyStockSummaryDTO,
} from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { SafetyStockKpis } from "./kpi-summary";
import { SafetyStockPending } from "./pending";

export type FrameState = {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
    isFetching: boolean;
};

const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : "Gagal memuat data Safety Stock.";

export function SafetyStockFrame({
    title,
    note,
    state,
    hasData,
    total,
    kpiData,
    isSummary,
    onReset,
    excludedProducts,
    excludedOutlets,
    children,
}: {
    title: string;
    note: string;
    state: FrameState;
    hasData: boolean | undefined;
    total: number | undefined;
    kpiData?: ResponseOutletSafetyStockDTO | ResponseOutletSafetyStockSummaryDTO;
    isSummary: boolean;
    onReset: () => void;
    excludedProducts?: number;
    excludedOutlets?: number;
    children: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-5">
            {state.isPending && <SafetyStockPending />}

            {state.isError && (
                <Alert variant="destructive" className="border-destructive/25 bg-destructive/10">
                    <AlertCircle className="size-4" />
                    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <AlertTitle className="text-sm font-semibold">Data Gagal Dimuat</AlertTitle>
                            <AlertDescription className="text-xs text-destructive/90">
                                {messageOf(state.error)}
                            </AlertDescription>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            className="shrink-0 border-destructive/25 text-xs text-destructive shadow-none hover:bg-destructive/10"
                            onClick={() => void state.refetch()}
                            disabled={state.isFetching}
                        >
                            <RefreshCw className={cn("mr-1.5 size-3.5", state.isFetching && "animate-spin")} aria-hidden />
                            Coba lagi
                        </Button>
                    </div>
                </Alert>
            )}

            {!state.isPending && !state.isError && kpiData && (
                <SafetyStockKpis data={kpiData} isSummary={isSummary} loading={state.isFetching} />
            )}

            {!state.isPending && !state.isError && hasData === false && (
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
                        <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
                            <FileSpreadsheet className="size-8" aria-hidden />
                        </div>
                        <h3 className="text-base font-bold text-foreground">Belum Ada Data Penjualan</h3>
                        <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
                            Belum ada data penjualan Sales yang diunggah untuk periode ini. Unggah file Sales di menu Upload Sales.
                        </p>
                        <Can perm={PERMISSIONS.outlet.salesUpload}>
                            <Button
                                asChild
                                size="sm"
                                className="mt-4 bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
                            >
                                <Link to="/outlet/sales/upload">
                                    <Upload className="mr-2 size-4" aria-hidden />
                                    Upload Sales Sekarang
                                </Link>
                            </Button>
                        </Can>
                    </CardContent>
                </Card>
            )}

            {!state.isPending && !state.isError && hasData && total === 0 && (
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
                        <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
                            <SearchX className="size-8" aria-hidden />
                        </div>
                        <h3 className="text-base font-bold text-foreground">Tidak Ada Hasil Sesuai Filter</h3>
                        <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
                            Tidak ada pasangan outlet atau produk yang cocok dengan parameter filter saat ini.
                        </p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-4 border-border text-xs font-medium shadow-none"
                            onClick={onReset}
                        >
                            <FilterX className="mr-2 size-4" aria-hidden />
                            Reset Filter
                        </Button>
                    </CardContent>
                </Card>
            )}

            {!state.isPending && !state.isError && hasData && (total ?? 0) > 0 && (
                <Card className="gap-0 overflow-hidden rounded-md border-border py-0 shadow-none">
                    <CardHeader className="flex flex-col gap-2 border-b border-border bg-card p-4 md:p-6 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                                {title}
                            </span>
                            <Badge
                                variant="outline"
                                className="rounded-full border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground shadow-none"
                            >
                                {total} {isSummary ? "FG" : "Pasangan"}
                            </Badge>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
                            {state.isFetching && (
                                <span className="font-medium text-primary animate-pulse">
                                    Memperbarui…
                                </span>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent className="min-w-0 p-0">
                        {children}
                    </CardContent>
                    <CardFooter className="flex flex-col gap-2 border-t border-border bg-muted/20 p-4 md:px-6 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-[11px] text-muted-foreground">
                            {note}
                        </p>
                        {((excludedProducts ?? 0) > 0 || (excludedOutlets ?? 0) > 0) && (
                            <Badge variant="outline" className="text-[10px] text-muted-foreground border-border rounded-full bg-muted/50">
                                Dikecualikan master: {excludedProducts ?? 0} FG{excludedOutlets !== undefined ? `, ${excludedOutlets} outlet` : ""}
                            </Badge>
                        )}
                    </CardFooter>
                </Card>
            )}
        </div>
    );
}
