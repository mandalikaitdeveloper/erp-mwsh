import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { QueryKey } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TextareaForm } from "@/components/ui/form/text.area";
import { formatQuantity } from "@/lib/utils";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { handleApiFormError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import type { RecommendationBlockerActionDTO, RecommendationUnitRefDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    RecommendationRejectFormSchema,
    toRecommendationRejectRequest,
    type RecommendationRejectFormValues,
} from "../recommendation-reject-form.schema";
import { recommendationBlockingPos } from "../recommendation.errors";
import {
    useActionRecommendationConfirmEmpty,
    useActionRecommendationReject,
    useActionRecommendationRevise,
    useActionRecommendationSubmit,
    useRecommendationDialogKey,
    type RecommendationCommandOptions,
    type RecommendationCommandSlot,
} from "../use.recommendation";
import { BLOCKER_ACTION_TEXT, BLOCKER_OWNER_LABELS } from "./blocker-text";
import { RecommendationApproveDialog } from "./recommendation-approve-dialog";
import { RecommendationCommandDialog, settleRecommendationResult, type RecommendationFailureView } from "./recommendation-command-dialog";
import { RecommendationSignaturePreview } from "./recommendation-signature-preview";
import type { RecommendationPanelDialogContext } from "./recommendation-unit-panel";

/** One unit of a dialog, as the last read showed it (the fingerprint and lifecycle id of that read, L461). */
export interface RecommendationDialogUnit {
    unit: RecommendationUnitRefDTO;
    label: string;
    fingerprint: string;
    lifecycle_id: string | null;
}
export type RecommendationRejectDialogUnit = RecommendationDialogUnit & { maker_sign_off_id: string };
export type RecommendationReviseDialogUnit = RecommendationDialogUnit & { approver_sign_off_id: string };

export interface RecommendationDialogBase {
    /** The attempt slot of the host that stays mounted: the unit panel or the Sheet (L547). */
    slot: RecommendationCommandSlot;
    onClose: () => void;
    /** Reads the unit again. A stale answer calls it through "Muat Ulang". */
    onReload: () => void;
    /** The reads that stay mounted after the dialog closes. Their failed refresh shows the saved-but-stale notice. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
    savedStale?: boolean;
    onRetryRefresh?: () => void;
}
export interface RecommendationDialogProps<TUnit extends RecommendationDialogUnit = RecommendationDialogUnit> extends RecommendationDialogBase {
    units: readonly TUnit[];
}
export interface RecommendationSingleUnitDialogProps<TUnit extends RecommendationDialogUnit = RecommendationDialogUnit> extends RecommendationDialogBase {
    unit: TUnit;
}

const commandOptions = (props: RecommendationDialogBase, units: readonly RecommendationDialogUnit[]): RecommendationCommandOptions => ({
    slot: props.slot,
    units: units.map(({ unit, lifecycle_id }) => ({ unit, lifecycle_id })),
    refreshQueryKeys: props.refreshQueryKeys,
    onRefreshResult: props.onRefreshResult,
});

const staleProps = (props: RecommendationDialogBase) => ({ savedStale: props.savedStale, onRetryRefresh: props.onRetryRefresh });

/** The send of a closed dialog never happens: no key, no request. */
const NOT_SENT = { sent: false, reason: "blocked" } as const;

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
            // 422 supplier: the dialog closes and the strip lists each row after the unit read (AC5).
            onRejected={(error) => {
                if (error.status !== 422) return false;
                props.onReload();
                props.onClose();
                return true;
            }}
            {...staleProps(props)}
        >
            <RecommendationSignaturePreview />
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
    return (
        <RecommendationCommandDialog
            title={single ? `Tolak Rekomendasi ${entries[0]!.label}?` : `Tolak ${entries.length} unit Rekomendasi?`}
            description="PPIC mengubah rekomendasi, lalu mengajukannya lagi."
            action="reject"
            outcome={outcome}
            formMethods={form}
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
            // A 400 or 422 detail on the reason reaches the field (FF06); every other refusal keeps the shared message.
            onRejected={(error: ApiClientError) => handleApiFormError(error, form.setError)}
            {...staleProps(props)}
        >
            <TextareaForm
                name="reason"
                control={form.control}
                label="Alasan"
                required
                maxLength={500}
                readOnly={uncertain}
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
    return (
        <RecommendationCommandDialog
            title={entries.length === 1
                ? `Konfirmasi ${first.label} kosong?`
                : `Konfirmasi ${entries.length} unit kosong ${formatSignOffPeriod(first.unit.month, first.unit.year)}?`}
            description="Tidak ada Draft PO yang dibuat."
            action="confirm-empty"
            outcome={outcome}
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
            <RecommendationSignaturePreview />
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
                    {pos.map((po) => (
                        <li key={po.po_slug} className="flex flex-col gap-0.5 rounded-md border border-border p-2">
                            <span className="font-medium text-foreground">{po.po_number ?? "Draft"} — {po.supplier_name}</span>
                            <span className="text-muted-foreground">Status {po.status}, qty terbuka {formatQuantity(po.open_qty)}</span>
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
export function RecommendationSignedDialogs({ action, view, slot, onClose, onReload, refreshQueryKeys, onRefreshResult, savedStale, onRetryRefresh }: RecommendationPanelDialogContext) {
    const base = { slot, onClose, onReload, refreshQueryKeys, onRefreshResult, savedStale, onRetryRefresh };
    const unit: RecommendationDialogUnit = { unit: view.unit, label: view.label, fingerprint: view.fingerprint, lifecycle_id: view.lifecycle_id };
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
