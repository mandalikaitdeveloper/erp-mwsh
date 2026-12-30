import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CircleAlert, Info, RefreshCw } from "lucide-react";
import type {
    ResponsePurchaseTrackingDetailDTO,
    ResponsePurchaseTrackingBatchDTO,
    ResponsePurchaseTrackingItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { PoDetailNavigation } from "@/features/purchase/po/components/po-detail-navigation";
import { ObjectPageBackLink, type ObjectPageHeaderProps, ObjectPageHeader, ObjectPageSection } from "@/components/layout/object-page";
import { TRACKING_DENIED_MESSAGE, isTerminalTrackingError } from "../tracking-errors";
import { formatTrackingDate } from "../tracking-format";
import { trackingItemLabel } from "../tracking-item-display";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { PurchaseOrderPaymentStatusBadge } from "@/features/purchase/po/components/po-payment-status-badge";
import { PurchaseOrderStatusBadge } from "@/features/purchase/po/components/po-status-badge";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { trackingPoReadKeys } from "../tracking.queries";
import { useTrackingAuthScope, useTrackingScopeCleanup } from "../tracking-scope";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useTrackingDetail, useTrackingShipments, type TrackingShipmentAttemptSlot, type TrackingShipmentCommand, type TrackingShipmentCommandAttempt, type TrackingShipmentTarget, trackingShipmentIdentity } from "../use.tracking";
import type { TrackingChangeLabels } from "../tracking-change";
import { useTrackingDocumentAccess, useTrackingWriteAccess } from "../tracking-access";
import { canShipItem } from "../tracking-form.schema";
import { TRACKING_UNAVAILABLE_LABEL } from "../tracking.labels";
import type { TrackingDeliverySearch, TrackingListSearch } from "../tracking-search";
import { TrackingChangesSection } from "./tracking-changes-section";
import { TrackingItemList } from "./tracking-item-list";
import { TrackingTotalsTiles } from "./tracking-totals-tiles";
import { TrackingBatchDialog } from "./tracking-batch-dialog";
import { TrackingRemarkDialog } from "./tracking-remark-dialog";
import { TrackingRemarkSection } from "./tracking-remark-section";
import { TrackingRefreshNotice } from "./tracking-refresh-notice";
import { TrackingShipmentsSection } from "./tracking-shipments-section";
import { TrackingShipmentSheet } from "./tracking-shipment-sheet";
import { TrackingEtaSection } from "./tracking-eta-section";
import { TrackingDeliveryQcSection } from "./tracking-delivery-qc-section";
import { TrackingIndicatorBadges, TrackingStatusPill } from "./tracking-status-pills";

/** A send that is running or lost its answer is not certain; a confirmed first-send failure no sheet has shown yet is. */
const pendingShipmentNoticeTitle = (attempt: TrackingShipmentCommandAttempt): string =>
    attempt.phase === "failed"
        ? "Penyimpanan pengiriman ditolak. Buka form untuk melihat alasannya."
        : "Status penyimpanan pengiriman belum pasti.";

export type TrackingDetailView = "production" | "delivery";

type BackToListProps = {
    view: TrackingDetailView;
    /** The PO Tracking list search of the visit. */
    listSearch: TrackingListSearch;
    /** The PO Delivery list search of the visit. */
    deliverySearch: TrackingDeliverySearch;
    status: ResponsePurchaseTrackingDetailDTO["status"];
};

const ACTIVE_PO_STATUSES: readonly ResponsePurchaseTrackingDetailDTO["status"][] = ["ORDERED", "PARTIALLY_RECEIVED"];

/**
 * "Kembali ke daftar": the list of the page, with the tab and filters that were validated when this PO was opened. A
 * direct entry to PO Tracking (no tab in the URL) returns to the tab `Produksi` for an active PO and to `Riwayat`
 * otherwise (ui.md → Screen flow S3). PO Delivery returns to its own list.
 */
function BackToList({ view, listSearch, deliverySearch, status }: BackToListProps) {
    if (view === "delivery") return <Link to="/purchase/delivery" search={deliverySearch}><ObjectPageBackLink>Kembali ke Daftar</ObjectPageBackLink></Link>;
    const search: TrackingListSearch = listSearch.tab === undefined ? { ...listSearch, tab: ACTIVE_PO_STATUSES.includes(status) ? "production" : "history" } : listSearch;
    return (
        <Link to="/purchase/tracking" search={search} className="inline-flex size-11 shrink-0 items-center justify-center text-primary lg:h-9 lg:w-7">
            <ArrowLeft className="size-5" aria-hidden="true" />
            <span className="sr-only">Kembali ke Daftar</span>
        </Link>
    );
}

function TrackingHeader({ backLink, title, titleProps, statuses, subtitle, note, sections = [], navigationLabel, summary }: ObjectPageHeaderProps & { summary?: ReactNode }) {
    return (
        <PoDetailNavigation
            navigationLabel={navigationLabel}
            sections={sections}
            summary={summary}
            identity={
                <>
                    {backLink}
                    <h1 {...titleProps} className="min-w-0 text-lg font-semibold tracking-tight outline-none [overflow-wrap:anywhere] md:text-xl xl:text-2xl">{title}</h1>
                    <div className="flex flex-wrap items-center gap-1.5 max-md:gap-1 max-md:[&_span.rounded-full]:px-1.5 [&_span.rounded-full]:text-xs [&_span.rounded-full]:font-medium [&_span.rounded-full]:normal-case [&_span.rounded-full]:tracking-normal">
                        {statuses}
                    </div>
                    <p className="w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</p>
                    {note}
                </>
            }
        />
    );
}

type DetailBodyProps = {
    view: TrackingDetailView;
    poSlug: string;
    detail: ResponsePurchaseTrackingDetailDTO;
    listSearch: TrackingListSearch;
    deliverySearch: TrackingDeliverySearch;
    /** PO Delivery only: the item of the `PO Delivery` button. Its shipment form opens once, when the user may ship it. */
    itemSlug: string | undefined;
    /** Refetches the detail. Rejects when the refetch fails. */
    reload: () => Promise<ResponsePurchaseTrackingDetailDTO>;
    /** A temporary failure of the last refetch: the cached detail stays, with a retry. */
    refreshFailed: boolean;
    onRetry: () => void;
    /** The retry is running: the action stays disabled and one request serves every click. */
    retrying: boolean;
    shipmentEditor: TrackingShipmentTarget | null;
    onShipmentEditorChange: (target: TrackingShipmentTarget | null) => void;
    /** Closes this editor only; a late close of an editor that was replaced meanwhile changes nothing. */
    onShipmentEditorClose: (editor: TrackingShipmentTarget) => void;
    /** The attempt slot of this page and what it holds now. */
    slot: TrackingShipmentAttemptSlot;
    pendingShipment: TrackingShipmentCommandAttempt | null;
    onShipmentRefreshResult: (target: { shipmentSlug?: string }, fresh: boolean) => void;
    savedRefreshFailed: boolean;
    savedRefreshRetrying: boolean;
    onRetrySavedRefresh: () => void;
};

function TrackingDetailBody({ view, poSlug, detail, listSearch, deliverySearch, itemSlug, reload, refreshFailed, onRetry, retrying, shipmentEditor, onShipmentEditorChange, onShipmentEditorClose, slot, pendingShipment, onShipmentRefreshResult, savedRefreshFailed, savedRefreshRetrying, onRetrySavedRefresh }: DetailBodyProps) {
    // The item as it was when the dialog opened (the dialog keeps it as its base until it reloads) and the button that opened it.
    const [editing, setEditing] = useState<{ item: ResponsePurchaseTrackingItemDTO; batch: ResponsePurchaseTrackingBatchDTO | null; opener: HTMLElement } | null>(null);
    const [remarkOpen, setRemarkOpen] = useState(false);
    const writable = useTrackingWriteAccess(detail.capabilities);
    // BR36: a shipment is saved with a document, so `Kirim` needs the document keys too. Without them the sheet could never save.
    const { canSend } = useTrackingDocumentAccess(detail.category);
    const mode = detail.capabilities.mode;
    // PU4: a server that sends no QC quantity and no follow-up count (H06, an older deployment) has nothing to show here.
    const showDeliveryQc = view === "production" && (detail.pending_reject_followup_count !== undefined || detail.items.some((item) => item.qc !== undefined));
    const openEditor = useCallback((item: ResponsePurchaseTrackingItemDTO, batch: ResponsePurchaseTrackingBatchDTO | null, opener: HTMLElement) => setEditing({ item, batch, opener }), []);
    // BR38: `Kirim` opens a new shipment sheet for one item. A stable callback keeps the table columns, and the button, in place.
    const openShipment = useCallback((item: ResponsePurchaseTrackingItemDTO) => onShipmentEditorChange({ itemSlug: item.slug }), [onShipmentEditorChange]);
    // Names for the item and shipment slugs of the journal. The shipment list page 1 shares its cache with the section.
    const firstShipments = useTrackingShipments(poSlug, { page: 1, take: 10 });
    const shipmentRows = firstShipments.data?.items;
    const changeLabels = useMemo<TrackingChangeLabels>(
        () => ({
            items: Object.fromEntries(detail.items.map((item) => [item.slug, { label: trackingItemLabel(item), unit: item.unit }])),
            shipments: Object.fromEntries((shipmentRows ?? []).map((entry) => [entry.slug, entry.reference ?? entry.transport_method])),
            incomings: Object.fromEntries((shipmentRows ?? []).flatMap((entry) => (entry.qc_incoming ? [[entry.qc_incoming.slug, entry.qc_incoming.code]] : []))),
        }),
        [detail.items, shipmentRows],
    );

    // PO Delivery, from the `PO Delivery` button of an item: the form of that item opens once, when the user may ship it.
    const itemOpened = useRef(false);
    useEffect(() => {
        if (view !== "delivery" || itemSlug === undefined || itemOpened.current) return;
        itemOpened.current = true;
        const item = detail.items.find((candidate) => candidate.slug === itemSlug);
        if (item && writable && canSend && mode === "EDIT" && canShipItem(item) && pendingShipment === null) onShipmentEditorChange({ itemSlug });
    }, [view, itemSlug, detail.items, writable, canSend, mode, pendingShipment, onShipmentEditorChange]);

    // The attempt belongs to one target. The sheet of another shipment cannot save while it exists.
    const attemptOpen = pendingShipment !== null && shipmentEditor !== null && pendingShipment.target.shipmentSlug === shipmentEditor.shipmentSlug;

    const reloadItem = async (itemSlug: string): Promise<ResponsePurchaseTrackingItemDTO | null> => {
        const fresh = await reload();
        return fresh.items.find((item) => item.slug === itemSlug) ?? null;
    };

    const Header = view === "production" ? TrackingHeader : ObjectPageHeader;
    return (
        <div className={view === "production" ? "flex w-full min-w-0 flex-col gap-4 [overflow-anchor:none] [&>section]:min-w-0" : "flex w-full flex-col gap-5"}>
            {refreshFailed && !savedRefreshFailed && <TrackingRefreshNotice onRetry={onRetry} disabled={retrying} />}
            {view === "delivery" && pendingShipment && shipmentEditor === null && <MutationOutcomeNotice title={pendingShipmentNoticeTitle(pendingShipment)} actionLabel="Buka Form" onAction={() => onShipmentEditorChange({ ...pendingShipment.target })} />}

            <Header
                backLink={<BackToList view={view} listSearch={listSearch} deliverySearch={deliverySearch} status={detail.status} />}
                title={detail.po_number ?? detail.slug}
                titleProps={{ tabIndex: -1, "data-tracking-focus-fallback": true }}
                titleClassName="outline-none"
                summary={view === "production" && detail.items.length > 0 && <TrackingTotalsTiles items={detail.items} compact />}
                statuses={<><PurchaseOrderStatusBadge status={detail.status} /><PurchaseOrderPaymentStatusBadge status={detail.payment_status} /><TrackingStatusPill status={detail.tracking_status} /><TrackingIndicatorBadges indicators={detail.indicators} overdueDays={detail.overdue_days} /></>}
                subtitle={<>
                    <span className="font-bold text-foreground">{detail.supplier.name}</span>
                    <span className={view === "production" ? "group-data-[compact=true]/detail:hidden" : undefined}>
                        {" · "}<span>{PURCHASE_ORDER_CATEGORY_LABELS[detail.category]}</span>{" · "}<span>{formatTrackingDate(detail.po_date)}</span>
                    </span>
                </>}
                note={!writable ? <p className="text-xs text-muted-foreground">Hanya baca</p> : mode === "CORRECTION" ? <p className="text-xs text-muted-foreground">PO sudah selesai. Perubahan membutuhkan catatan koreksi.</p> : undefined}
                sections={view === "delivery"
                    ? [{ id: "tracking-items", label: "Item PO" }, { id: "tracking-shipments", label: "Pengiriman" }, { id: "tracking-changes", label: "Riwayat Perubahan" }]
                    : [{ id: "tracking-items", label: "Item PO" }, ...(detail.eta === undefined ? [] : [{ id: "tracking-eta", label: "ETA" }]), ...(showDeliveryQc ? [{ id: "tracking-delivery-qc", label: "Pengiriman dan QC" }] : []), { id: "tracking-remark", label: "Keterangan" }, { id: "tracking-changes", label: "Riwayat Perubahan" }]}
                navigationLabel={view === "delivery" ? "Bagian PO Delivery" : "Bagian PO Tracking"}
            />

            {!detail.tracking_available && (
                <div role="note" className="flex items-start gap-3 rounded-md border border-info/25 bg-info/10 p-4 text-info">
                    <Info className="size-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-bold">{TRACKING_UNAVAILABLE_LABEL}</p>
                        <p className="mt-1 text-sm">PO ini belum memiliki catatan produksi atau pengiriman. Data PO dan penerimaan tetap ditampilkan.</p>
                    </div>
                </div>
            )}
            {view === "delivery" && !detail.shipment_data_available && (
                <div role="note" className="flex items-start gap-3 rounded-md border border-info/25 bg-info/10 p-4 text-info">
                    <Info className="size-5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="text-sm font-bold">Data pengiriman tidak tersedia</p>
                        <p className="mt-1 text-sm">PO ini tidak memiliki catatan pengiriman. Data PO, penerimaan, dan progres produksi tetap ditampilkan.</p>
                    </div>
                </div>
            )}

            {view === "delivery" && <TrackingTotalsTiles items={detail.items} />}

            <ObjectPageSection id="tracking-items" label="Item PO">
                <TrackingItemList
                    detail={detail}
                    view={view}
                    writable={writable}
                    canShip={canSend}
                    onEditBatch={view === "production" ? openEditor : undefined}
                    onReload={view === "production" ? reload : undefined}
                    onShip={view === "delivery" && pendingShipment === null && canSend ? openShipment : undefined}
                />
            </ObjectPageSection>

            {view === "production" && detail.eta !== undefined && (
                <ObjectPageSection id="tracking-eta" label="ETA">
                    <TrackingEtaSection poSlug={poSlug} poNumber={detail.po_number ?? detail.slug} status={detail.status} eta={detail.eta} onReload={async () => (await reload()).eta ?? null} />
                </ObjectPageSection>
            )}

            {showDeliveryQc && (
                <ObjectPageSection id="tracking-delivery-qc" label="Pengiriman dan QC">
                    <TrackingDeliveryQcSection poSlug={poSlug} items={detail.items} totals={detail.totals} pendingRejectFollowupCount={detail.pending_reject_followup_count ?? 0} />
                </ObjectPageSection>
            )}

            {view === "production" && <ObjectPageSection id="tracking-remark" label="Keterangan"><TrackingRemarkSection remark={detail.remark ?? null} canEdit={writable} onEdit={() => setRemarkOpen(true)} /></ObjectPageSection>}

            {view === "delivery" && <ObjectPageSection id="tracking-shipments" label="Pengiriman"><TrackingShipmentsSection poSlug={poSlug} canWrite={writable && pendingShipment === null} dataAvailable={detail.shipment_data_available} onOpenShipment={(slug) => onShipmentEditorChange(slug ? { shipmentSlug: slug } : {})} savedRefreshFailed={savedRefreshFailed} savedRefreshRetrying={savedRefreshRetrying} onRetrySavedRefresh={onRetrySavedRefresh} /></ObjectPageSection>}
            <ObjectPageSection id="tracking-changes" label="Riwayat Perubahan"><TrackingChangesSection compact={view === "production"} poSlug={poSlug} labels={changeLabels} /></ObjectPageSection>

            {view === "production" && editing && (
                <TrackingBatchDialog
                    open
                    onOpenChange={(open) => { if (!open) setEditing(null); }}
                    poSlug={poSlug}
                    item={editing.item}
                    batch={editing.batch}
                    liveItem={detail.items.find((candidate) => candidate.slug === editing.item.slug) ?? null}
                    capabilities={detail.capabilities}
                    onReload={reloadItem}
                    restoreFocusTo={editing.opener}
                />
            )}
            {view === "production" && remarkOpen && <TrackingRemarkDialog open onOpenChange={setRemarkOpen} poSlug={poSlug} remark={detail.remark ?? null} capabilities={detail.capabilities} onReload={async () => (await reload()).remark ?? null} />}
            {view === "delivery" && shipmentEditor && <TrackingShipmentSheet key={`${poSlug}:${shipmentEditor.shipmentSlug ?? "new"}`} poSlug={poSlug} shipmentSlug={shipmentEditor.shipmentSlug} prefillItemSlug={shipmentEditor.itemSlug} open slot={slot} otherAttemptPending={pendingShipment !== null && !attemptOpen} onRefreshResult={(fresh) => onShipmentRefreshResult(shipmentEditor, fresh)} onOpenChange={(open) => { if (!open) onShipmentEditorClose(shipmentEditor); }} />}
        </div>
    );
}

const NO_DELIVERY_SEARCH: TrackingDeliverySearch = { tab: "in_transit" };

export type TrackingDetailProps = {
    /** `production` (default) is PO Tracking: production and remark. `delivery` is PO Delivery: shipments. */
    view?: TrackingDetailView;
    poSlug: string;
    listSearch?: TrackingListSearch;
    deliverySearch?: TrackingDeliverySearch;
    /** PO Delivery only: the item whose shipment form opens. */
    itemSlug?: string;
};

export function TrackingDetail({ view = "production", poSlug, listSearch = {}, deliverySearch = NO_DELIVERY_SEARCH, itemSlug }: TrackingDetailProps) {
    usePageTitle(view === "delivery" ? "PO Delivery" : "PO Tracking");
    const query = useTrackingDetail(poSlug);
    const scope = useTrackingAuthScope();
    const queryClient = useQueryClient();
    const [shipmentEditor, setShipmentEditor] = useState<TrackingShipmentTarget | null>(null);
    // One slot for the PO: the page holds the shipment command from the moment its send starts, in React state only.
    const slot = useCommandAttemptSlot<TrackingShipmentCommand, string, TrackingShipmentTarget>();
    const attempt = slot.attempt;
    const [savedRefresh, setSavedRefresh] = useState<{ identity: string; target: TrackingShipmentTarget } | null>(null);
    const [savedRefreshRetrying, setSavedRefreshRetrying] = useState(false);
    const attemptIdentity = attempt ? trackingShipmentIdentity(scope, poSlug, attempt.target.shipmentSlug) : null;
    const activePendingShipment = attempt && attempt.identity === attemptIdentity && attempt.payload.variables.poSlug === poSlug ? attempt : null;
    const savedIdentity = savedRefresh ? trackingShipmentIdentity(scope, poSlug, savedRefresh.target.shipmentSlug) : null;
    const savedRefreshFailed = savedRefresh !== null && savedRefresh.identity === savedIdentity;

    // An attempt of another identity or PO is dropped by its key: a change of identity ends the command of the old one.
    useEffect(() => {
        if (attempt && (attempt.identity !== trackingShipmentIdentity(scope, poSlug, attempt.target.shipmentSlug) || attempt.payload.variables.poSlug !== poSlug)) {
            slot.release(attempt.key);
            setShipmentEditor(null);
        }
        if (savedRefresh && savedRefresh.identity !== trackingShipmentIdentity(scope, poSlug, savedRefresh.target.shipmentSlug)) setSavedRefresh(null);
    }, [poSlug, scope, attempt, savedRefresh, slot.release]);

    // A late close (the end of a send whose sheet is gone) closes only the editor it belongs to.
    const closeShipmentEditor = useCallback((editor: TrackingShipmentTarget) => setShipmentEditor((current) => (current === editor ? null : current)), []);

    const onShipmentRefreshResult = (target: TrackingShipmentTarget, fresh: boolean) => {
        if (fresh) { setSavedRefresh(null); return; }
        setSavedRefresh({ identity: trackingShipmentIdentity(scope, poSlug, target.shipmentSlug), target });
    };

    // Only the PO reads that are on screen are refreshed. A disabled read (the empty key of a new shipment) is not one.
    const retrySavedRefresh = async () => {
        if (savedRefresh === null || savedRefreshRetrying) return;
        setSavedRefreshRetrying(true);
        try {
            const keys = trackingPoReadKeys(queryClient, scope, poSlug, ["detail", "shipments", "changes"], "active");
            if (await refetchQueryTargetsFresh(queryClient, keys, "active") && keys.length > 0) setSavedRefresh(null);
        } finally {
            setSavedRefreshRetrying(false);
        }
    };

    // A 401, 403 or 404 ends access: the cached PO and every control leave the screen, whatever the cache still holds.
    // A temporary failure keeps the cached detail and an open form, with a retry notice.
    const terminal = query.isError && isTerminalTrackingError(query.error);
    useEffect(() => {
        if (terminal) setShipmentEditor(null);
    }, [terminal]);
    if (terminal || query.data === undefined) {
        if (!terminal && !query.isError) return <div role="status" aria-label="Memuat detail PO" className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></div>;
        return (
            <div className="flex flex-col gap-3">
                <div role="alert" className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-4 text-destructive">
                    <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-start gap-2">
                        <p className="text-sm font-bold">{terminal ? TRACKING_DENIED_MESSAGE : "Detail PO gagal dimuat"}</p>
                        <div className="flex gap-2">
                            {!terminal && <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => { void query.refetch({ cancelRefetch: false }); }}><RefreshCw className="size-4" />Coba lagi</Button>}
                            <Button asChild variant="outline" size="sm">
                                {view === "delivery"
                                    ? <Link to="/purchase/delivery" search={deliverySearch}>Kembali ke daftar</Link>
                                    : <Link to="/purchase/tracking" search={listSearch}>Kembali ke daftar</Link>}
                            </Button>
                        </div>
                    </div>
                </div>
                {terminal && activePendingShipment && <MutationOutcomeNotice title={pendingShipmentNoticeTitle(activePendingShipment)} actionLabel="Periksa Akses" onAction={() => { void query.refetch({ cancelRefetch: false }); }} disabled={query.isFetching} />}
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
            view={view}
            poSlug={poSlug}
            detail={query.data}
            listSearch={listSearch}
            deliverySearch={deliverySearch}
            itemSlug={itemSlug}
            reload={reload}
            refreshFailed={query.isError}
            onRetry={() => { void query.refetch({ cancelRefetch: false }); }}
            retrying={query.isFetching}
            shipmentEditor={shipmentEditor}
            onShipmentEditorChange={setShipmentEditor}
            onShipmentEditorClose={closeShipmentEditor}
            slot={slot}
            pendingShipment={activePendingShipment}
            onShipmentRefreshResult={onShipmentRefreshResult}
            savedRefreshFailed={savedRefreshFailed}
            savedRefreshRetrying={savedRefreshRetrying}
            onRetrySavedRefresh={() => { void retrySavedRefresh(); }}
        />
    );
}

/** PO Delivery detail: it lives outside the tracking URLs, so it drops the cached tracking rows of an earlier scope itself. */
export function DeliveryDetail({ poSlug, deliverySearch, itemSlug }: { poSlug: string; deliverySearch: TrackingDeliverySearch; itemSlug: string | undefined }) {
    useTrackingScopeCleanup();
    return <TrackingDetail view="delivery" poSlug={poSlug} deliverySearch={deliverySearch} itemSlug={itemSlug} />;
}
