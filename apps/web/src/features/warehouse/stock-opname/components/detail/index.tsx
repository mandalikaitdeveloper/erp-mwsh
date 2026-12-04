import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import type {
    RequestCancelStockOpnameDTO,
    RequestReturnStockOpnameDTO,
    ResponseStockOpnameItemDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import {
    useActionStockOpname,
    useActionSaveReturnedStockOpnameCounts,
    useStockOpname,
    useStockOpnameCommandSlots,
    useStockOpnameItems,
    useStockOpnameCorrections,
    useStockOpnameItemTableState,
} from "../../use.stock-opname";
import { formatYearMonthLabel } from "../../stock-opname.schema";
import {
    buildValidatedCountRows,
    extractUncountedMessages,
    mapCountRowServerErrors,
} from "./count-helpers";
import { StockOpnameDetailHeader, StockOpnameSteps } from "./header";
import { StockOpnameDetailSummary } from "./summary-cards";
import { StockOpnameItemTable } from "./item-table";
import type { CountDraftMap } from "./item-columns";
import { StockOpnameDetailDialogs, type StockOpnameDetailModal } from "./dialogs";
import { StockOpnameDecisions } from "./decisions";
import { CorrectionBar, CorrectionModeBar } from "./correction-bar";
import { CorrectionHistory } from "./correction-history";
import { AddItemDialog } from "./add-item-dialog";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
interface Props {
    slug: string;
}
export function StockOpnameDetail({ slug }: Props) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const setError = useSetAtom(errorAtom);
    const { opname, isLoading, isError, refetch } = useStockOpname(undefined, slug);
    usePageTitle(opname ? `Stock Opname — ${opname.document_number}` : "Detail Stock Opname");
    const [correctionLocked, setCorrectionLocked] = useState(false);
    const [correctionMode, setCorrectionMode] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const [historyPage, setHistoryPage] = useState(1);
    const [discardCounts, setDiscardCounts] = useState(false);
    const [countReason, setCountReason] = useState("");
    const [correctionReason, setCorrectionReason] = useState("");
    // True after "Tutup" on an uncertain outcome: the correction drafts and the reason stay while the mode is closed.
    const [correctionHeld, setCorrectionHeld] = useState(false);
    // One slot per write command, owned here: the dialogs and bars mount and unmount, the attempt stays (FS12).
    const commandSlots = useStockOpnameCommandSlots();
    const returnedSave = useActionSaveReturnedStockOpnameCounts(slug, commandSlots.returnedSave);
    const countUncertain = returnedSave.status === "uncertain" || returnedSave.resending;
    useEffect(() => { const failure = returnedSave.firstSendFailure ?? returnedSave.postReplayRejection; if (failure) returnedSave.acknowledge(failure.key); }, [returnedSave.firstSendFailure, returnedSave.postReplayRejection, returnedSave.acknowledge]);
    const [activeModal, setActiveModal] = useState<StockOpnameDetailModal>(null);
    const [drafts, setDrafts] = useState<CountDraftMap>({});
    const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
    const [uncountedAlert, setUncountedAlert] = useState<{ message: string; items: string[] } | null>(null);
    const actions = useActionStockOpname({
        postOpen: activeModal === "post",
        approveOpen: activeModal === "approve",
    });
    const itemState = useStockOpnameItemTableState(slug, opname?.stock_domain);
    const isStarted = opname !== undefined && opname.started_at !== null && opname.status !== "PLANNED";
    const isBlindRound =
        opname === undefined ||
        opname.status === "PLANNED" ||
        (opname.status === "COUNTING" && opname.count_round === 1) ||
        (opname.status === "CANCELLED" && opname.finished_at === null) ||
        (opname.summary.outside_count === null && opname.summary.accuracy_pct === null);
    const showResults = !isBlindRound;
    const corrections = useStockOpnameCorrections(opname?.stock_domain === "ITEM" && showResults ? slug : "", { page: historyPage });
    const effectiveItemParams = useMemo(
        () => ({
            ...itemState.queryParams,
            outside_only: showResults ? itemState.queryParams.outside_only : false,
        }),
        [itemState.queryParams, showResults],
    );
    const itemsQuery = useStockOpnameItems(slug, effectiveItemParams, {
        enabled: isStarted,
        counting: opname?.status === "COUNTING",
    });
    // The correction mode ends when a refetch moves the status away from COUNTED and WAITING_APPROVAL (S2-F7). The state
    // is adjusted during render, so no render shows editable inputs of a status that no longer takes a correction.
    // It also ends the held correction drafts after "Tutup", when the mode is closed (r3 F1).
    if ((correctionMode || correctionHeld) && opname !== undefined && opname.status !== "COUNTED" && opname.status !== "WAITING_APPROVAL") {
        setCorrectionMode(false);
        setCorrectionHeld(false);
        setDrafts({});
        setRowErrors({});
        setCorrectionReason("");
    }
    const leaveCorrectionMode = () => { setDrafts({}); setRowErrors({}); setCorrectionReason(""); setCorrectionHeld(false); setCorrectionMode(false); };
    const unsavedCount = Object.keys(drafts).length;
    const hasUnsaved = unsavedCount > 0;
    const requiresCountReason = Object.values(drafts).some((draft) => draft.previouslyCounted);
    const blocker = useBlocker({
        shouldBlockFn: () => true,
        enableBeforeUnload: hasUnsaved,
        disabled: !hasUnsaved,
        withResolver: true,
    });
    const handleActionError = useCallback(
        (err: unknown, fallback: string) => {
            if (err instanceof ApiClientError) {
                if (err.status === 409 && apiErrorCode(err) === "STOCK_OPNAME_STATUS_CONFLICT") {
                    setError({ message: err.message });
                    void refetch();
                    return;
                }
                setError({ message: err.message });
                return;
            }
            setError({ message: fallback });
        },
        [refetch, setError],
    );
    const handleCountChange = useCallback((row: ResponseStockOpnameItemDTO, raw: string) => {
        setRowErrors((prev) => {
            if (!(row.id in prev)) return prev;
            const next = { ...prev };
            delete next[row.id];
            return next;
        });
        const savedText = row.counted_qty !== null ? String(row.counted_qty) : "";
        setDrafts((prev) => {
            if (raw.trim() === savedText) {
                const next = { ...prev };
                delete next[row.id];
                return next;
            }
            return { ...prev, [row.id]: { raw, entity_type: row.entity_type ?? row.item_type ?? "RM", itemLine: !row.entity_type, previouslyCounted: row.entity_type ? row.counted_qty !== null : row.initial_counted_qty != null } };
        });
    }, [drafts]);
    const handleSaveCounts = useCallback(async () => {
        if (Object.keys(drafts).length === 0) return;
        const { validRows, errors } = buildValidatedCountRows(drafts);
        if (Object.keys(errors).length > 0) {
            setRowErrors(errors);
            return;
        }
        try {
            const body = validRows.every((row) => "line_id" in row)
                ? { items: validRows.filter((row) => "line_id" in row), ...(opname?.count_round && opname.count_round > 1 && requiresCountReason ? { reason: countReason.trim() } : {}) }
                : { items: validRows.filter((row) => "item_id" in row) };
            if (opname?.stock_domain === "ITEM" && opname.count_round > 1 && body.items.every((row) => "line_id" in row)) {
                const result = countUncertain ? await returnedSave.resend() : await returnedSave.submit({ items: body.items.filter((row) => "line_id" in row), ...(requiresCountReason ? { reason: countReason.trim() } : {}) });
                if (!result.sent) return;
            } else await actions.saveCounts.mutateAsync({ slug, body });
            setDrafts({});
            setCountReason("");
            setRowErrors({});
            setUncountedAlert(null);
            await itemsQuery.refetch();
        } catch (err: unknown) {
            if (err instanceof ApiClientError) {
                const mapped = mapCountRowServerErrors(err, validRows);
                if (Object.keys(mapped).length > 0) {
                    setRowErrors(mapped);
                    return;
                }
            }
            handleActionError(err, "Gagal menyimpan hitungan");
        }
    }, [actions.saveCounts, drafts, handleActionError, itemsQuery, slug, opname, countReason, requiresCountReason, returnedSave, countUncertain]);
    const runAction = useCallback(
        async (fn: () => Promise<unknown>, fallback: string, options?: { skipToastOn422?: boolean }) => {
            try {
                await fn();
            } catch (err: unknown) {
                if (!(options?.skipToastOn422 && err instanceof ApiClientError && err.status === 422)) {
                    handleActionError(err, fallback);
                }
                throw err;
            }
        },
        [handleActionError],
    );
    const handleDownloadTemplate = useCallback(async () => {
        if (!opname) return;
        try {
            const blob = await actions.downloadTemplate.mutateAsync(slug);
            downloadBlob(blob, `template-${opname.document_number.toLowerCase()}.csv`);
        } catch (err: unknown) {
            handleActionError(err, "Gagal mengunduh template CSV");
        }
    }, [actions.downloadTemplate, handleActionError, opname, slug]);
    const handleStart = useCallback(
        () => runAction(() => actions.start.mutateAsync(slug), "Gagal memulai hitung"),
        [actions.start, runAction, slug],
    );
    const handleFinish = useCallback(async () => {
        setUncountedAlert(null);
        try {
            await actions.finish.mutateAsync(slug);
            await itemsQuery.refetch();
        } catch (err: unknown) {
            if (err instanceof ApiClientError && err.status === 422 && apiErrorCode(err) === "STOCK_OPNAME_UNCOUNTED") {
                setUncountedAlert({ message: err.message, items: extractUncountedMessages(err) });
                return;
            }
            handleActionError(err, "Gagal menyelesaikan hitung");
            throw err;
        }
    }, [actions.finish, handleActionError, itemsQuery, slug]);
    const handlePost = useCallback(
        () => runAction(() => actions.post.mutateAsync({ slug }), "Gagal memposting stock opname"),
        [actions.post, runAction, slug],
    );
    const handleApprove = useCallback(
        () => runAction(() => actions.approve.mutateAsync({ slug }), "Gagal menyetujui stock opname"),
        [actions.approve, runAction, slug],
    );
    const handleReturn = useCallback(
        (body: RequestReturnStockOpnameDTO) =>
            runAction(() => actions.returnOpname.mutateAsync({ slug, body }), "Gagal mengembalikan stock opname", {
                skipToastOn422: true,
            }),
        [actions.returnOpname, runAction, slug],
    );
    const handleCancel = useCallback(
        async (body: RequestCancelStockOpnameDTO) => {
            await runAction(() => actions.cancel.mutateAsync({ slug, body }), "Gagal membatalkan stock opname", {
                skipToastOn422: true,
            });
            setDrafts({});
        },
        [actions.cancel, runAction, slug],
    );
    if (isLoading) {
        return (
            <div className="flex w-full flex-col gap-5">
                <Skeleton className="h-4 w-36" />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="flex flex-col gap-3 p-6">
                        <Skeleton className="h-7 w-64" />
                        <Skeleton className="h-4 w-48" />
                    </CardContent>
                </Card>
            </div>
        );
    }
    if (isError || !opname) {
        return (
            <div className="flex w-full flex-col gap-4">
                <Link
                    to="/warehouse/stock-opname"
                    className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar
                </Link>
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertTitle>Stock opname tidak ditemukan</AlertTitle>
                    <AlertDescription>
                        Dokumen tidak tersedia atau berada di luar cakupan gudang Anda.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }
    const isPjAccount = Boolean(user && opname.pj.id === user.id);
    const isPjActor = isPjAccount || permissions.isSuperAdmin;
    const hasWrite = permissions.has(PERMISSIONS.warehouse.opnameWrite);
    const canActAsPj = hasWrite && isPjActor;
    const latestReturnDecision = [...opname.decisions]
        .reverse()
        .find((decision) => decision.type === "RETURN");
    const showEntityType = opname.warehouse.type.length > 1 ||
        new Set(itemsQuery.items.map((item) => item.entity_type ?? item.item_type).filter(Boolean)).size > 1;
    const pendingAction = actions.start.isPending
        ? "start"
        : actions.finish.isPending
          ? "finish"
          : actions.post.isPending
            ? "post"
            : actions.approve.isPending
              ? "approve"
              : null;
    const diffItemCount =
        opname.summary.accuracy_pct !== null
            ? Math.round(opname.summary.item_count * (1 - opname.summary.accuracy_pct / 100))
            : 0;
    const countMonthLabel = opname.count_month
        ? formatYearMonthLabel(opname.count_month)
        : opname.stock_period ? formatYearMonthLabel(opname.stock_period) : "–";
    return (
        <div className="flex w-full flex-col gap-5">
            <Link
                to="/warehouse/stock-opname"
                className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kembali ke Daftar
            </Link>
            <StockOpnameDetailHeader
                opname={opname}
                isPjActor={isPjActor}
                pendingAction={pendingAction}
                onEditPlan={() => setActiveModal("edit")}
                onCancelClick={() => setActiveModal("cancel")}
                isPjAccount={isPjAccount}
                correctionMode={correctionMode}
                onStartCorrection={() => setCorrectionMode(true)}
            />
            <StockOpnameSteps opname={opname} hasUnsaved={hasUnsaved} pendingAction={pendingAction} onOpen={setActiveModal} isPjActor={isPjAccount} />
            <StockOpnameDetailSummary
                showReturnAlert={opname.status === "COUNTING"}
                latestReturnDecision={latestReturnDecision}
                uncountedAlert={uncountedAlert}
                isStarted={isStarted}
                showResults={showResults}
                summary={opname.summary}
            />
            {isStarted && (
                <StockOpnameItemTable
                    slug={slug}
                    items={itemsQuery.items}
                    total={itemsQuery.total}
                    loadedPages={itemsQuery.loadedPages}
                    hasNextPage={itemsQuery.hasNextPage}
                    isFetchingNextPage={itemsQuery.isFetchingNextPage}
                    onLoadMore={() => void itemsQuery.fetchNextPage()}
                    isLoading={itemsQuery.isLoading}
                    isError={itemsQuery.isError}
                    onRetry={() => void itemsQuery.refetch()}
                    isItem={opname.stock_domain === "ITEM"}
                    showInitialCount={(corrections.data?.total ?? 0) > 0}
                    showEntityType={showEntityType}
                    showResults={showResults}
                    canEditCount={(opname.status === "COUNTING" && canActAsPj) || correctionMode}
                    correctionMode={correctionMode}
                    countReadOnly={correctionLocked || actions.saveCounts.isPending || countUncertain || returnedSave.isSaving}
                    returnedRound={opname.stock_domain === "ITEM" && opname.count_round > 1 && opname.status === "COUNTING" && requiresCountReason}
                    onOpenAdd={opname.stock_domain === "ITEM" && canActAsPj && ["COUNTING", "COUNTED", "WAITING_APPROVAL"].includes(opname.status) && !correctionMode ? () => setAddOpen(true) : undefined}
                    canDownloadTemplate={opname.status === "COUNTING" && hasWrite}
                    search={itemState.search}
                    onSearchChange={itemState.setSearch}
                    outsideOnly={itemState.outsideOnly}
                    onOutsideOnlyChange={itemState.setOutsideOnly}
                    uncountedOnly={itemState.uncountedOnly}
                    onUncountedOnlyChange={itemState.setUncountedOnly}
                    sortBy={itemState.sortBy}
                    sortOrder={itemState.sortOrder}
                    onSort={itemState.onSort}
                    drafts={drafts}
                    rowErrors={rowErrors}
                    onCountChange={handleCountChange}
                    onSaveCounts={() => void handleSaveCounts()}
                    isSavingCounts={actions.saveCounts.isPending}
                    onDownloadTemplate={() => void handleDownloadTemplate()}
                    isDownloadingTemplate={actions.downloadTemplate.isPending}
                    onOpenUpload={() => setActiveModal("upload")}
                />
            )}
            {correctionMode && <CorrectionModeBar slug={slug} slot={commandSlots.correction} drafts={drafts} reason={correctionReason} onReasonChange={setCorrectionReason} onLockChange={setCorrectionLocked} onErrors={setRowErrors} onCancel={leaveCorrectionMode} onClose={() => { setCorrectionHeld(true); setCorrectionMode(false); }} onSaved={() => { leaveCorrectionMode(); void refetch(); void itemsQuery.refetch(); }} />}
            {countUncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Kirim ulang untuk memastikan status." actionLabel="Periksa Data" disabled={returnedSave.isSaving} onAction={() => void returnedSave.checkData()} />}
            {!correctionMode && opname.stock_domain === "ITEM" && opname.status === "COUNTING" && opname.count_round > 1 && canActAsPj && (requiresCountReason || countUncertain) && <CorrectionBar saveLabel="Simpan hitungan" count={Object.keys(drafts).length} reason={countReason} onReasonChange={setCountReason} saving={actions.saveCounts.isPending || returnedSave.isSaving} uncertain={countUncertain} onResend={() => void handleSaveCounts()} onSave={() => void handleSaveCounts()} onCancel={() => setDiscardCounts(true)} />}
            <ConfirmDialog open={discardCounts} onOpenChange={setDiscardCounts} title={countUncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"} description={countUncertain ? "Periksa status opname sebelum mencoba lagi." : "Hitungan yang belum disimpan akan hilang."} confirmLabel={countUncertain ? "Tutup" : "Buang"} onConfirm={() => { if (!countUncertain) { setDrafts({}); setRowErrors({}); setCountReason(""); } }} />
            {opname.stock_domain === "ITEM" && showResults && corrections.isError && <Alert variant="destructive"><AlertTitle>Gagal memuat riwayat koreksi</AlertTitle><AlertDescription>Riwayat koreksi gagal dimuat. Coba lagi. <Button type="button" variant="outline" onClick={() => void corrections.refetch()}>Muat ulang</Button></AlertDescription></Alert>}
            {(corrections.isLoading || (corrections.data?.items && (corrections.data?.total ?? 0) > 0)) && <CorrectionHistory rows={corrections.data?.items ?? []} total={corrections.data?.total ?? 0} page={historyPage} isLoading={corrections.isLoading} onPageChange={setHistoryPage} />}
            <StockOpnameDecisions decisions={opname.decisions} />
            {addOpen && <AddItemDialog slug={slug} slot={commandSlots.add} open={addOpen} onOpenChange={setAddOpen} />}
            <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} title="Tinggalkan halaman?" description="Hitungan yang belum disimpan akan hilang." confirmLabel="Tinggalkan" onConfirm={() => blocker.proceed?.()} />
            <StockOpnameDetailDialogs
                slug={slug}
                opname={opname}
                canEditPlan={hasWrite && opname.status === "PLANNED"}
                hasUnsavedCounts={hasUnsaved}
                diffItemCount={diffItemCount}
                countMonthLabel={countMonthLabel}
                returnedSaveSlot={commandSlots.returnedSave}
                activeModal={activeModal}
                onActiveModalChange={setActiveModal}
                isStartPending={actions.start.isPending}
                isFinishPending={actions.finish.isPending}
                isPostPending={actions.post.isPending}
                isApprovePending={actions.approve.isPending}
                isReturnPending={actions.returnOpname.isPending}
                isCancelPending={actions.cancel.isPending}
                onStart={handleStart}
                onFinish={handleFinish}
                onPost={handlePost}
                onApprove={handleApprove}
                onReturn={handleReturn}
                onCancel={handleCancel}
                onUploadApplied={() => {
                    setDrafts({});
                    setRowErrors({});
                    setUncountedAlert(null);
                    void itemsQuery.refetch();
                }}
            />
        </div>
    );
}