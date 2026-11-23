import { useCallback, useMemo, useState } from "react";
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
import { TRACKING_DENIED_MESSAGE, isTerminalTrackingError } from "../tracking-errors";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { useTrackingDetail, useTrackingShipments } from "../use.tracking";
import type { TrackingChangeLabels } from "../tracking-change";
import { TRACKING_WRITE, useTrackingWriteAccess } from "../tracking-access";
import { TRACKING_UNAVAILABLE_LABEL } from "../tracking.labels";
import { TrackingChangesSection } from "./tracking-changes-section";
import { TrackingItemsTable } from "./tracking-items-table";
import { TrackingProductionDialog } from "./tracking-production-dialog";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentsSection } from "./tracking-shipments-section";
import { TrackingShipmentSheet } from "./tracking-shipment-sheet";

type BackToListProps = { listSearch: QueryPurchaseTrackingDTO };

/** "Kembali ke daftar": the list with the tab, filters and page that were validated when this PO was opened. */
function BackToList({ listSearch }: BackToListProps) {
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
    /** A temporary failure of the last refetch: the cached detail stays, with a retry. */
    refreshFailed: boolean;
    onRetry: () => void;
    /** The retry is running: the action stays disabled and one request serves every click. */
    retrying: boolean;
};

function TrackingDetailBody({ poSlug, detail, listSearch, reload, refreshFailed, onRetry, retrying }: DetailBodyProps) {
    // The item as it was when the dialog opened (the dialog keeps it as its base until it reloads) and the button that opened it.
    const [editing, setEditing] = useState<{ item: ResponsePurchaseTrackingItemDTO; opener: HTMLElement } | null>(null);
    const [shipmentEditor, setShipmentEditor] = useState<{ shipmentSlug?: string } | null>(null);
    const writable = useTrackingWriteAccess(detail.capabilities);
    const mode = detail.capabilities.mode;
    const openEditor = useCallback((item: ResponsePurchaseTrackingItemDTO, opener: HTMLElement) => setEditing({ item, opener }), []);
    // Names for the item and shipment slugs of the journal. The shipment list page 1 shares its cache with the section.
    const firstShipments = useTrackingShipments(poSlug, { page: 1, take: 10 });
    const shipmentRows = firstShipments.data?.items;
    const changeLabels = useMemo<TrackingChangeLabels>(
        () => ({
            items: Object.fromEntries(detail.items.map((item) => [item.slug, { label: item.rm.code ? `${item.rm.name} (${item.rm.code})` : item.rm.name, unit: item.unit }])),
            shipments: Object.fromEntries((shipmentRows ?? []).map((entry) => [entry.slug, entry.reference ?? entry.transport_method])),
            incomings: Object.fromEntries((shipmentRows ?? []).flatMap((entry) => (entry.qc_incoming ? [[entry.qc_incoming.slug, entry.qc_incoming.code]] : []))),
        }),
        [detail.items, shipmentRows],
    );

    const reloadItem = async (itemSlug: string): Promise<ResponsePurchaseTrackingItemDTO | null> => {
        const fresh = await reload();
        return fresh.items.find((item) => item.slug === itemSlug) ?? null;
    };

    return (
        <div className="flex w-full flex-col gap-5">
            <BackToList listSearch={listSearch} />

            {refreshFailed && <TrackingRefreshNotice onRetry={onRetry} disabled={retrying} />}

            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                    {/* The stable place where focus lands when the control that opened a dialog is gone. */}
                    <h1 tabIndex={-1} data-tracking-focus-fallback className="text-2xl font-bold tracking-tight text-foreground outline-none">{detail.po_number ?? detail.slug} · Pelacakan PO</h1>
                    {!writable && <p className="mt-1 text-sm text-muted-foreground">Hanya baca</p>}
                    {writable && mode === "CORRECTION" && <p className="mt-1 text-sm text-muted-foreground">PO sudah selesai. Perubahan membutuhkan alasan koreksi.</p>}
                </div>
                {mode === "EDIT" && writable && (
                    <Can perm={TRACKING_WRITE}>
                        <Button onClick={() => setShipmentEditor({})}><Plus className="size-4" />Tambah Pengiriman</Button>
                    </Can>
                )}
            </div>

            <dl className="grid gap-3 rounded-md border border-border bg-muted/40 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Supplier</dt><dd className="font-bold">{detail.supplier.name}</dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Kategori</dt><dd>{PURCHASE_ORDER_CATEGORY_LABELS[detail.category]}</dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Status PO</dt><dd><PurchaseOrderStatusBadge status={detail.status} /></dd></div>
                <div><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">Status Pembayaran</dt><dd><PurchaseOrderPaymentStatusBadge status={detail.payment_status} /></dd></div>
            </dl>

            {!detail.tracking_available && (
                <div role="note" className="flex items-start gap-3 rounded-md border border-info/25 bg-info/10 p-4 text-info">
                    <Info className="size-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-bold">{TRACKING_UNAVAILABLE_LABEL}</p>
                        <p className="mt-1 text-sm">PO ini belum memiliki catatan produksi atau pengiriman. Data PO dan penerimaan tetap ditampilkan.</p>
                    </div>
                </div>
            )}
            {!detail.shipment_data_available && (
                <div role="note" className="flex items-start gap-3 rounded-md border border-info/25 bg-info/10 p-4 text-info">
                    <Info className="size-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-bold">Data pengiriman tidak tersedia</p>
                        <p className="mt-1 text-sm">PO ini tidak memiliki catatan pengiriman. Data PO, penerimaan, dan progres produksi tetap ditampilkan.</p>
                    </div>
                </div>
            )}

            <section aria-label="Item PO" className="flex flex-col gap-3">
                <h2 className="text-sm font-bold text-foreground">Item PO</h2>
                <TrackingItemsTable detail={detail} writable={writable} onEditProduction={openEditor} />
            </section>

            <TrackingShipmentsSection poSlug={poSlug} listSearch={listSearch} canWrite={writable} category={detail.category} dataAvailable={detail.shipment_data_available} onOpenShipment={(slug) => setShipmentEditor(slug ? { shipmentSlug: slug } : {})} />
            <TrackingChangesSection poSlug={poSlug} labels={changeLabels} />

            {editing && (
                <TrackingProductionDialog
                    open
                    onOpenChange={(open) => { if (!open) setEditing(null); }}
                    poSlug={poSlug}
                    item={editing.item}
                    liveItem={detail.items.find((candidate) => candidate.slug === editing.item.slug) ?? null}
                    capabilities={detail.capabilities}
                    onReload={reloadItem}
                    restoreFocusTo={editing.opener}
                />
            )}
            {shipmentEditor && <TrackingShipmentSheet key={`${poSlug}:${shipmentEditor.shipmentSlug ?? "new"}`} poSlug={poSlug} shipmentSlug={shipmentEditor.shipmentSlug} listSearch={listSearch} open onOpenChange={(open) => { if (!open) setShipmentEditor(null); }} />}
        </div>
    );
}

export type TrackingDetailProps = { poSlug: string; listSearch: QueryPurchaseTrackingDTO };

export function TrackingDetail({ poSlug, listSearch }: TrackingDetailProps) {
    const query = useTrackingDetail(poSlug);

    // A 401, 403 or 404 ends access: the cached PO and every control leave the screen, whatever the cache still holds.
    // A temporary failure keeps the cached detail and an open form, with a retry notice.
    const terminal = query.isError && isTerminalTrackingError(query.error);
    if (terminal || query.data === undefined) {
        if (!terminal && !query.isError) return <div role="status" aria-label="Memuat detail PO" className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></div>;
        return (
            <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                <div className="flex flex-col items-start gap-2">
                    <p className="text-sm font-bold">{terminal ? TRACKING_DENIED_MESSAGE : "Detail PO gagal dimuat"}</p>
                    <div className="flex gap-2">
                        {!terminal && <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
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

    return (
        <TrackingDetailBody
            poSlug={poSlug}
            detail={query.data}
            listSearch={listSearch}
            reload={reload}
            refreshFailed={query.isError}
            onRetry={() => { void query.refetch({ cancelRefetch: false }); }}
            retrying={query.isFetching}
        />
    );
}
