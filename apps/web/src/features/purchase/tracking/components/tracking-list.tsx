import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, CircleAlert, PackageSearch, RefreshCw, RotateCcw, Search } from "lucide-react";
import type { QueryPurchaseTrackingDTO, ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_HISTORY_STATUS,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PURCHASE_ORDER_CATEGORY_LABELS, purchaseOrderStatusLabel } from "@/features/purchase/po/po.labels";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { useTrackingList } from "../use.tracking";
import { trackingSearchForTab } from "../tracking-search";
import {
    TRACKING_MISSING_ETA_LABEL,
    TRACKING_TAB_LABELS,
    TRACKING_UNAVAILABLE_LABEL,
    trackingFollowUpLabel,
} from "../tracking.labels";

const ALL = "ALL";
const PILL = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap";

function FollowUpCell({ row }: { row: ResponsePurchaseTrackingRowDTO }) {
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

function emptyText(search: QueryPurchaseTrackingDTO): string {
    if (search.search) return "Tidak ada hasil untuk pencarian ini";
    if (search.category || search.status) return "Tidak ada PO yang cocok dengan filter";
    return search.tab === "active" ? "Belum ada PO aktif" : "Belum ada riwayat PO";
}

export type TrackingListProps = {
    search: QueryPurchaseTrackingDTO;
    onSearchChange: (next: QueryPurchaseTrackingDTO) => void;
};

/** List report of Pelacakan PO. The URL search is the only list state; every control reports the next search. */
export function TrackingList({ search, onSearchChange }: TrackingListProps) {
    const query = useTrackingList(search);
    const [input, setInput] = useState(search.search ?? "");
    const statuses = search.tab === "active" ? PURCHASE_TRACKING_ACTIVE_STATUS : PURCHASE_TRACKING_HISTORY_STATUS;
    const showFollowUp = search.tab === "active";
    const filtered = Boolean(search.search || search.category || search.status || input);

    const patch = (next: Partial<QueryPurchaseTrackingDTO>) => onSearchChange({ ...search, ...next });
    const submitSearch = () => patch({ search: input.trim() || undefined, page: 1 });
    const reset = () => {
        setInput("");
        onSearchChange({ tab: search.tab, page: 1, take: search.take });
    };

    const total = query.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / search.take));

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2.5 text-primary"><PackageSearch className="size-5" aria-hidden="true" /></div>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Pelacakan PO</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Pantau produksi, pengiriman, dan penerimaan PO yang sudah dipesan.</p>
                </div>
            </div>

            <Tabs value={search.tab} onValueChange={(tab) => onSearchChange(trackingSearchForTab(search, tab === "history" ? "history" : "active"))}>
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
                        value={input}
                        maxLength={100}
                        onChange={(event) => setInput(event.target.value)}
                        onKeyDown={(event) => { if (event.key === "Enter") submitSearch(); }}
                        className="h-9 bg-card text-xs sm:w-64"
                    />
                </div>
                <Select value={search.category ?? ALL} onValueChange={(value) => patch({ category: value === ALL ? undefined : PurchaseOrderCategory.find((item) => item === value), page: 1 })}>
                    <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card text-xs md:w-40"><SelectValue placeholder="Kategori" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua kategori</SelectItem>
                        {PurchaseOrderCategory.map((category) => <SelectItem key={category} value={category}>{PURCHASE_ORDER_CATEGORY_LABELS[category]}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Select value={search.status ?? ALL} onValueChange={(value) => patch({ status: statuses.find((item) => item === value), page: 1 })}>
                    <SelectTrigger aria-label="Status" className="h-9 w-full bg-card text-xs md:w-44"><SelectValue placeholder="Status" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua status</SelectItem>
                        {statuses.map((status) => <SelectItem key={status} value={status}>{purchaseOrderStatusLabel(status)}</SelectItem>)}
                    </SelectContent>
                </Select>
                <Button className="h-9 text-xs" onClick={submitSearch}><Search className="size-4" />Cari</Button>
                {filtered && <Button variant="outline" className="h-9 text-xs" onClick={reset}><RotateCcw className="size-4" />Reset</Button>}
            </div>

            <Card className="gap-0 py-0 shadow-none">
                <CardHeader className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-bold text-foreground">Daftar PO</h2>
                    {query.data && !query.isError && (
                        <span className="w-fit rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" aria-live="polite">
                            {total.toLocaleString("id-ID")} hasil
                        </span>
                    )}
                </CardHeader>
                <CardContent className="p-4">
                    {query.isError ? (
                        <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                            <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                            <div className="flex flex-col items-start gap-2">
                                <p className="text-sm font-bold">Daftar PO gagal dimuat</p>
                                <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch(); }}>
                                    <RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />Coba lagi
                                </Button>
                            </div>
                        </div>
                    ) : query.isPending ? (
                        <div role="status" aria-label="Memuat daftar PO" className="flex flex-col gap-2">
                            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Nomor PO</TableHead>
                                        <TableHead>Supplier</TableHead>
                                        <TableHead>Kategori</TableHead>
                                        <TableHead>Status PO</TableHead>
                                        <TableHead>Status Pembayaran</TableHead>
                                        {showFollowUp && <TableHead>Perlu Tindak Lanjut</TableHead>}
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {query.data.items.map((item) => (
                                        <TableRow key={item.slug}>
                                            <TableCell>
                                                <Link className="font-mono text-sm font-bold tabular-nums text-info hover:underline" to="/purchase/tracking/$poSlug" params={{ poSlug: item.slug }}>
                                                    {item.po_number ?? item.slug}
                                                </Link>
                                            </TableCell>
                                            <TableCell className="text-sm font-medium">{item.supplier.name}</TableCell>
                                            <TableCell className="text-sm">{PURCHASE_ORDER_CATEGORY_LABELS[item.category]}</TableCell>
                                            <TableCell>
                                                <div className="flex flex-col items-start gap-1">
                                                    <PurchaseOrderStatusBadge status={item.status} />
                                                    {!showFollowUp && !item.tracking_available && <span className="text-[11px] text-muted-foreground">{TRACKING_UNAVAILABLE_LABEL}</span>}
                                                </div>
                                            </TableCell>
                                            <TableCell><PurchaseOrderPaymentStatusBadge status={item.payment_status} /></TableCell>
                                            {showFollowUp && <TableCell><FollowUpCell row={item} /></TableCell>}
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            {query.data.total === 0 && (
                                <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">{emptyText(search)}</p>
                            )}
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-xs text-muted-foreground tabular-nums">Halaman {search.page} dari {totalPages}</span>
                                <div className="flex items-center gap-1.5">
                                    <Button variant="outline" size="sm" aria-label="Halaman sebelumnya" disabled={search.page <= 1} onClick={() => patch({ page: search.page - 1 })}><ChevronLeft className="size-4" /></Button>
                                    <Button variant="outline" size="sm" aria-label="Halaman berikutnya" disabled={search.page >= totalPages} onClick={() => patch({ page: search.page + 1 })}><ChevronRight className="size-4" /></Button>
                                </div>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
