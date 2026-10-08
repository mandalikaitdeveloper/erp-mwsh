import { useMemo } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import {
    AlertCircle,
    Calendar,
    FileSpreadsheet,
    FilterX,
    Layers,
    Package,
    RefreshCw,
    SearchX,
    Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { useOutletView, useOutletViewTableState, useOutletViewPageCorrection } from "../use.view";
import { createViewColumns, formatQuantity } from "./grid-columns";
import { ViewFilters } from "./view-filters";
import { currentPeriod } from "../view-state";

const MONTH_NAMES = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function OutletDataView({
    kind,
    query,
    navigate,
}: {
    kind: OutletUploadKindDTO;
    query: QueryOutletViewDTO;
    navigate: (next: QueryOutletViewDTO, replace?: boolean) => void;
}) {
    const label = kind === "SALES" ? "Sales Outlet" : "Barang Datang (BARDAT)";
    usePageTitle(label);
    const readPermission = kind === "SALES" ? PERMISSIONS.outlet.salesRead : PERMISSIONS.outlet.bardatRead;
    const uploadPermission = kind === "SALES" ? PERMISSIONS.outlet.salesUpload : PERMISSIONS.outlet.bardatUpload;

    const state = useOutletViewTableState(query, navigate);
    const result = useOutletView(kind, query);
    useOutletViewPageCorrection(query, result.data?.total, navigate);
    const columns = useMemo(() => createViewColumns(result.data), [result.data]);

    return (
        <Can perm={readPermission}>
            <div className="flex w-full flex-col gap-5">
                {/* Header */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-2xl font-bold tracking-tight text-foreground">{label}</h1>
                            <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                                {kind}
                            </span>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Data bulanan dari upload JSON. Tampilan hanya baca untuk monitoring stok dan distribusi.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 border-border font-medium shadow-none"
                            disabled={result.isFetching}
                            onClick={() => void result.refetch()}
                        >
                            <RefreshCw
                                className={cn("mr-2 size-4", result.isFetching && "animate-spin")}
                                aria-hidden
                            />
                            Refresh
                        </Button>
                        <Can perm={uploadPermission}>
                            <Button
                                asChild
                                size="sm"
                                className="h-9 bg-primary font-medium text-primary-foreground shadow-none hover:bg-primary/90"
                            >
                                <Link to={kind === "SALES" ? "/outlet/sales/upload" : "/outlet/bardat/upload"}>
                                    <Upload className="mr-2 size-4" aria-hidden />
                                    Upload JSON
                                </Link>
                            </Button>
                        </Can>
                    </div>
                </div>

                {/* Filters */}
                <ViewFilters
                    query={query}
                    data={result.data}
                    search={state.search}
                    setSearch={state.setSearch}
                    patch={state.patch}
                    reset={state.reset}
                />

                {/* Error Banner */}
                {result.isError && (
                    <div
                        role="alert"
                        className="flex flex-col gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div className="flex items-center gap-3">
                            <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden />
                            <div>
                                <p className="text-sm font-semibold text-destructive">Gagal membaca data outlet</p>
                                <p className="text-xs text-muted-foreground">
                                    Terjadi kendala saat memuat data. Silakan coba muat ulang.
                                </p>
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            className="border-destructive/25 text-xs text-destructive hover:bg-destructive/10"
                            onClick={() => void result.refetch()}
                        >
                            <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
                            Coba lagi
                        </Button>
                    </div>
                )}

                {/* Loading State */}
                {result.isPending && <ViewPending />}

                {/* Content */}
                {result.data && (
                    <>
                        {/* KPI Summary Cards */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                                <CardContent className="flex items-center justify-between p-4">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                            Total Produk (FG)
                                        </p>
                                        <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                                            {result.data.total}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            SKU terdaftar pada periode ini
                                        </p>
                                    </div>
                                    <div className="rounded-md bg-primary/10 p-2.5 text-primary ring-1 ring-primary/20">
                                        <Package className="size-5" aria-hidden />
                                    </div>
                                </CardContent>
                            </Card>

                            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                                <CardContent className="flex items-center justify-between p-4">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                            Total Quantity
                                        </p>
                                        <p className="text-2xl font-bold font-mono tabular-nums text-foreground">
                                            {formatQuantity(result.data.filtered_total_quantity)}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            Akumulasi unit terfilter
                                        </p>
                                    </div>
                                    <div className="rounded-md bg-primary/10 p-2.5 text-primary ring-1 ring-primary/20">
                                        <Layers className="size-5" aria-hidden />
                                    </div>
                                </CardContent>
                            </Card>

                            <Card className="gap-0 rounded-md border-border py-0 shadow-none sm:col-span-2 lg:col-span-1">
                                <CardContent className="flex items-center justify-between p-4">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                            Periode Aktif
                                        </p>
                                        <p className="text-2xl font-bold text-foreground">
                                            {MONTH_NAMES[query.month - 1] ?? query.month} {query.year}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground">
                                            {result.data.has_data
                                                ? `${result.data.columns.length} kolom tanggal outlet`
                                                : "Belum ada upload"}
                                        </p>
                                    </div>
                                    <div className="rounded-md bg-primary/10 p-2.5 text-primary ring-1 ring-primary/20">
                                        <Calendar className="size-5" aria-hidden />
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        {/* Empty States or Data Table */}
                        {!result.data.has_data ? (
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
                                    <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
                                        <FileSpreadsheet className="size-8" aria-hidden />
                                    </div>
                                    <h3 className="text-base font-bold text-foreground">Belum Ada Data Upload</h3>
                                    <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
                                        Belum ada file JSON {label} yang diunggah untuk periode {query.year}-
                                        {String(query.month).padStart(2, "0")}.
                                    </p>
                                    <Can perm={uploadPermission}>
                                        <Button
                                            asChild
                                            size="sm"
                                            className="mt-4 bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
                                        >
                                            <Link
                                                to={kind === "SALES" ? "/outlet/sales/upload" : "/outlet/bardat/upload"}
                                            >
                                                <Upload className="mr-2 size-4" aria-hidden />
                                                Upload JSON Sekarang
                                            </Link>
                                        </Button>
                                    </Can>
                                </CardContent>
                            </Card>
                        ) : result.data.total === 0 ? (
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="flex flex-col items-center justify-center p-8 text-center sm:p-12">
                                    <div className="mb-4 rounded-full bg-muted p-4 text-muted-foreground">
                                        <SearchX className="size-8" aria-hidden />
                                    </div>
                                    <h3 className="text-base font-bold text-foreground">Tidak Ada Data Sesuai Filter</h3>
                                    <p className="mt-1.5 max-w-sm text-xs text-muted-foreground">
                                        Tidak ada data produk FG atau outlet yang cocok dengan kombinasi filter saat ini.
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="mt-4 border-border text-xs font-medium shadow-none"
                                        onClick={state.reset}
                                    >
                                        <FilterX className="mr-2 size-4" aria-hidden />
                                        Reset Filter
                                    </Button>
                                </CardContent>
                            </Card>
                        ) : (
                            <Card className="gap-0 overflow-hidden rounded-md border-border py-0 shadow-none">
                                <CardHeader className="flex flex-col gap-2 border-b border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                                            Matriks {label}
                                        </span>
                                        <span className="rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                                            {result.data.total} FG
                                        </span>
                                    </div>
                                    <div
                                        className="flex items-center gap-2 text-xs text-muted-foreground"
                                        aria-live="polite"
                                    >
                                        {result.isFetching && (
                                            <span className="font-medium text-primary animate-pulse">
                                                Memperbarui… ·{" "}
                                            </span>
                                        )}
                                        Total quantity terfilter:{" "}
                                        <span className="font-mono font-bold text-foreground">
                                            {formatQuantity(result.data.filtered_total_quantity)}
                                        </span>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-0">
                                    <DataTable
                                        tableId={`outlet-view-${kind}`}
                                        columns={columns}
                                        data={result.data.rows}
                                        page={query.page}
                                        pageSize={query.take}
                                        total={result.data.total}
                                        pageLength={[10, 25, 50, 100]}
                                        onPageChange={(page) => state.patch({ page })}
                                        onPageSizeChange={(take) => state.patch({ take })}
                                        getRowId={(row) => row.product_code}
                                        enableReorder={false}
                                        persistState={false}
                                        showFooter
                                        stickyFirstColumn
                                    />
                                </CardContent>
                                <CardFooter className="flex flex-col gap-1 border-t border-border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                                    <p className="text-[11px] text-muted-foreground">
                                        Footer menjumlahkan FG halaman ini. Sel kosong berarti tidak ada record; 0
                                        berarti quantity nol.
                                    </p>
                                </CardFooter>
                            </Card>
                        )}
                    </>
                )}
            </div>
        </Can>
    );
}

export function ViewPending() {
    return (
        <Card className="rounded-md border-border p-4 shadow-none md:p-6" role="status">
            <span className="sr-only">Memuat data outlet…</span>
            <TableSkeleton />
        </Card>
    );
}

export function ViewRouteError({ reset }: { reset: () => void }) {
    const router = useRouter();
    const to = router.state.location.pathname.startsWith("/outlet/bardat") ? "/outlet/bardat" : "/outlet/sales";

    return (
        <Card role="alert" className="rounded-md border-destructive/25 bg-destructive/5 p-6 shadow-none">
            <div className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                    <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden />
                    <div>
                        <h3 className="text-sm font-semibold text-destructive">Gagal Membaca Data Outlet</h3>
                        <p className="text-xs text-muted-foreground">
                            Terjadi kesalahan saat memproses permintaan atau parameter filter tidak valid.
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        className="border-border text-xs font-medium shadow-none"
                        onClick={() => {
                            reset();
                            void router.invalidate();
                        }}
                    >
                        Coba lagi
                    </Button>
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="border-border text-xs font-medium shadow-none"
                    >
                        <Link to={to} search={{ ...currentPeriod(), page: 1, take: 25 }}>
                            Reset filter
                        </Link>
                    </Button>
                </div>
            </div>
        </Card>
    );
}
