import { useMemo, useRef, useState } from "react";
import { isRecommendationOneMonth, recommendationUnitKey } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type {
    RecommendationApproveGroupingDTO,
    RecommendationGroupingRequiredDetailsDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import {
    useActionRecommendationApprove,
    useRecommendationApprovalPreview,
} from "@/features/purchase/po/recommendation-approval/use.recommendation-approval";
import { recommendationErrorMessage, recommendationGroupingRequired, recommendationItemRows } from "../recommendation.errors";
import { itemRowLine } from "./blocker-text";
import { approveBatchWaitingText, buildApproveBatch, type BatchEmptyUnit, type BatchReadyUnit } from "../recommendation-batch";
import { useRecommendationDialogKey, type RecommendationCommandOptions } from "../use.recommendation";
import { RecommendationApprovePreview, type ApproveNotReadyRow } from "./recommendation-approve-preview";
import { RecommendationCommandDialog, settleRecommendationResult, type RecommendationFailureView } from "./recommendation-command-dialog";
import type { RecommendationDialogBase } from "./recommendation-signed-dialogs";

export type { ApproveNotReadyRow } from "./recommendation-approve-preview";

/** A ready unit of the dialog: the batch fields, its label, and the lifecycle id of the read (L461). */
export interface ApproveReadyRow extends BatchReadyUnit {
    label: string;
    lifecycle_id: string | null;
}

export interface ApproveEmptyRow extends BatchEmptyUnit {
    label: string;
}

export interface ApproveMonth {
    month: number;
    year: number;
}

export interface RecommendationApproveDialogProps extends RecommendationDialogBase {
    /** "selection": Setujui (n), the selected rows, no re-read. "all-ready": Setujui Semua yang Siap, rows from the server list. */
    scope: "selection" | "all-ready";
    /** The ready units: the selected rows with `ready = true`, or every ready unit that the server list returned. */
    ready: readonly ApproveReadyRow[];
    /** The new-flow empty units that are not confirmed (the rows behind "Konfirmasi juga n unit kosong"). */
    empty: readonly ApproveEmptyRow[];
    /** Selected units that wait for approval but are not ready; they are named with their cause and never sent. */
    notReady?: readonly ApproveNotReadyRow[];
    /** The months of the filter. Default: the months of the rows. */
    monthOptions?: readonly ApproveMonth[];
    /** "all-ready" only: the host reads the ready and empty units of the chosen months and gives the new rows. */
    onMonthsChange?: (months: ApproveMonth[]) => void;
    /** The host is reading units: the preview and "Setujui" wait. */
    loading?: boolean;
    /** "all-ready" only: the months that the host reads now. The dialog starts with them again after a remount (R3-R1-F7). */
    initialMonths?: readonly ApproveMonth[];
    /**
     * A 422 on supplier or rate keeps the dialog open with its item rows instead of closing it for the strip of the unit
     * panel (AC5). The Sheet has no strip, so it sets this (R2-R1-F10).
     */
    keepOpenOnItemRows?: boolean;
    /** "all-ready" only: the re-read of the ready list failed; the dialog stays and shows it with a retry (R2-R2-F1). */
    readFailed?: { onRetry: () => void };
    /** "all-ready" only: the scope (month keys) whose preview ran last, kept by the host across a remount. */
    initialPreviewedKeys?: string;
    onPreviewedKeysChange?: (keys: string) => void;
}

/** The text of a preview that failed: a request error has its own text, any other answer the generic one (R2-R1-F11). */
const previewErrorText = (error: unknown): string => {
    const known = error instanceof ApiClientError && (error.status === 413 || error.status === 429 || apiErrorCode(error) === "RECOMMENDATION_BATCH_TOO_LARGE");
    return known ? recommendationErrorMessage(error, "approve") : "Pratinjau gagal dimuat";
};

const NOT_SENT = { sent: false, reason: "blocked" } as const;
const MERGE_LABEL = "Gabung per supplier dan mata uang";

const monthKey = ({ month, year }: ApproveMonth): string => `${year}-${month}`;
const byMonth = (a: ApproveMonth, b: ApproveMonth): number => a.year - b.year || a.month - b.month;
const monthsOf = (rows: ReadonlyArray<{ unit: ApproveMonth }>): ApproveMonth[] => {
    const seen = new Map<string, ApproveMonth>();
    for (const { unit } of rows) seen.set(monthKey(unit), { month: unit.month, year: unit.year });
    return [...seen.values()].sort(byMonth);
};

/**
 * The Setujui dialog (ui.md → Setujui dialog, AC7 to AC16, AC43 to AC43f, AC58, AC60, AC63). Both scopes build the
 * batch with `buildApproveBatch`, run the preview on that batch, and send the same entries. The rows come from the host
 * (the unit panel or the Sheet): this dialog reads no unit list.
 */
export function RecommendationApproveDialog(props: RecommendationApproveDialogProps) {
    const { scope } = props;
    const separateLabel = props.responsive ? "Pisah per supplier, mata uang, dan Prioritas" : "Pisah per supplier, mata uang, dan Priority";
    // Setujui (n) keeps the rows that the user selected when the dialog opened (L461); the other scope follows the host.
    const [frozen] = useState(() => (scope === "selection" ? { ready: props.ready, empty: props.empty, notReady: props.notReady ?? [] } : null));
    const ready = frozen?.ready ?? props.ready;
    const empty = frozen?.empty ?? props.empty;
    const notReady = frozen?.notReady ?? props.notReady ?? [];

    const key = useRecommendationDialogKey(true);
    const scopeRef = useRef<HTMLFieldSetElement>(null);
    // A selected unit that waits keeps its month in the filter, so its cause stays in the summary (R2-R1-F7).
    const options = useMemo(() => [...(props.monthOptions ?? monthsOf([
        ...ready, ...empty, ...notReady.flatMap((row) => (row.month ? [{ unit: row.month }] : [])),
    ]))].sort(byMonth), [props.monthOptions, ready, empty, notReady]);
    const [months, setMonths] = useState<ApproveMonth[]>(() => (scope === "all-ready" && props.initialMonths ? [...props.initialMonths] : options));
    const chosenKeys = months.map(monthKey).sort().join(",");
    // The preview that ran belongs to one month scope; a month change needs "Perbarui Pratinjau" (S4-R2-F5, S4-R3-F5).
    // A dialog that remounts with a narrower month scope (after a failed read) starts from the scope of the first open, so the new
    // scope still needs its "Perbarui Pratinjau" (ui.md:189, R3-R2-F4).
    // The host keeps the last scope whose preview ran, so a remount (after a failed read) never skips that step (S2-R3-F2).
    const [previewedKeys, setPreviewedKeysState] = useState(() => props.initialPreviewedKeys ?? chosenKeys);
    const setPreviewedKeys = (next: string) => {
        setPreviewedKeysState(next);
        props.onPreviewedKeysChange?.(next);
    };
    const scopeChanged = previewedKeys !== chosenKeys;

    const inMonths = ({ unit }: { unit: ApproveMonth }) => months.some((chosen) => monthKey(chosen) === monthKey(unit));
    const scopedReady = scope === "selection" ? ready.filter(inMonths) : ready;
    const scopedEmpty = scope === "selection" ? empty.filter(inMonths) : empty;
    const scopedNotReady = scope === "selection" ? notReady.filter((row) => row.month === undefined || inMonths({ unit: row.month })) : notReady;

    const [includeEmpty, setIncludeEmpty] = useState(false);
    const emptyOneMonth = isRecommendationOneMonth([...scopedEmpty]);
    const emptyAdded = includeEmpty && emptyOneMonth;
    const batch = buildApproveBatch({ empty: emptyAdded ? scopedEmpty : [], ready: scopedReady });
    // A request that left keeps its entries while the host reads the ready list again: the list can drop the units that the
    // save just approved, and the resend must still carry the first body and key (FS12, R2-R1-F1).
    const heldAttempt = props.slot.attempt;
    const heldEntries = heldAttempt?.payload.kind === "approve" ? heldAttempt.payload.body.units : null;
    const entries = heldEntries ?? batch.entries;

    // No preview query runs while the ready list and the empty list disagree or cannot be read, not even for a held request: a new
    // preview and its Draft PO counts would show beside the read error (FE-R2-F3, R3-F4, BR8). The held request keeps its stored
    // entries for "Kirim Ulang"; the resend needs no preview.
    const previewBody = !scopeChanged && !props.loading && !props.readFailed && entries.length > 0 ? { units: entries } : null;
    const preview = useRecommendationApprovalPreview(previewBody);
    const previewReady = previewBody !== null && preview.isSuccess && !preview.isFetching;

    // The counts of a 409 and the chosen grouping belong to the batch that made them: a new batch uses its own preview (R2-R1-F5).
    const batchKey = entries.map((entry) => `${entry.mode}:${recommendationUnitKey(entry.unit)}`).join("|");
    const [chosen, setChosen] = useState<{ batchKey: string; value: RecommendationApproveGroupingDTO } | null>(null);
    // While a request is held, the choice is the grouping of its stored payload, and the radio group is locked (R2-R2-F2).
    const heldGrouping = heldAttempt?.payload.kind === "approve" ? heldAttempt.payload.body.grouping : undefined;
    const grouping = heldEntries !== null ? heldGrouping : chosen?.batchKey === batchKey ? chosen.value : undefined;
    const setGrouping = (value: RecommendationApproveGroupingDTO | undefined) => setChosen(value === undefined ? null : { batchKey, value });
    // 409 RECOMMENDATION_GROUPING_REQUIRED: the counts changed after the preview, so the choice shows again with them.
    // The counts belong to the batch and to the preview that they answered: a newer preview of the same units replaces them (R2-R2-F3).
    const [conflict, setConflict] = useState<{ batchKey: string; previewAt: number; counts: RecommendationGroupingRequiredDetailsDTO } | null>(null);
    const conflictCounts = conflict?.batchKey === batchKey && conflict.previewAt === preview.dataUpdatedAt ? conflict.counts : null;
    const counts = conflictCounts ?? (previewReady && preview.data ? { merge_po_count: preview.data.merge_po_count, separate_po_count: preview.data.separate_po_count } : null);
    const choiceShown = counts !== null && (conflictCounts !== null || counts.merge_po_count !== counts.separate_po_count);

    const lifecycleByUnit = useMemo(() => new Map([...ready, ...empty].map((row) => [recommendationUnitKey(row.unit), row.lifecycle_id] as const)), [ready, empty]);
    const commandOptions: RecommendationCommandOptions = {
        slot: props.slot,
        units: entries.map(({ unit }) => ({ unit, lifecycle_id: lifecycleByUnit.get(recommendationUnitKey(unit)) ?? null })),
        refreshQueryKeys: props.refreshQueryKeys,
        onRefreshResult: props.onRefreshResult,
        onCommitted: props.onCommitted,
    };
    const outcome = useActionRecommendationApprove(commandOptions);

    // The title, the scope line, and the preview name what the request holds, not the candidates before the cut (R2-R1-F6).
    const labelByUnit = new Map([...ready, ...empty].map((row) => [recommendationUnitKey(row.unit), row.label] as const));
    const single = scope === "selection" && entries.length === 1 ? { label: labelByUnit.get(recommendationUnitKey(entries[0]!.unit)) ?? "" } : null;
    const sentReady = entries.filter((entry) => entry.mode === "SIGNED").length;
    const sentEmpty = entries.length - sentReady;
    const emptyOnly = entries.length > 0 && sentReady === 0;
    const waitingText = approveBatchWaitingText(batch.waiting);
    // The months of the scope line are those of the entries that the batch sends; with none, the months of the filter (R2-R2-F4).
    const monthsText = (entries.length > 0 ? monthsOf(entries) : months.slice().sort(byMonth)).map(({ month, year }) => formatSignOffPeriod(month, year)).join(", ");
    const scopeText = sentEmpty > 0 && sentReady > 0
        ? `Cakupan: ${sentReady} unit siap dan ${sentEmpty} unit kosong di ${monthsText}`
        : emptyOnly
            ? `Cakupan: ${sentEmpty} unit kosong di ${monthsText}`
            : `Cakupan: ${sentReady} unit di ${monthsText}`;

    // A first send never leaves while the ready list cannot be read; a resend of a held request uses its stored body (S1-R3-F1).
    const blockReason = props.loading ? "Memuat unit..."
        : props.readFailed ? "Daftar unit gagal dimuat"
        : scopeChanged ? "Perbarui pratinjau dulu"
        : entries.length === 0 ? "Tidak ada unit siap"
        : choiceShown && grouping === undefined ? "Pilih pengelompokan"
        : null;
    const confirmDisabled = blockReason !== null || !previewReady;

    const toggleMonth = (target: ApproveMonth, checked: boolean) => {
        const next = checked ? [...months, target] : months.filter((month) => monthKey(month) !== monthKey(target));
        setMonths(next);
        if (scope === "all-ready") props.onMonthsChange?.(next.slice().sort(byMonth));
    };
    // The controls that change the scope stay locked while a request is held: its scope is what the user must check (R2-R1-F1).
    const scopeLocked = heldEntries !== null;
    const canRefresh = !props.loading && (scopeChanged || previewBody !== null) && !preview.isFetching && !scopeLocked;
    const refreshPreview = () => {
        if (scopeChanged) setPreviewedKeys(chosenKeys);
        else void preview.refresh();
    };

    // The Sheet has no strip: a 422 on supplier or rate lists its item rows in the dialog that stays open (R2-R1-F10).
    const failureOfItemRows = (error: ApiClientError): RecommendationFailureView | null => {
        const rows = recommendationItemRows(error);
        if (rows === null) return null;
        return {
            terminal: true,
            content: (
                <div className="flex flex-col gap-2">
                    <Alert variant="destructive"><AlertDescription>{recommendationErrorMessage(error, "approve")}</AlertDescription></Alert>
                    <ul aria-label="Item yang menghambat" className="flex flex-col gap-0.5 text-sm">
                        {rows.map((row) => <li key={`${row.item_id}-${row.cause}`}>{itemRowLine(row)}</li>)}
                    </ul>
                </div>
            ),
        };
    };
    const failureOfBatch = (error: ApiClientError): RecommendationFailureView | null => {
        if (apiErrorCode(error) !== "RECOMMENDATION_BATCH_TOO_LARGE") return failureOfItemRows(error);
        return {
            terminal: false,
            content: (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                        <span>{recommendationErrorMessage(error, "approve")}</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => scopeRef.current?.focus()}>Kurangi Pilihan</Button>
                    </AlertDescription>
                </Alert>
            ),
        };
    };

    return (
        <RecommendationCommandDialog
            title={single ? `Setujui Rekomendasi ${single.label}?` : `Setujui ${entries.length} unit Rekomendasi?`}
            description={emptyOnly ? "Konfirmasi unit kosong. Tidak ada Draft PO yang dibuat." : "Persetujuan Manager SC membuat Draft PO per supplier."}
            action="approve"
            outcome={outcome}
            send={() => key === null || entries.length === 0
                ? Promise.resolve(NOT_SENT)
                : outcome.submit({ ...(choiceShown && grouping ? { grouping } : {}), units: entries }, key)}
            confirmLabel={`Setujui (${entries.length})`}
            confirmVariant="success"
            confirmDisabled={confirmDisabled}
            confirmDisabledReason={blockReason}
            settle={(response) => settleRecommendationResult({ action: "approve", response })}
            onClose={props.onClose}
            onReload={props.onReload}
            onRejected={(error: ApiClientError) => {
                const moved = recommendationGroupingRequired(error);
                if (moved !== null) {
                    setConflict({ batchKey, previewAt: preview.dataUpdatedAt, counts: moved });
                    return true;
                }
                // 422 supplier or rate: the dialog closes and the strip lists the item rows after the unit read (AC5).
                // From the Sheet the rows show in the dialog that stays open, and the list reads again (R2-R1-F10).
                if (recommendationItemRows(error) !== null) {
                    props.onReload();
                    if (props.keepOpenOnItemRows) return false;
                    props.onClose();
                    return true;
                }
                return false;
            }}
            renderFailure={failureOfBatch}
            savedStale={props.savedStale}
            onRetryRefresh={props.onRetryRefresh}
        >
            <fieldset ref={scopeRef} tabIndex={-1} className="flex flex-col gap-2 outline-none">
                <legend className="text-sm font-medium text-foreground">Bulan</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {options.map((option) => {
                        const checked = months.some((month) => monthKey(month) === monthKey(option));
                        const id = `approve-month-${monthKey(option)}`;
                        return (
                            <div key={id} className="flex items-center gap-2">
                                <Checkbox
                                    id={id}
                                    checked={checked}
                                    disabled={scopeLocked || (checked && months.length === 1)}
                                    onCheckedChange={(next) => toggleMonth(option, next === true)}
                                />
                                <Label htmlFor={id} className="text-sm font-normal">{formatSignOffPeriod(option.month, option.year)}</Label>
                            </div>
                        );
                    })}
                </div>
                <p className="text-sm text-foreground">{scopeText}</p>
                {waitingText && <p role="status" className="text-sm text-muted-foreground">{waitingText}</p>}
                <Button type="button" variant="outline" size="sm" className="self-start" disabled={!canRefresh} onClick={refreshPreview}>
                    Perbarui Pratinjau
                </Button>
            </fieldset>

            {/* The read of the ready list failed while a request is held: the dialog stays, with Kirim Ulang (R2-R2-F1). */}
            {props.readFailed && (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                        <span>Daftar unit tidak dapat dimuat</span>
                        <Button type="button" variant="outline" size="sm" onClick={props.readFailed.onRetry}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            )}
            {/* A selected unit that waits keeps its cause on screen even when the scope sends no unit and so has no preview (R2-R2-F6). */}
            {!(previewReady && preview.data) && scopedNotReady.length > 0 && (
                <div className="flex flex-col gap-1 text-sm">
                    <p className="text-muted-foreground">{scopedNotReady.length} unit tidak dikirim:</p>
                    <ul aria-label="Unit yang tidak dikirim" className="flex flex-col gap-0.5">
                        {scopedNotReady.map((row) => <li key={`${row.label}-${row.cause}`}>{row.label}: {row.cause}</li>)}
                    </ul>
                </div>
            )}
            {previewBody !== null && preview.isError && (
                <Alert variant="destructive"><AlertDescription>{previewErrorText(preview.error)}</AlertDescription></Alert>
            )}
            {previewBody !== null && !preview.isError && !previewReady && (
                <div aria-label="Memuat pratinjau" aria-busy="true" className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                </div>
            )}
            {previewReady && preview.data && <RecommendationApprovePreview preview={preview.data} notReady={scopedNotReady} emptyOnly={emptyOnly} />}

            {/* The grouping of a held request stays on screen as text when the counts are gone (a failed preview) (S1-R3-F4). */}
            {heldEntries !== null && heldGrouping !== undefined && !(choiceShown && counts) && (
                <p className="text-sm text-foreground">Pengelompokan: {heldGrouping === "MERGE" ? MERGE_LABEL : separateLabel}</p>
            )}
            {choiceShown && counts && (
                <RadioGroup
                    aria-label="Pengelompokan"
                    value={grouping ?? ""}
                    onValueChange={(next) => setGrouping(next === "MERGE" || next === "SEPARATE" ? next : undefined)}
                    className="gap-2"
                >
                    <Label className="flex items-center gap-2 text-sm font-normal">
                        <RadioGroupItem value="MERGE" disabled={scopeLocked} />
                        {MERGE_LABEL}: {counts.merge_po_count} Draft PO
                    </Label>
                    <Label className="flex items-center gap-2 text-sm font-normal">
                        <RadioGroupItem value="SEPARATE" disabled={scopeLocked} />
                        {separateLabel}: {counts.separate_po_count} Draft PO
                    </Label>
                </RadioGroup>
            )}

            {scopedEmpty.length > 0 && (
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <Checkbox
                            id="approve-include-empty"
                            checked={includeEmpty && emptyOneMonth}
                            disabled={scopeLocked || !emptyOneMonth}
                            onCheckedChange={(next) => setIncludeEmpty(next === true)}
                        />
                        <Label htmlFor="approve-include-empty" className="text-sm font-normal">Konfirmasi juga {scopedEmpty.length} unit kosong</Label>
                    </div>
                    {!emptyOneMonth && <p className="text-xs text-muted-foreground">Hanya untuk satu bulan</p>}
                </div>
            )}
        </RecommendationCommandDialog>
    );
}
