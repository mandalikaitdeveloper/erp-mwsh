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
}

const NOT_SENT = { sent: false, reason: "blocked" } as const;
const MERGE_LABEL = "Gabung per supplier dan mata uang";
const SEPARATE_LABEL = "Pisah per supplier, mata uang, dan Priority";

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
    // Setujui (n) keeps the rows that the user selected when the dialog opened (L461); the other scope follows the host.
    const [frozen] = useState(() => (scope === "selection" ? { ready: props.ready, empty: props.empty, notReady: props.notReady ?? [] } : null));
    const ready = frozen?.ready ?? props.ready;
    const empty = frozen?.empty ?? props.empty;
    const notReady = frozen?.notReady ?? props.notReady ?? [];

    const key = useRecommendationDialogKey(true);
    const scopeRef = useRef<HTMLFieldSetElement>(null);
    const options = useMemo(() => [...(props.monthOptions ?? monthsOf([...ready, ...empty]))].sort(byMonth), [props.monthOptions, ready, empty]);
    const [months, setMonths] = useState<ApproveMonth[]>(() => options);
    const chosenKeys = months.map(monthKey).sort().join(",");
    // The preview that ran belongs to one month scope; a month change needs "Perbarui Pratinjau" (S4-R2-F5, S4-R3-F5).
    const [previewedKeys, setPreviewedKeys] = useState(chosenKeys);
    const scopeChanged = previewedKeys !== chosenKeys;

    const inMonths = ({ unit }: { unit: ApproveMonth }) => months.some((chosen) => monthKey(chosen) === monthKey(unit));
    const scopedReady = scope === "selection" ? ready.filter(inMonths) : ready;
    const scopedEmpty = scope === "selection" ? empty.filter(inMonths) : empty;
    const scopedNotReady = scope === "selection" ? notReady.filter((row) => row.month === undefined || inMonths({ unit: row.month })) : notReady;

    const [includeEmpty, setIncludeEmpty] = useState(false);
    const emptyOneMonth = isRecommendationOneMonth([...scopedEmpty]);
    const emptyAdded = includeEmpty && emptyOneMonth;
    const batch = buildApproveBatch({ empty: emptyAdded ? scopedEmpty : [], ready: scopedReady });
    const entries = batch.entries;

    const previewBody = !scopeChanged && !props.loading && entries.length > 0 ? { units: entries } : null;
    const preview = useRecommendationApprovalPreview(previewBody);
    const previewReady = previewBody !== null && preview.isSuccess && !preview.isFetching;

    const [grouping, setGrouping] = useState<RecommendationApproveGroupingDTO | undefined>(undefined);
    // 409 RECOMMENDATION_GROUPING_REQUIRED: the counts changed after the preview, so the choice shows again with them.
    const [conflictCounts, setConflictCounts] = useState<RecommendationGroupingRequiredDetailsDTO | null>(null);
    const counts = conflictCounts ?? (previewReady && preview.data ? { merge_po_count: preview.data.merge_po_count, separate_po_count: preview.data.separate_po_count } : null);
    const choiceShown = counts !== null && (conflictCounts !== null || counts.merge_po_count !== counts.separate_po_count);

    const lifecycleByUnit = useMemo(() => new Map([...ready, ...empty].map((row) => [recommendationUnitKey(row.unit), row.lifecycle_id] as const)), [ready, empty]);
    const commandOptions: RecommendationCommandOptions = {
        slot: props.slot,
        units: entries.map(({ unit }) => ({ unit, lifecycle_id: lifecycleByUnit.get(recommendationUnitKey(unit)) ?? null })),
        refreshQueryKeys: props.refreshQueryKeys,
        onRefreshResult: props.onRefreshResult,
    };
    const outcome = useActionRecommendationApprove(commandOptions);

    const single = scope === "selection" && entries.length === 1 ? ([...scopedReady, ...(emptyAdded ? scopedEmpty : [])][0] ?? null) : null;
    const waitingText = approveBatchWaitingText(batch.waiting);
    const monthsText = months.slice().sort(byMonth).map(({ month, year }) => formatSignOffPeriod(month, year)).join(", ");
    const scopeText = emptyAdded
        ? `Cakupan: ${scopedReady.length} unit siap dan ${scopedEmpty.length} unit kosong di ${monthsText}`
        : `Cakupan: ${scopedReady.length} unit di ${monthsText}`;

    const blockReason = props.loading ? "Memuat unit..."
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
    const canRefresh = !props.loading && (scopeChanged || previewBody !== null) && !preview.isFetching;
    const refreshPreview = () => {
        if (scopeChanged) setPreviewedKeys(chosenKeys);
        else void preview.refresh();
    };

    const failureOfBatch = (error: ApiClientError): RecommendationFailureView | null => {
        if (apiErrorCode(error) !== "RECOMMENDATION_BATCH_TOO_LARGE") return null;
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
            description="Persetujuan Manager SC membuat Draft PO per supplier."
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
                    setConflictCounts(moved);
                    return true;
                }
                // 422 supplier or rate: the dialog closes and the strip lists the item rows after the unit read (AC5).
                if (recommendationItemRows(error) !== null) {
                    props.onReload();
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
                                    disabled={checked && months.length === 1}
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

            {previewBody !== null && preview.isError && (
                <Alert variant="destructive"><AlertDescription>Pratinjau gagal dimuat</AlertDescription></Alert>
            )}
            {previewBody !== null && !preview.isError && !previewReady && (
                <div aria-label="Memuat pratinjau" aria-busy="true" className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                </div>
            )}
            {previewReady && preview.data && <RecommendationApprovePreview preview={preview.data} notReady={scopedNotReady} />}

            {choiceShown && counts && (
                <RadioGroup
                    aria-label="Pengelompokan"
                    value={grouping ?? ""}
                    onValueChange={(next) => setGrouping(next === "MERGE" || next === "SEPARATE" ? next : undefined)}
                    className="gap-2"
                >
                    <Label className="flex items-center gap-2 text-sm font-normal">
                        <RadioGroupItem value="MERGE" />
                        {MERGE_LABEL}: {counts.merge_po_count} Draft PO
                    </Label>
                    <Label className="flex items-center gap-2 text-sm font-normal">
                        <RadioGroupItem value="SEPARATE" />
                        {SEPARATE_LABEL}: {counts.separate_po_count} Draft PO
                    </Label>
                </RadioGroup>
            )}

            {scopedEmpty.length > 0 && (
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <Checkbox
                            id="approve-include-empty"
                            checked={includeEmpty && emptyOneMonth}
                            disabled={!emptyOneMonth}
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
