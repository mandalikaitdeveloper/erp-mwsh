import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CircleAlert, Info, Plus, RefreshCw } from "lucide-react";
import type {
    QueryPurchaseTrackingDTO,
    ResponsePurchaseTrackingDetailDTO,
    ResponsePurchaseTrackingItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError } from "@/lib/api";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { useTrackingDetail } from "../use.tracking";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { TRACKING_UNAVAILABLE_LABEL } from "../tracking.labels";
import { TrackingChangesSection } from "./tracking-changes-section";
import { TrackingItemsTable } from "./tracking-items-table";
import { TrackingProductionDialog } from "./tracking-production-dialog";
import { TrackingShipmentsSection } from "./tracking-shipments-section";

/** "Kembali ke daftar": the list with the tab, filters and page that were validated when this PO was opened. */
function BackToList({ listSearch }: { listSearch: QueryPurchaseTrackingDTO }) {
    return (
        <Button asChild variant="ghost" size="sm" className="w-fit">
            <Link to="/purchase/tracking" search={listSearch}><ArrowLeft className="size-4" />Kembali ke daftar</Link>
        </Button>
    );
}

type DetailBodyProps = {
    poSlug: string;
    detail: ResponsePurchaseTrackingDetailDTO;
    listSearch: QueryPurchaseTrackingDTO;
    /** Refetches the detail. Rejects when the refetch fails. */
    reload: () => Promise<ResponsePurchaseTrackingDetailDTO>;
};

function TrackingDetailBody({ poSlug, detail, listSearch, reload }: DetailBodyProps) {
    // The item as it was when the dialog opened: the dialog keeps it as its base until it reloads.
    const [editing, setEditing] = useState<ResponsePurchaseTrackingItemDTO | null>(null);
    const writable = useTrackingWriteAccess(detail.capabilities);
    const mode = detail.capabilities.mode;

    const reloadItem = async (itemSlug: string): Promise<ResponsePurchaseTrackingItemDTO | null> => {
        const fresh = await reload();
        return fresh.items.find((item) => item.slug === itemSlug) ?? null;
    };

    return (
        <div className="flex w-full flex-col gap-5">
            <BackToList listSearch={listSearch} />

            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{detail.po_number ?? detail.slug} · Pelacakan PO</h1>
                    {!writable && <p className="mt-1 text-sm text-muted-foreground">Hanya baca</p>}
                    {writable && mode === "CORRECTION" && <p className="mt-1 text-sm text-muted-foreground">PO sudah selesai. Perubahan membutuhkan alasan koreksi.</p>}
                </div>
                {mode === "EDIT" && writable && (
                    <Can perm={TRACKING_WRITE}>
                        <Button asChild>
                            <Link to="/purchase/tracking/$poSlug/shipments/new" params={{ poSlug }} search={listSearch}><Plus className="size-4" />Tambah Pengiriman</Link>
                        </Button>
                    </Can>
                )}
            </div>

            <dl className="grid gap-3 rounded-md border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Supplier</dt><dd className="font-bold">{detail.supplier.name}</dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Kategori</dt><dd>{PURCHASE_ORDER_CATEGORY_LABELS[detail.category]}</dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Status PO</dt><dd><PurchaseOrderStatusBadge status={detail.status} /></dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Status Pembayaran</dt><dd><PurchaseOrderPaymentStatusBadge status={detail.payment_status} /></dd></div>
            </dl>

            {!detail.shipment_data_available && (
                <div role="note" className="flex items-start gap-3 rounded-md border border-info/25 bg-info/10 p-4 text-info">
                    <Info className="size-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-bold">{TRACKING_UNAVAILABLE_LABEL}</p>
                        <p className="mt-1 text-sm">Data pengiriman PO ini tidak tersedia. Data PO dan penerimaan tetap ditampilkan.</p>
                    </div>
                </div>
            )}

            <section aria-label="Item PO" className="flex flex-col gap-3">
                <h2 className="text-sm font-bold text-foreground">Item PO</h2>
                <TrackingItemsTable detail={detail} writable={writable} onEditProduction={setEditing} />
            </section>

            <TrackingShipmentsSection poSlug={poSlug} listSearch={listSearch} canWrite={writable} dataAvailable={detail.shipment_data_available} />
            <TrackingChangesSection poSlug={poSlug} />

            {editing && (
                <TrackingProductionDialog
                    open
                    onOpenChange={(open) => { if (!open) setEditing(null); }}
                    poSlug={poSlug}
                    item={editing}
                    capabilities={detail.capabilities}
                    onReload={reloadItem}
                />
            )}
        </div>
    );
}

export type TrackingDetailProps = { poSlug: string; listSearch: QueryPurchaseTrackingDTO };

export function TrackingDetail({ poSlug, listSearch }: TrackingDetailProps) {
    const query = useTrackingDetail(poSlug);

    // A failed refetch keeps the cached detail on screen, so an open form is never replaced by an error screen.
    if (query.data === undefined) {
        if (!query.isError) return <div role="status" aria-label="Memuat detail PO" className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></div>;
        const missing = query.error instanceof ApiClientError && (query.error.status === 404 || query.error.status === 403);
        return (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm font-bold">{missing ? "PO tidak ditemukan atau Anda tidak memiliki akses" : "Detail PO gagal dimuat"}</p>
                    <div className="flex gap-2">
                        {!missing && <Button variant="outline" size="sm" onClick={() => { void query.refetch(); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                        <Button asChild variant="outline" size="sm"><Link to="/purchase/tracking" search={listSearch}>Kembali ke daftar</Link></Button>
                    </div>
                </div>
            </div>
        );
    }

    const reload = async (): Promise<ResponsePurchaseTrackingDetailDTO> => {
        const result = await query.refetch({ throwOnError: true });
        if (result.data === undefined) throw new Error("Detail PO tidak tersedia");
        return result.data;
    };

    return <TrackingDetailBody poSlug={poSlug} detail={query.data} listSearch={listSearch} reload={reload} />;
}
