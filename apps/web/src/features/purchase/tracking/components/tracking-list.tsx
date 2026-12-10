import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleAlert, PackageSearch, RefreshCw, RotateCcw } from "lucide-react";
import type { QueryPurchaseTrackingDTO, ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_HISTORY_STATUS,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PURCHASE_ORDER_CATEGORY_LABELS, purchaseOrderStatusLabel } from "@/features/purchase/po/po.labels";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { formatNumber } from "@/lib/utils";
import { useTrackingList, useTrackingTableState } from "../use.tracking";
import { isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingPager } from "./tracking-pager";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import {
    TRACKING_MISSING_ETA_LABEL,
    TRACKING_TAB_LABELS,
    TRACKING_UNAVAILABLE_LABEL,
    trackingFollowUpLabel,
} from "../tracking.labels";

const ALL = "ALL";
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

type FollowUpCellProps = { row: ResponsePurchaseTrackingRowDTO };

/** Follow-up flags and the missing ETA, as the server reports them. The missing ETA is shown apart from the flags. */
function FollowUpCell({ row }: FollowUpCellProps) {
    if (row.follow_up.length === 0 && !row.missing_eta) return <span className="text-xs text-muted-foreground">Tidak ada</span>;
    return (
        <div className="flex flex-col items-start gap-1">
            {row.follow_up.map((flag) => (
                <span key={flag} className={`${PILL} border-warning/25 bg-warning/10 text-warning`}>
                    {trackingFollowUpLabel(flag, row.overdue_days)}
                </span>
            ))}
            {row.missing_eta && <span className={`${PILL} border-border bg-muted text-muted-foreground`}>{TRACKING_MISSING_ETA_LABEL}</span>}
        </div>
    );
}

const EMPTY_CELL = "-";

/** One line of the remark; a click opens the full text in a popover (BR23, DS-N04: no `title` tooltip). */
function RemarkCell({ row }: FollowUpCellProps) {
    const text = row.remark?.text ?? "";
    if (text === "") return <span className="text-sm text-muted-foreground">{EMPTY_CELL}</span>;
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="link" size="sm" aria-label={`Keterangan ${row.po_number ?? row.slug}`} className="block h-auto max-w-56 justify-start truncate p-0 text-left text-sm font-normal text-foreground">{text}</Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 whitespace-pre-wrap break-words text-sm">{text}</PopoverContent>
        </Popover>
    );
}

const dateCell = (date: Date | null | undefined): string => (date ? formatTrackingDate(date) : EMPTY_CELL);

function emptyText(search: QueryPurchaseTrackingDTO): string {
    if (search.search) return "Tidak ada hasil untuk pencarian ini";
    if (search.category || search.status) return "Tidak ada PO yang cocok dengan filter";
    return search.tab === "active" ? "Belum ada PO aktif" : "Belum ada riwayat PO";
}

/** List report of PO Tracking. The URL search is the only list state; `useTrackingTableState` reads and writes it. */
export function TrackingList() {
    usePageTitle("PO Tracking");
    const table = useTrackingTableState();
    const search = table.query;
    const query = useTrackingList(search);
    // A 401, 403 or 404 hides the cached rows; a temporary failure keeps them and suppresses the count.
    const terminal = query.isError && isTerminalTrackingError(query.error);
    const statuses = search.tab === "active" ? PURCHASE_TRACKING_ACTIVE_STATUS : PURCHASE_TRACKING_HISTORY_STATUS;
    const showFollowUp = search.tab === "active";
    const filtered = Boolean(search.search || search.category || search.status || table.search);

    const total = query.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / search.take));

    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingRowDTO>[]>(
        () => [
            {
                id: "po_number",
                header: "Nomor PO",
                cell: ({ row }) => (
                    <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: row.original.slug }} search={search}>
                        {row.original.po_number ?? row.original.slug}
                    </Link>
                ),
            },
            { id: "supplier", header: "Supplier", cell: ({ row }) => <span className="text-sm font-medium">{row.original.supplier.name}</span> },
            { id: "category", header: "Kategori", cell: ({ row }) => <span className="text-sm">{PURCHASE_ORDER_CATEGORY_LABELS[row.original.category]}</span> },
            {
                id: "status",
                header: "Status PO",
                cell: ({ row }) => (
                    <div className="flex flex-col items-start gap-1">
                        <PurchaseOrderStatusBadge status={row.original.status} />
                        {!showFollowUp && !row.original.tracking_available && <span className="text-[11px] text-muted-foreground">{TRACKING_UNAVAILABLE_LABEL}</span>}
                    </div>
                ),
            },
            { id: "payment", header: "Status Pembayaran", cell: ({ row }) => <PurchaseOrderPaymentStatusBadge status={row.original.payment_status} /> },
            { id: "eta", header: "ETA", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.eta_date)}</span> },
            { id: "ata", header: "ATA", cell: ({ row }) => <span className="text-sm tabular-nums">{dateCell(row.original.ata_date)}</span> },
            { id: "remark", header: "Keterangan", cell: ({ row }) => <RemarkCell row={row.original} /> },
            ...(showFollowUp ? [{ id: "follow_up", header: "Perlu Tindak Lanjut", cell: ({ row }: { row: { original: ResponsePurchaseTrackingRowDTO } }) => <FollowUpCell row={row.original} /> }] : []),
        ],
        [search, showFollowUp],
    );

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><PackageSearch className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">PO Tracking</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau produksi, pengiriman, dan penerimaan PO yang sudah dipesan.</p>
                </div>
            </div>

            <Tabs value={search.tab} onValueChange={(tab) => table.setTab(tab === "history" ? "history" : "active")}>
                <TabsList>
                    <TabsTrigger value="active">{TRACKING_TAB_LABELS.active}</TabsTrigger>
                    <TabsTrigger value="history">{TRACKING_TAB_LABELS.history}</TabsTrigger>
                </TabsList>
            </Tabs>

            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="tracking-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">Cari nomor PO</label>
                    <Input
                        id="tracking-search"
                        placeholder="Cari nomor PO…"
                        value={table.search}
                        maxLength={100}
                        onChange={(event) => table.setSearch(event.target.value)}
                        className="h-9 bg-card text-xs sm:w-64"
                    />
                </div>
                <Select value={search.category ?? ALL} onValueChange={(value) => table.patch({ category: value === ALL ? undefined : PurchaseOrderCategory.find((item) => item === value) })}>
                    <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card text-xs md:w-40"><SelectValue placeholder="Kategori" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua kategori</SelectItem>
                        {PurchaseOrderCategory.map((category) => <SelectItem key={category} value={category}>{PURCHASE_ORDER_CATEGORY_LABELS[category]}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={search.status ?? ALL} onValueChange={(value) => table.patch({ status: statuses.find((item) => item === value) })}>
                    <SelectTrigger aria-label="Status" className="h-9 w-full bg-card text-xs md:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua status</SelectItem>
                        {statuses.map((status) => <SelectItem key={status} value={status}>{purchaseOrderStatusLabel(status)}</SelectItem>)}
                    </SelectContent>
                </Select>
                {filtered && <Button variant="outline" className="h-9 text-xs" onClick={table.reset}><RotateCcw className="size-4" />Reset</Button>}
            </div>

            <Card className="gap-0 py-0 shadow-none">
                <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-bold text-foreground">Daftar PO</h2>
                    {/* No count while the cached answer is unconfirmed; the pager below still uses the server total. */}
                    {query.data && !query.isError && !terminal && !query.uncertain && (
                        <span className="w-fit rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" aria-live="polite">
                            {formatNumber(total)} hasil
                        </span>
                    )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3 p-4">
                    {query.isError && !terminal && query.data !== undefined && <TrackingRefreshNotice disabled={query.isFetching} onRetry={() => { void query.refetch({ cancelRefetch: false }); }} />}
                    {terminal || (query.isError && query.data === undefined) ? (
                        <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                            <div className="flex flex-col items-start gap-2">
                                <p className="text-sm font-bold">{terminal ? "Daftar PO tidak tersedia: akses dicabut atau sesi berakhir" : "Daftar PO gagal dimuat"}</p>
                                {!terminal && (
                                    <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}>
                                        <RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />Coba lagi
                                    </Button>
                                )}
                            </div>
                        </div>
                    ) : query.data === undefined ? (
                        <div role="status" aria-label="Memuat daftar PO" className="flex flex-col gap-2">
                            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            {query.data.items.length > 0 && <TrackingDataTable tableId="purchase-tracking-list" columns={columns} data={query.data.items} getRowId={(row) => row.slug} />}
                            {query.data.total === 0 && search.page <= totalPages && (
                                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">{emptyText(search)}</p>
                            )}
                            {query.data.items.length === 0 && search.page > totalPages && (
                                <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-muted/50 p-4">
                                    <p className="text-sm text-muted-foreground">Halaman {search.page} di luar rentang hasil. Hasil tersedia sampai halaman {totalPages}.</p>
                                    <Button variant="outline" size="sm" onClick={() => table.setPage(1)}>Ke halaman 1</Button>
                                </div>
                            )}
                            <TrackingPager page={search.page} totalPages={totalPages} onPageChange={table.setPage} previousLabel="Halaman sebelumnya" nextLabel="Halaman berikutnya" />
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
