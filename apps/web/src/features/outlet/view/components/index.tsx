import { useMemo } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { useOutletView, useOutletViewTableState, useOutletViewPageCorrection } from "../use.view";
import { createViewColumns, formatQuantity } from "./grid-columns";
import { ViewFilters } from "./view-filters";
import { currentPeriod } from "../view-state";

export function OutletDataView({ kind, query, navigate }: { kind: OutletUploadKindDTO; query: QueryOutletViewDTO; navigate: (next: QueryOutletViewDTO, replace?: boolean) => void }) {
    const label = kind === "SALES" ? "Sales Outlet" : "Barang Datang (BARDAT)";
    usePageTitle(label);
    const readPermission = kind === "SALES" ? PERMISSIONS.outlet.salesRead : PERMISSIONS.outlet.bardatRead;
    const uploadPermission = kind === "SALES" ? PERMISSIONS.outlet.salesUpload : PERMISSIONS.outlet.bardatUpload;
    const state = useOutletViewTableState(query, navigate);
    const result = useOutletView(kind, query);
    useOutletViewPageCorrection(query, result.data?.total, navigate);
    const columns = useMemo(() => createViewColumns(result.data), [result.data]);
    return <Can perm={readPermission}><div className="flex w-full flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight">{label}</h1><p className="mt-1 text-sm text-muted-foreground">Data bulanan dari upload JSON. Tampilan hanya baca.</p></div><div className="flex gap-2">
            <Button variant="outline" disabled={result.isFetching} onClick={() => void result.refetch()}><RefreshCw className={`mr-2 size-4 ${result.isFetching ? "animate-spin" : ""}`} aria-hidden />Refresh</Button>
            <Can perm={uploadPermission}><Button asChild><Link to={kind === "SALES" ? "/outlet/sales/upload" : "/outlet/bardat/upload"}><Upload className="mr-2 size-4" aria-hidden />Upload JSON</Link></Button></Can>
        </div></div>
        <ViewFilters query={query} data={result.data} search={state.search} setSearch={state.setSearch} patch={state.patch} reset={state.reset} />
        {result.isError ? <div role="alert" className="rounded-md border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">Gagal membaca data outlet. Coba Refresh.</div> : result.isPending ? <ViewPending /> : result.data && <>
            <p className="text-sm text-muted-foreground" aria-live="polite">{result.isFetching ? "Memperbarui… · " : ""}{result.data.total} FG · Total quantity terfilter: <span className="font-bold text-foreground">{formatQuantity(result.data.filtered_total_quantity)}</span></p>
            {!result.data.has_data ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Belum ada upload untuk bulan dan tahun ini.</CardContent></Card> : result.data.total === 0 ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Tidak ada data sesuai filter.</CardContent></Card> : <DataTable tableId={`outlet-view-${kind}`} columns={columns} data={result.data.rows} page={query.page} pageSize={query.take} total={result.data.total} pageLength={[10, 25, 50, 100]} onPageChange={(page) => state.patch({ page })} onPageSizeChange={(take) => state.patch({ take })} getRowId={(row) => row.product_code} enableReorder={false} persistState={false} showFooter stickyFirstColumn />}
            <p className="text-xs text-muted-foreground">Footer menjumlahkan FG halaman ini. Sel kosong berarti tidak ada record; 0 berarti quantity nol.</p>
        </>}
    </div></Can>;
}
export function ViewPending() { return <p role="status" className="p-6 text-sm text-muted-foreground">Memuat data outlet…</p>; }
export function ViewRouteError({ reset }: { reset: () => void }) {
    const router = useRouter();
    const to = router.state.location.pathname.startsWith("/outlet/bardat") ? "/outlet/bardat" : "/outlet/sales";
    return <div role="alert" className="flex flex-col gap-3 rounded-md border border-destructive/25 p-4"><p className="text-sm text-destructive">Gagal membaca data outlet atau filter tidak valid.</p><Button variant="outline" onClick={() => { reset(); void router.invalidate(); }}>Coba lagi</Button><Button asChild variant="outline"><Link to={to} search={{ ...currentPeriod(), page: 1, take: 25 }}>Reset filter</Link></Button></div>;
}
