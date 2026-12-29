import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextareaForm } from "@/components/ui/form/text.area";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { handleApiFormError } from "@/lib/utils/error";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import type { RecommendationBlockerActionDTO, RecommendationUnitRefDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { normalizedTextLength } from "@erp/shared/lib/control-text";
import {
    RecommendationRejectFormSchema,
    toRecommendationRejectRequest,
    type RecommendationRejectFormValues,
} from "../recommendation-reject-form.schema";
import { recommendationBlockingPos, recommendationErrorMessage, recommendationItemRows } from "../recommendation.errors";
import { signedActionLimitReason } from "../recommendation-batch";
import {
    useActionRecommendationConfirmEmpty,
    useActionRecommendationReject,
    useActionRecommendationRevise,
    useActionRecommendationSubmit,
    useRecommendationDialogKey,
    type RecommendationCommandOptions,
    type RecommendationCommandSlot,
    type RecommendationRefreshKeys,
} from "../use.recommendation";
import { BLOCKER_ACTION_TEXT, BLOCKER_OWNER_LABELS, groupPosBySlug, lineQuantityText, poHeadline } from "./blocker-text";
import { RecommendationApproveDialog } from "./recommendation-approve-dialog";
import { RecommendationCommandDialog, settleRecommendationResult, type RecommendationFailureView } from "./recommendation-command-dialog";
import { OwnSignaturePreview } from "@/components/signature/own-signature-preview";
import { purchaseOrderStatusLabel } from "@/features/purchase/po/po.labels";
import type { RecommendationPanelDialogContext } from "./recommendation-unit-panel";

/** One unit of a dialog, as the last read showed it (the fingerprint and lifecycle id of that read, L461). */
export interface RecommendationDialogUnit {
    unit: RecommendationUnitRefDTO;
    label: string;
    fingerprint: string;
    lifecycle_id: string | null;
    /** All WO rows of the unit, also WOs of quantity 0: the dialog holds a batch above the bound (S22, BR8). */
    work_order_count?: number;
}
export type RecommendationRejectDialogUnit = RecommendationDialogUnit & { maker_sign_off_id: string };
export type RecommendationReviseDialogUnit = RecommendationDialogUnit & { approver_sign_off_id: string };

export interface RecommendationDialogBase {
    responsive?: boolean;
    /** The attempt slot of the host that stays mounted: the unit panel or the Sheet (L547). */
    slot: RecommendationCommandSlot;
    onClose: () => void;
    /** Reads the unit again. A stale answer calls it through "Muat Ulang". */
    onReload: () => void;
    /** The reads that stay mounted after the dialog closes. Their failed refresh shows the saved-but-stale notice. */
    refreshQueryKeys?: RecommendationRefreshKeys;
    onRefreshResult?: RecommendationCommandOptions["onRefreshResult"];
    /** A confirmed save: the host clears the selection of this moment, before the refresh runs (F1-R1-F4). */
    onCommitted?: RecommendationCommandOptions["onCommitted"];
    savedStale?: boolean;
    onRetryRefresh?: () => void;
}
/** A selected unit that the action leaves out, with its cause: the dialog names it before the run (DS-G05, ui.md:326). */
export interface SkippedUnit {
    label: string;
    cause: string;
}
export interface RecommendationDialogProps<TUnit extends RecommendationDialogUnit = RecommendationDialogUnit> extends RecommendationDialogBase {
    units: readonly TUnit[];
    skipped?: readonly SkippedUnit[];
}

/** "1 dari 3 unit dilewati" with each unit and its cause, before a partial run (R3-R1-F12). */
function SkippedSummary({ skipped, taken }: { skipped: readonly SkippedUnit[]; taken: number }) {
    if (skipped.length === 0) return null;
    return (
        <div className="flex flex-col gap-1 text-sm">
            <p role="status" className="font-medium text-foreground">{skipped.length} dari {taken + skipped.length} unit dilewati</p>
            <ul aria-label="Unit yang dilewati" className="flex flex-col gap-0.5 text-muted-foreground">
                {skipped.map((unit) => <li key={`${unit.label}-${unit.cause}`}>{unit.label}: {unit.cause}</li>)}
            </ul>
        </div>
    );
}
export interface RecommendationSingleUnitDialogProps<TUnit extends RecommendationDialogUnit = RecommendationDialogUnit> extends RecommendationDialogBase {
    unit: TUnit;
}

const commandOptions = (props: RecommendationDialogBase, units: readonly RecommendationDialogUnit[]): RecommendationCommandOptions => ({
    slot: props.slot,
    units: units.map(({ unit, lifecycle_id }) => ({ unit, lifecycle_id })),
    refreshQueryKeys: props.refreshQueryKeys,
    onRefreshResult: props.onRefreshResult,
    onCommitted: props.onCommitted,
});

const staleProps = (props: RecommendationDialogBase) => ({ savedStale: props.savedStale, onRetryRefresh: props.onRetryRefresh });

/** The send of a closed dialog never happens: no key, no request. */
const NOT_SENT = { sent: false, reason: "blocked" } as const;

/** True when a 400 or 422 names the field `reason`: only that detail goes to the field, which the form renders (R2-R1-F4). */
const hasReasonIssue = (error: ApiClientError): boolean => {
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) return false;
    return body.details.some((detail: unknown) => {
        if (typeof detail !== "object" || detail === null || !("path" in detail)) return false;
        return detail.path === "reason" || (Array.isArray(detail.path) && detail.path[0] === "reason");
    });
};

/** 422 `RECOMMENDATION_BATCH_TOO_LARGE` after a resend: a sure refusal with the action to reduce the choice (T31, R2-R1-F3). */
const batchTooLargeView = (onReduce: () => void) => (error: ApiClientError): RecommendationFailureView | null =>
    apiErrorCode(error) !== "RECOMMENDATION_BATCH_TOO_LARGE" ? null : {
        terminal: false,
        content: (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{recommendationErrorMessage(error, "reject")}</span>
                    <Button type="button" variant="outline" size="sm" onClick={onReduce}>Kurangi Pilihan</Button>
                </AlertDescription>
            </Alert>
        ),
    };

/* ─── Ajukan ────────────────────────────────────────────────────────────── */

/** PPIC submits one unit (BR5, BR6). A confirmation with the signature preview and no field (DS-F04). */
export function RecommendationSubmitDialog(props: RecommendationSingleUnitDialogProps) {
    const [entry] = useState(props.unit);
    const key = useRecommendationDialogKey(true);
    const outcome = useActionRecommendationSubmit(commandOptions(props, [props.unit]));
    return (
        <RecommendationCommandDialog
            title={`Ajukan Rekomendasi ${entry.label}?`}
            description="WO tidak bisa diubah sampai Manager SC memutuskan."
            action="submit"
            outcome={outcome}
            send={() => key === null
                ? Promise.resolve(NOT_SENT)
                : outcome.submit({ unit: entry.unit, fingerprint: entry.fingerprint, lifecycle_id: entry.lifecycle_id }, key)}
            confirmLabel="Ajukan"
            confirmVariant="default"
            settle={() => ({ toast: `Rekomendasi ${entry.label} diajukan`, result: null })}
            onClose={props.onClose}
            onReload={props.onReload}
            // 422 supplier: the dialog closes and the strip lists each row after the unit read (AC5). Another 422
            // (`RECOMMENDATION_EMPTY`) keeps the dialog with its own text (R2-R1-F11).
            onRejected={(error) => {
                if (recommendationItemRows(error) === null) return false;
                props.onReload();
                props.onClose();
                return true;
            }}
            {...staleProps(props)}
        >
            <OwnSignaturePreview />
        </RecommendationCommandDialog>
    );
}

/* ─── Tolak ─────────────────────────────────────────────────────────────── */

/** Manager SC rejects one or several units with one reason (BR13). The units come from the read, the field is the reason only. */
export function RecommendationRejectDialog(props: RecommendationDialogProps<RecommendationRejectDialogUnit>) {
    const [entries] = useState(props.units);
    const key = useRecommendationDialogKey(true);
    const outcome = useActionRecommendationReject(commandOptions(props, props.units));
    const form = useForm<RecommendationRejectFormValues>({
        resolver: zodResolver(RecommendationRejectFormSchema),
        // A dialog that mounts over a held attempt shows its reason; the form is seeded once at mount (L512).
        defaultValues: { reason: outcome.attempt?.payload.kind === "reject" ? outcome.attempt.payload.body.reason : "" },
    });
    const single = entries.length === 1;
    const uncertain = outcome.status === "uncertain" || Boolean(outcome.resending);
    const limitReason = signedActionLimitReason(entries);
    return (
        <RecommendationCommandDialog
            title={single ? `Tolak Rekomendasi ${entries[0]!.label}?` : `Tolak ${entries.length} unit Rekomendasi?`}
            description="PPIC mengubah rekomendasi, lalu mengajukannya lagi."
            action="reject"
            outcome={outcome}
            formMethods={form}
            confirmDisabled={limitReason !== null}
            confirmDisabledReason={limitReason}
            renderFailure={batchTooLargeView(props.onClose)}
            send={() => key === null
                ? Promise.resolve(NOT_SENT)
                : outcome.submit(toRecommendationRejectRequest(entries, form.getValues()), key)}
            confirmLabel="Tolak"
            confirmVariant="destructive"
            settle={(response) => {
                const settled = settleRecommendationResult({ action: "reject", response });
                // One unit that PPIC must revise: the toast names the unit. Several units: the count of the run (G5).
                return single && response.rejected_count === 1
                    ? { ...settled, toast: `Rekomendasi ${entries[0]!.label} ditolak. Menunggu revisi PPIC` }
                    : settled;
            }}
            onClose={props.onClose}
            onReload={props.onReload}
            // A 400 or 422 detail on the reason reaches the field (FF06); every other refusal, also a detail on the units that
            // the form does not render, keeps the shared message (R2-R1-F4).
            onRejected={(error: ApiClientError) => hasReasonIssue(error) && handleApiFormError(error, form.setError)}
            {...staleProps(props)}
        >
            <SkippedSummary skipped={props.skipped ?? []} taken={entries.length} />
            <TextareaForm
                name="reason"
                control={form.control}
                label="Alasan"
                required
                maxLength={500}
                lengthOf={normalizedTextLength}
                readOnly={uncertain || outcome.isSaving}
                error={form.formState.errors.reason}
            />
        </RecommendationCommandDialog>
    );
}

/* ─── Konfirmasi Kosong ─────────────────────────────────────────────────── */

/** Manager SC confirms the empty units of one month (BR14). The text names the effect: no Draft PO. */
export function RecommendationConfirmEmptyDialog(props: RecommendationDialogProps) {
    const [entries] = useState(props.units);
    const key = useRecommendationDialogKey(true);
    const outcome = useActionRecommendationConfirmEmpty(commandOptions(props, props.units));
    const first = entries[0]!;
    const limitReason = signedActionLimitReason(entries);
    return (
        <RecommendationCommandDialog
            title={entries.length === 1
                ? `Konfirmasi ${first.label} kosong?`
                : `Konfirmasi ${entries.length} unit kosong ${formatSignOffPeriod(first.unit.month, first.unit.year)}?`}
            description={props.responsive ? "Tidak ada WO dengan jumlah di atas nol. Draft PO tidak akan dibuat." : "Tidak ada Draft PO yang dibuat."}
            action="confirm-empty"
            outcome={outcome}
            confirmDisabled={limitReason !== null}
            confirmDisabledReason={limitReason}
            renderFailure={batchTooLargeView(props.onClose)}
            send={() => key === null
                ? Promise.resolve(NOT_SENT)
                : outcome.submit({ units: entries.map(({ unit, fingerprint, lifecycle_id }) => ({ unit, fingerprint, lifecycle_id })) }, key)}
            confirmLabel="Konfirmasi Kosong"
            confirmVariant="default"
            settle={(response) => settleRecommendationResult({ action: "confirm-empty", response })}
            onClose={props.onClose}
            onReload={props.onReload}
            {...staleProps(props)}
        >
            <SkippedSummary skipped={props.skipped ?? []} taken={entries.length} />
            <OwnSignaturePreview />
        </RecommendationCommandDialog>
    );
}

/* ─── Mulai Revisi ──────────────────────────────────────────────────────── */

// The action of Purchase for a PO that blocks a revise, by its status (ui.md → Mulai Revisi dialog).
const BLOCKING_PO_ACTION: Record<string, RecommendationBlockerActionDTO> = {
    DRAFT: "DELETE_DRAFT_WITH_REASON",
    PENDING_APPROVAL: "REQUEST_CORRECTION_THEN_DELETE",
};
const blockingPoAction = (status: string): string => BLOCKER_ACTION_TEXT[BLOCKING_PO_ACTION[status] ?? "CANCEL_PO_QTY"];

const failureOfOpenPo = (error: ApiClientError): RecommendationFailureView | null => {
    const pos = recommendationBlockingPos(error);
    if (pos === null) return null;
    return {
        terminal: true,
        content: (
            <div className="flex flex-col gap-2">
                <Alert variant="destructive">
                    <AlertDescription>Revisi belum bisa dimulai. PO berikut masih punya qty terbuka.</AlertDescription>
                </Alert>
                <ul aria-label="PO yang menahan revisi" className="flex flex-col gap-2 text-sm">
                    {groupPosBySlug(pos).map(({ po, lines }) => (
                        <li key={po.po_slug} className="flex flex-col gap-0.5 rounded-md border border-border p-2">
                            <span className="font-medium text-foreground">{poHeadline(po)}</span>
                            {lines.length === 1
                                ? <span className="text-muted-foreground">Status {purchaseOrderStatusLabel(po.status)}, {lineQuantityText(po)}</span>
                                : (
                                    <>
                                        <span className="text-muted-foreground">Status {purchaseOrderStatusLabel(po.status)}</span>
                                        {lines.map((line, index) => <span key={index} className="text-muted-foreground">{lineQuantityText(line)}</span>)}
                                    </>
                                )}
                            <span className="text-muted-foreground">Pemilik: {BLOCKER_OWNER_LABELS.PURCHASE}. Aksi: {blockingPoAction(po.status)}.</span>
                        </li>
                    ))}
                </ul>
            </div>
        ),
    };
};

/** PPIC starts a revision of an approved unit (BR15, BR16). It ends two signatures that cannot return (DS-M03). */
export function RecommendationReviseDialog(props: RecommendationSingleUnitDialogProps<RecommendationReviseDialogUnit>) {
    const [entry] = useState(props.unit);
    const key = useRecommendationDialogKey(true);
    const outcome = useActionRecommendationRevise(commandOptions(props, [props.unit]));
    return (
        <RecommendationCommandDialog
            title={`Mulai revisi Rekomendasi ${entry.label}?`}
            description="Tanda tangan PPIC dan Manager SC berakhir dan tersimpan di riwayat. WO bisa diubah lagi."
            action="revise"
            outcome={outcome}
            send={() => key === null
                ? Promise.resolve(NOT_SENT)
                : outcome.submit({ unit: entry.unit, approver_sign_off_id: entry.approver_sign_off_id }, key)}
            confirmLabel="Mulai Revisi"
            confirmVariant="default"
            settle={() => ({ toast: `Revisi Rekomendasi ${entry.label} dimulai`, result: null })}
            onClose={props.onClose}
            onReload={props.onReload}
            renderFailure={failureOfOpenPo}
            {...staleProps(props)}
        />
    );
}

/* ─── The dialogs of the unit panel ─────────────────────────────────────── */

/**
 * The dialogs that the unit panel opens for its five actions (the four of T55 and "Setujui" of T56). The panel gives the
 * open action and the attempt slot; each dialog mounts only while its action is open, so one open is one key.
 */
export function RecommendationSignedDialogs({ responsive, action, view, slot, onClose, onReload, refreshQueryKeys }: RecommendationPanelDialogContext) {
    const base = { responsive, slot, onClose, onReload, refreshQueryKeys };
    const unit: RecommendationDialogUnit = {
        unit: view.unit, label: view.label, fingerprint: view.fingerprint, lifecycle_id: view.lifecycle_id, work_order_count: view.totals.work_order_count,
    };
    switch (action) {
        case "submit":
            return <RecommendationSubmitDialog {...base} unit={unit} />;
        case "confirm-empty":
            return <RecommendationConfirmEmptyDialog {...base} units={[unit]} />;
        case "reject":
            return view.maker ? <RecommendationRejectDialog {...base} units={[{ ...unit, maker_sign_off_id: view.maker.sign_off_id }]} /> : null;
        case "revise":
            return view.approver ? <RecommendationReviseDialog {...base} unit={{ ...unit, approver_sign_off_id: view.approver.sign_off_id }} /> : null;
        case "approve":
            // One unit of the panel: its ready row is built from the unit read, with the maker sign-off id of that read.
            return view.maker ? (
                <RecommendationApproveDialog
                    {...base}
                    scope="selection"
                    ready={[{ ...unit, maker_sign_off_id: view.maker.sign_off_id, work_order_count: view.totals.work_order_count }]}
                    empty={[]}
                />
            ) : null;
        default:
            return null;
    }
}
