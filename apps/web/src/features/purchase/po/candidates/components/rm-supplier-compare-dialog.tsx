import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { AlertTriangle, GitCompareArrows } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { usePermissions } from "@/features/auth/use.permissions";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import { ActivePoNote } from "./active-po-note";
import { CandidateRefreshAlert } from "./candidate-refresh-alert";
import { addToDraftErrorMessage, isAllocationConflict, isLegacyClosed } from "../candidates.errors";
import { errorAtom } from "@/shared/store";
import type { PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO, SupplierCurrencyDTO } from "@erp/shared";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatCurrencyAmount, formatExchangeRate, formatIdr, formatQuantity, formatUnitPrice } from "@/lib/utils";
import {
    useActionAddRmCandidateToPo,
    useRmCandidateSuppliers,
    useSupplierReadDenials,
    type AddToPoCommand,
} from "../use.candidates";
import { AddToPoNotice, useNotifyAdded } from "./add-to-po-outcome";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import type {
    ResponsePurchaseRmCandidateBucketDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateLockedRateDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { candidatesNeedLiveRate, formatCandidateUnitPrice, lockStatusLabel, rateForRow, resolveRate } from "../candidates.totals";
import { candidateUnitName } from "../candidates.source";
import { CandidateWorkOrderPanel } from "./candidate-work-order-panel";
import { CandidateRateInputs, MergeDraftNote, useCandidateRates, type CandidateRowRateChoice, type TypedCandidateRate } from "./candidate-rate-input";

export type RmSupplierCompareDialogProps = {
    scope?: PurchaseOrderCategoryDTO;
    itemId: string | null;
    /** SKU shown in the delete-correction dialog of the panel. */
    itemSku?: string | undefined;
    defaultQty: number;
    workOrderId?: number;
    workOrderVersion?: number;
    workOrderStatus?: "DRAFT" | "APPROVED";
    workOrderQuantity?: number;
    /** Work Order quantity not yet on a non-cancelled PO; the most add-to-draft accepts (audit #5). */
    remainingQty?: number;
    /** Active PO of this month that already holds the RM (BR-1); the rest must go into it. */
    activePo?: ResponsePurchaseRmCandidateBucketDTO["active_po"];
    correction?: ResponsePurchaseRmCandidateCorrectionDTO;
    /** False for a Prodev bucket: it has no candidate correction (BR21). */
    canCorrect?: boolean;
    /** "General" or "Prodev · …", set only when the RM has a Prodev bucket (BR11). */
    sourceLabel?: string | null;
    uom?: string | null;
    month?: number;
    year?: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onAdded?: (po: ResponsePurchaseOrderDTO) => void; // the persisted draft, to open it
    canDraft?: boolean; // the draft capability of the category; when set it replaces the `createPerm` check (reading alone may compare)
    /** Why "Tambah ke PO" waits (the unit is not released, BR28); the button is disabled and the text shows. */
    addBlockedReason?: string | null;
    refreshing?: boolean; // the caller is reloading the WO row; the old confirmation cannot be sent meanwhile
    refreshFailed?: boolean; // the reload of the WO row failed; the caller still holds the old row
    onRefresh?: () => void; // reload the WO row (the retry after a failed refresh)
    createPerm?: PermissionKey;
    /** Preferred supplier price from the candidate row; shown in the Work Order panel. */
    estimate?: { unit_price: number; currency: SupplierCurrencyDTO; supplier_name: string; lockedRate: ResponsePurchaseRmCandidateLockedRateDTO };
};

export function RmSupplierCompareDialog({
    scope = "LOCAL",
    itemId,
    itemSku,
    defaultQty,
    workOrderId = 1,
    workOrderVersion = 1,
    workOrderStatus = "APPROVED",
    workOrderQuantity = defaultQty,
    remainingQty,
    activePo = null,
    correction = null,
    canCorrect = true,
    sourceLabel = null,
    uom = null,
    month = 8,
    year = 2026,
    open, onOpenChange, onAdded, canDraft, addBlockedReason = null, refreshing = false, refreshFailed = false, onRefresh,
    createPerm = poPermission(scope, "write"),
    estimate,
}: RmSupplierCompareDialogProps) {
    const { has } = usePermissions();
    const canCreate = canDraft ?? has(createPerm);
    const canReadPo = has(poPermission(scope, "read"));
    // One reason, read key first, then write key (ui.md → Route guard of the tab, R37, S4-R4-F5). The release hint of the
    // caller comes after: the user cannot act on it before the access is fixed.
    const categoryLabel = PURCHASE_ORDER_CATEGORY_LABELS[scope];
    const accessReason = !canReadPo ? `Perlu akses baca PO ${categoryLabel}` : !canCreate ? `Perlu akses tulis PO ${categoryLabel}` : null;
    // The supplier lookup needs the PO read key (api.md:249): without it the dialog sends no GET and shows the read reason.
    const { data, isLoading, isError, error, isFetching: quotesRefreshing, refetch } = useRmCandidateSuppliers(
        scope,
        workOrderStatus === "DRAFT" || !canReadPo ? null : itemId,
    );
    // A 403 of the supplier read stays until a read of that RM succeeds (P2-R3-F5): a later 503 never gives the access back.
    // The answers are kept per category and RM, and recorded when they arrive (R5-F1).
    const denials = useSupplierReadDenials();
    useEffect(() => {
        if (itemId === null) return;
        if (isError && error instanceof ApiClientError && error.status === 403) denials.mark(scope, itemId, true);
        else if (data !== undefined && !isError) denials.mark(scope, itemId, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `denials.mark` is stable
    }, [isError, error, data, itemId, scope]);
    const readDenied = !canReadPo || (itemId !== null && denials.isDenied(scope, itemId));
    // The access that a send needs, read live right before the request leaves (R37, FS01). It reads the category and the RM of
    // the command, not the row on screen: the sheet may have moved on meanwhile (R5-F1). The read reason comes first.
    const accessReasonOf = ({ scope: target, itemId: targetItem }: Pick<AddToPoCommand, "scope" | "itemId">): string | null => {
        const label = PURCHASE_ORDER_CATEGORY_LABELS[target];
        if (!has(poPermission(target, "read")) || denials.isDenied(target, targetItem)) return `Perlu akses baca PO ${label}`;
        const canWrite = target === scope ? (canDraft ?? has(createPerm)) : has(poPermission(target, "write"));
        return canWrite ? null : `Perlu akses tulis PO ${label}`;
    };
    // The sheet owns its attempt: it lasts as long as the sheet is open.
    const addToPo = useActionAddRmCandidateToPo(accessReasonOf);
    // An attempt of this sheet's own row (uncertain or running) shows the notice. An attempt of another row blocks the add
    // with a reason, because the sheet holds one attempt at a time (P1-R1-F4).
    const attempt = addToPo.attempt;
    const ownAttempt = attempt !== null && attempt.payload.itemId === itemId && attempt.payload.workOrderId === workOrderId ? attempt : null;
    const otherAttempt = attempt !== null && ownAttempt === null ? attempt : null;
    const addUncertain = ownAttempt !== null && (addToPo.status === "uncertain" || addToPo.resending);
    const otherReason = otherAttempt === null ? null : `Tambah ke PO untuk ${otherAttempt.payload.label} belum pasti. Buka Detail baris itu untuk memastikan.`;
    const blockedReason = accessReason ?? otherReason ?? addBlockedReason;
    const resendBlockedReason = addUncertain && ownAttempt !== null ? accessReasonOf(ownAttempt.payload) : null;
    const setError = useSetAtom(errorAtom);
    const notifyAdded = useNotifyAdded();
    const [closeConfirm, setCloseConfirm] = useState(false);
    // A sheet with an unknown result asks before it closes. A confirmed close ends the attempt; the server keeps the data safe
    // (a stale version answers 409, and the idempotency key replays a committed add).
    // The user cannot close the sheet while a send runs: its key and body stay with the sheet until the answer arrives (P1-R4-F4).
    const sending = addToPo.isSaving;
    const requestOpenChange = (next: boolean) => {
        if (!next && sending) return;
        if (!next && addUncertain) return setCloseConfirm(true);
        onOpenChange(next);
    };
    // A sheet that closes for any other reason (the row left the list, a 403 reread) ends the attempt with it. A send that is
    // still running cannot be discarded, so the attempt ends when that send ends, whatever its answer (P2-R4-F3). The key of
    // that attempt is kept, so it ends then even when another sheet is open by then; another attempt is never touched (R5-F2).
    const attemptKey = addToPo.attempt?.key ?? null;
    const abandonedKey = useRef<string | null>(null);
    useEffect(() => {
        if (!open && sending && attemptKey !== null) abandonedKey.current = attemptKey;
    }, [open, sending, attemptKey]);
    useEffect(() => {
        if (sending) return;
        if (!open) addToPo.discard();
        else if (abandonedKey.current !== null && attemptKey === abandonedKey.current) addToPo.discard();
        abandonedKey.current = null;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of `open`, of the send, or of the held attempt ends it
    }, [open, sending, attemptKey]);
    const [qty, setQty] = useState(defaultQty);
    const [pendingSupplier, setPendingSupplier] = useState<string | null>(null);
    // After a conflict the buyer reviews the reloaded quotes and WO row, and confirms again by hand.
    const [conflicted, setConflicted] = useState(false);
    // A failed quote reload shows the quote error state (no rows to confirm); a failed WO row reload leaves a stale row, so it blocks here.
    const refreshIncomplete = conflicted && refreshFailed, confirmationBlocked = refreshing || (conflicted && quotesRefreshing) || refreshIncomplete;
    // Typed rate per foreign currency; absent = default (N6).
    const [typedRates, setTypedRates] = useState<Partial<Record<SupplierCurrencyDTO, TypedCandidateRate>>>({});
    const [openedAt, setOpenedAt] = useState(() => new Date());

    const rateQuery = useQuery({
        ...exchangeRateQueries.rates(),
        // DRAFT skips supplier compare; its estimate needs the live rate only when it cannot use a locked snapshot.
        enabled: open && itemId !== null && (workOrderStatus !== "DRAFT" || (estimate !== undefined && candidatesNeedLiveRate([{ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }]))),
    });
    const rateSnapshot = rateQuery.data, isRateLoading = rateQuery.isLoading;

    // Another RM or WO starts clean; a newer quantity or version of the same row keeps typed rates and only clamps the quantity.
    useEffect(() => { setQty(defaultQty); setTypedRates({}); }, [itemId, workOrderId]);
    useEffect(() => { setQty((current) => Math.min(current, defaultQty)); }, [defaultQty]);
    useEffect(() => { if (open) setOpenedAt(new Date()); else setConflicted(false); }, [open]);

    const sortedSuppliers = data ? [...data.suppliers].sort((a, b) => a.unit_price - b.unit_price) : [];

    // The rate snapshot is shared by every row, so loading/unavailable/stale
    // states render once above the table instead of repeating per supplier.
    const hasForeignSupplier = sortedSuppliers.some((s) => s.currency !== "IDR");
    const hasUsableRate =
        rateSnapshot != null &&
        sortedSuppliers.every((s) => s.currency === "IDR" || resolveRate(rateSnapshot, s.currency) != null);
    const { foreignCurrencies, rateTextFor, rowRate } = useCandidateRates({
        suppliers: sortedSuppliers, typedRates, rateSnapshot, workOrderStatus, lockedRate: estimate?.lockedRate ?? null, openedAt,
    });

    // While the first request is unknown the screen shows its quantity: "Kirim Ulang" sends that value, not a changed field (P2-R2-F10).
    const shownQty = addUncertain && ownAttempt !== null ? ownAttempt.payload.body.qty : qty;
    const overRemaining = remainingQty !== undefined && qty > remainingQty;
    // BR-1: only the supplier of this month's active draft can take more of this RM.
    const blockedByActivePo = (supplierSlug: string) =>
        activePo != null && (activePo.status !== "DRAFT" || activePo.supplier_slug !== supplierSlug);
    const unitSuffix = uom ? ` ${uom}` : "";

    const handleAddToPo = async (supplier: (typeof sortedSuppliers)[number], choice: CandidateRowRateChoice | null) => {
        if (!itemId || qty <= 0 || overRemaining || blockedByActivePo(supplier.supplier_slug) || !workOrderId || !workOrderVersion || !month || !year) return;
        if (workOrderStatus === "DRAFT") return;

        const base = {
            supplier_slug: supplier.supplier_slug, qty, unit_price: supplier.unit_price,
            work_order_id: workOrderId, expected_work_order_version: workOrderVersion, month, year,
        };
        let body: AddToPoCommand["body"];
        if (supplier.currency === "IDR") body = { ...base, currency: "IDR" };
        else if (choice == null) return;
        else body = { ...base, currency: supplier.currency, exchange_rate: choice.rate, exchange_rate_date: choice.date.toISOString() };

        setPendingSupplier(supplier.supplier_slug);
        try {
            const result = await addToPo.submit({ scope, itemId, workOrderId, label: itemSku ?? "RM", body });
            if (result.sent) added(result.response);
        } catch {
            // The outcome layer holds the result: a rejection shows through the effect below, a lost answer as the notice.
        } finally {
            setPendingSupplier(null);
        }
    };

    const added = (po: ResponsePurchaseOrderDTO) => {
        notifyAdded(po);
        onOpenChange(false);
        onAdded?.(po);
    };

    // One open, one key (FS10): a new open starts a new key. An attempt that is still held (a lost answer) keeps its key and payload.
    useEffect(() => {
        if (open && addToPo.attempt === null) addToPo.discard();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of `open` starts a new key
    }, [open]);

    // A confirmed refusal (the first send, or a resend with a listed code): show it once, then free the slot.
    const rejection = addToPo.firstSendFailure ?? addToPo.postReplayRejection;
    useEffect(() => {
        if (!rejection) return;
        // A closed legacy unit is not a stale quote: the hook already refreshed the queries, and the message says why (PJ2).
        if (!isLegacyClosed(rejection.error) && isAllocationConflict(rejection.error)) setConflicted(true);
        setError({ message: addToDraftErrorMessage(rejection.error) });
        addToPo.acknowledge(rejection.key);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one reaction per rejected attempt (keyed)
    }, [rejection?.key]);

    return (
        <>
        <Sheet open={open} onOpenChange={requestOpenChange}>
            <SheetContent className="w-full overflow-y-auto border-border p-0 sm:max-w-4xl lg:max-w-5xl">
                <SheetHeader className="border-b border-border p-4 pr-12 md:p-6 md:pr-12">
                    <div className="flex items-start gap-3">
                        <div className="rounded-md bg-primary/10 p-2.5 ring-1 ring-primary/20">
                            <GitCompareArrows className="size-5 text-primary" aria-hidden />
                        </div>
                        <div>
                            <SheetTitle className="text-base font-bold text-foreground">
                                {workOrderStatus === "DRAFT"
                                    ? "WO Menunggu Persetujuan"
                                    : data?.item ? `${data.item.name} (${data.item.sku})` : "Bandingkan Supplier"}
                            </SheetTitle>
                            <SheetDescription className="text-[11px] text-muted-foreground">
                                {workOrderStatus === "DRAFT"
                                    ? "Supplier dapat dipilih setelah Work Order disetujui."
                                    : "Bandingkan harga, min. order, dan waktu kirim semua supplier bahan baku ini."}
                            </SheetDescription>
                        </div>
                    </div>
                </SheetHeader>

                <div className="flex flex-col gap-5 p-4 md:p-6">
                    {itemId && (
                        <CandidateWorkOrderPanel
                            scope={scope}
                            itemId={itemId}
                            itemLabel={itemSku}
                            month={month}
                            year={year}
                            workOrder={{ id: workOrderId, version: workOrderVersion, status: workOrderStatus, quantity: workOrderQuantity }}
                            correction={correction}
                            canCorrect={canCorrect}
                            sourceLabel={sourceLabel}
                            uom={uom ?? (data ? candidateUnitName(data) : undefined)}
                            estimate={estimate ? {
                                unit_price: estimate.unit_price, currency: estimate.currency, supplier_name: estimate.supplier_name,
                                rate: rateForRow({ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }, rateSnapshot),
                                lockStatus: lockStatusLabel({ currency: estimate.currency, work_order_status: workOrderStatus, locked_rate: estimate.lockedRate }),
                            } : undefined}
                        />
                    )}
                    {addUncertain && <AddToPoNotice outcome={addToPo} blockedReason={resendBlockedReason} onAdded={added} />}
                    {workOrderStatus === "DRAFT" ? (
                        <div className="flex items-center gap-2 rounded-md border border-warning/25 bg-warning/10 p-3 text-xs text-warning">
                            <AlertTriangle className="size-4 shrink-0" aria-hidden />
                            <span>
                                Work Order masih berstatus <strong>DRAFT</strong>. Kebutuhan dapat ditinjau, namun pemilihan supplier dan penambahan ke Draf PO hanya dapat dilakukan setelah Work Order disetujui (APPROVED).
                            </span>
                        </div>
                    ) : readDenied ? (
                        <p role="status" className="py-4 text-center text-sm text-muted-foreground">{`Perlu akses baca PO ${categoryLabel}`}</p>
                    ) : isLoading ? (
                        <div className="flex flex-col gap-2">
                            <Skeleton className="h-8 w-full" />
                            <Skeleton className="h-8 w-full" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-4">
                            <p className="text-sm font-semibold">Gagal memuat data supplier</p>
                            <Button variant="outline" size="sm" onClick={() => void refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : data && data.suppliers.length === 0 ? (
                        <p className="py-4 text-center text-sm text-muted-foreground">
                            RM ini belum ada supplier terdaftar.
                        </p>
                    ) : data ? (
                        <div className="flex flex-col gap-5">
                            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/50 p-4">
                                <label
                                    htmlFor="rm-candidate-qty"
                                    className="text-[10px] font-extrabold uppercase text-muted-foreground"
                                >
                                    Qty
                                </label>
                                <div className="flex items-center gap-3">
                                    <Input
                                        id="rm-candidate-qty"
                                        type="number"
                                        min={0.01}
                                        step="0.01"
                                        value={shownQty}
                                        readOnly={addUncertain}
                                        onChange={(event) => { if (!addUncertain) setQty(Number(event.target.value)); }}
                                        className="h-9 w-full text-sm sm:w-44"
                                    />
                                    <span className="text-xs font-semibold text-muted-foreground">{uom ?? candidateUnitName(data) ?? ""}</span>
                                </div>
                                {conflicted && <p role="status" className="text-xs text-warning">Data WO atau harga supplier berubah. Tinjau data terbaru lalu konfirmasi lagi.</p>}
                                {refreshIncomplete && <CandidateRefreshAlert onRetry={() => onRefresh?.()} />}
                                {blockedReason && <p role="status" className="text-xs text-muted-foreground">{blockedReason}</p>}
                                {activePo && <ActivePoNote activePo={activePo} />}
                                {remainingQty !== undefined && (
                                    <p className={overRemaining ? "text-xs text-destructive" : "text-[10px] text-muted-foreground"}>
                                        {overRemaining
                                            ? `Qty melebihi sisa Work Order ${formatQuantity(remainingQty)}${unitSuffix}. Kurangi qty sampai sisa Work Order.`
                                            : `Maksimal ${formatQuantity(remainingQty)}${unitSuffix}: sisa Work Order yang belum masuk PO.`}
                                    </p>
                                )}
                            </div>
                            {hasForeignSupplier &&
                                (isRateLoading ? (
                                    <p className="text-[10px] text-muted-foreground">Memuat kurs…</p>
                                ) : !hasUsableRate ? (
                                    <p className="text-[10px] text-destructive">Kurs tidak tersedia. Isi kurs kesepakatan.</p>
                                ) : rateSnapshot?.stale ? (
                                    <p className="text-[10px] text-warning">
                                        Kurs terakhir diperbarui {rateSnapshot.fetched_at.toLocaleString("id-ID")}
                                    </p>
                                ) : null)}
                            {addUncertain && ownAttempt !== null ? (
                                // The first request keeps its rate: the line shows that rate, not a field that no longer counts (P2-R2-F10).
                                "exchange_rate" in ownAttempt.payload.body && (
                                    <p className="text-[10px] text-muted-foreground">
                                        {`Kurs percobaan: ${ownAttempt.payload.body.currency} 1 = ${formatExchangeRate(ownAttempt.payload.body.exchange_rate)}`}
                                    </p>
                                )
                            ) : (
                                <CandidateRateInputs currencies={foreignCurrencies} rateTextFor={rateTextFor}
                                    onChange={(currency, value) => setTypedRates((current) => ({ ...current, [currency]: { text: value, at: new Date() } }))} />
                            )}
                            <div className="overflow-hidden rounded-md border border-border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Supplier</TableHead>
                                            <TableHead className="border-r border-border/60 text-right">Harga/Unit</TableHead>
                                            <TableHead className="border-r border-border/60 text-right">Total</TableHead>
                                            <TableHead className="border-r border-border/60 text-right">Min. Order</TableHead>
                                            <TableHead className="border-r border-border/60 text-right">Waktu Kirim</TableHead>
                                            <TableHead className="text-right" aria-label="Aksi" />
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {sortedSuppliers.map((supplier) => {
                                            const choice = rowRate(supplier);
                                            const rate = choice?.rate ?? null;
                                            const unitLabel = formatCandidateUnitPrice(supplier.unit_price, supplier.currency);
                                            const totalLabel = formatCurrencyAmount(shownQty * supplier.unit_price, supplier.currency);
                                            return (
                                                <TableRow key={supplier.supplier_slug}>
                                                    <TableCell className="border-r border-border/60">
                                                        <div className="flex items-center gap-2">
                                                            <div className="flex min-w-0 flex-col">
                                                                <span className="truncate text-sm font-bold text-foreground">
                                                                    {supplier.supplier_name}
                                                                </span>
                                                                <span className="text-[10px] text-muted-foreground">
                                                                    {supplier.supplier_code ?? "-"}
                                                                </span>
                                                                <MergeDraftNote mergeDraft={supplier.merge_draft} currency={supplier.currency} />
                                                            </div>
                                                            {supplier.is_preferred && (
                                                                <Badge variant="secondary" className="ml-auto shrink-0 text-[9px] font-black uppercase tracking-widest">
                                                                    Utama
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="border-r border-border/60 text-right font-mono tabular-nums">
                                                        <p className="text-sm font-bold text-foreground">{unitLabel}</p>
                                                        {supplier.currency !== "IDR" && (
                                                            <p className="text-[10px] text-muted-foreground">
                                                                {rate != null ? `≈ ${formatUnitPrice(supplier.unit_price * rate, "IDR")}` : "–"}
                                                            </p>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="border-r border-border/60 text-right font-mono tabular-nums">
                                                        <p className="text-sm font-bold text-foreground">{totalLabel}</p>
                                                        {supplier.currency !== "IDR" && (
                                                            <p className="text-[10px] text-muted-foreground">
                                                                {rate != null ? `≈ ${formatIdr(shownQty * supplier.unit_price * rate)}` : "–"}
                                                            </p>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="border-r border-border/60 text-right font-mono tabular-nums text-sm font-bold text-foreground">
                                                        {supplier.min_buy != null ? supplier.min_buy.toLocaleString("id-ID") : "-"}
                                                    </TableCell>
                                                    <TableCell className="border-r border-border/60 text-right text-sm">
                                                        {supplier.lead_time != null ? (
                                                            <span className="font-bold text-foreground">{supplier.lead_time} hari</span>
                                                        ) : (
                                                            <span className="text-muted-foreground">-</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            size="sm"
                                                            variant="success"
                                                            aria-label={`Tambah ke PO ${supplier.supplier_name}`}
                                                            disabled={
                                                                blockedReason !== null ||
                                                                ownAttempt !== null ||
                                                                pendingSupplier === supplier.supplier_slug ||
                                                                confirmationBlocked ||
                                                                qty <= 0 ||
                                                                overRemaining ||
                                                                blockedByActivePo(supplier.supplier_slug) ||
                                                                (supplier.currency !== "IDR" && rate == null)
                                                            }
                                                            onClick={() => void handleAddToPo(supplier, choice)}
                                                        >
                                                            {pendingSupplier === supplier.supplier_slug
                                                                ? "Menambahkan..."
                                                                : "Tambah ke PO"}
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    ) : null}
                </div>
            </SheetContent>
        </Sheet>
        <ConfirmDialog
            open={closeConfirm}
            onOpenChange={setCloseConfirm}
            title="Tutup tanpa memastikan status?"
            description="Status Tambah ke PO belum pasti. Periksa draf PO dan daftar kebutuhan setelah sheet ditutup."
            confirmLabel="Tutup"
            onConfirm={() => {
                // A send that is still running cannot be discarded: its key and payload stay.
                if (!addToPo.discard()) return;
                setCloseConfirm(false);
                onOpenChange(false);
            }}
        />
        </>
    );
}
