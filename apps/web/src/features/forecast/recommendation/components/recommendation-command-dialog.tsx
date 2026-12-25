import { useEffect, useState, type ReactNode } from "react";
import { useForm, type FieldValues, type UseFormReturn } from "react-hook-form";
import { useAtomValue, useSetAtom } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { ACT_AS_REASON } from "./recommendation-unit-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import type { CommandOutcomeResult, CommandOutcomeStatus } from "@/hooks/use-command-outcome";
import { errorAtom, notificationAtom } from "@/shared/store";
import { recommendationErrorMessage, isRecommendationStale, type RecommendationErrorAction } from "../recommendation.errors";
import { RecommendationResult, RecommendationUncertain } from "./recommendation-result";
import { recommendationResultToast, shouldOpenRecommendationResult, type RecommendationResultInput } from "./recommendation-result-text";

/** The part of the outcome layer (`useCommandOutcome`) that a signed dialog reads. Every signed hook of T18 satisfies it. */
export interface RecommendationSignedOutcome<TResponse> {
    status: CommandOutcomeStatus;
    reloadError: unknown;
    isSaving: boolean;
    resending: boolean | undefined;
    canResend: boolean;
    firstSendFailure: { key: string; error: ApiClientError } | null;
    postReplayRejection: { key: string; error: ApiClientError } | null;
    resend: () => Promise<CommandOutcomeResult<TResponse>>;
    checkData: () => Promise<boolean>;
    discard: () => boolean;
    acknowledge: (key: string) => boolean;
}

/** What a committed answer does: the success toast (null when its count is 0) and the "Hasil" body (null: close at once). */
export interface RecommendationSettled {
    toast: string | null;
    result: RecommendationResultInput | null;
}

/** The toast and the "Hasil" rule of a multi-unit action (G5, AC60, AC63, AC64): the count decides the toast, a skipped unit opens "Hasil". */
export const settleRecommendationResult = (input: RecommendationResultInput): RecommendationSettled => ({
    toast: recommendationResultToast(input),
    result: shouldOpenRecommendationResult(input) ? input : null,
});

export interface RecommendationFailureView {
    content: ReactNode;
    /** True when the action cannot continue: the footer then holds "Tutup" only. */
    terminal: boolean;
}

interface Props<TResponse, TValues extends FieldValues> {
    title: string;
    description: string;
    action: RecommendationErrorAction;
    outcome: RecommendationSignedOutcome<TResponse>;
    /** The first send, with the `idempotency_key` of this open (FS10). The shell calls `resend` for the later tries. */
    send: () => Promise<CommandOutcomeResult<TResponse>>;
    confirmLabel: string;
    confirmVariant: "default" | "success" | "destructive" | "outline";
    settle: (response: TResponse) => RecommendationSettled;
    onClose: () => void;
    /** Refetches the unit read. "Muat Ulang" of a stale answer calls it, then closes the dialog. */
    onReload: () => void;
    /** Maps a refused request to a field of the form. True when it handled the error. */
    onRejected?: (error: ApiClientError) => boolean;
    /** A dialog-specific view of a refusal (the blocking POs of Mulai Revisi). Null: the shared message applies. */
    renderFailure?: (error: ApiClientError) => RecommendationFailureView | null;
    formMethods?: UseFormReturn<TValues>;
    /** The refresh after a commit failed: the notice shows here while "Hasil" is open, and on the page after "Tutup" (FQ08). */
    savedStale?: boolean;
    onRetryRefresh?: () => void;
    /** Disables the confirm button while the dialog waits for a read or a choice (DS-G05); the reason shows beside it. */
    confirmDisabled?: boolean;
    confirmDisabledReason?: string | null;
    children?: ReactNode;
}

// A request error that shows as a toast, never as an Alert in the dialog (ui.md → Forms: 429, IDEMPOTENCY_CONFLICT, act-as).
const TOAST_CODES: readonly string[] = ["IDEMPOTENCY_CONFLICT", "ACT_AS_BLOCKED"];
const isToastError = (error: ApiClientError): boolean => error.status === 429 || TOAST_CODES.includes(apiErrorCode(error) ?? "");

const UNCERTAIN_CLOSE_TITLE = "Tutup tanpa memastikan status?";
const UNCERTAIN_CLOSE_TEXT = "Periksa data sebelum mengirim lagi agar tidak ganda.";

/**
 * The frame that the four signed dialogs of T55 share (Ajukan, Tolak, Konfirmasi Kosong, Mulai Revisi): the footer, the
 * uncertain outcome with "Kirim Ulang" (DS-M07, FS12), the message split between request errors and unit causes (R37),
 * the toast and "Hasil" rules, and the saved-but-stale notice. The dialog mounts only while open, so one mount is one
 * open and one key. The attempt slot belongs to the host that stays mounted, never to this frame (L547).
 */
export function RecommendationCommandDialog<TResponse, TValues extends FieldValues = FieldValues>({
    title, description, action, outcome, send, confirmLabel, confirmVariant, settle, onClose, onReload, onRejected, renderFailure,
    formMethods, savedStale = false, onRetryRefresh, confirmDisabled = false, confirmDisabledReason = null, children,
}: Props<TResponse, TValues>) {
    const notify = useSetAtom(notificationAtom);
    const setErrorToast = useSetAtom(errorAtom);
    const fallbackForm = useForm<TValues>();
    const methods = formMethods ?? fallbackForm;
    const [hasil, setHasil] = useState<RecommendationResultInput | null>(null);
    const [failure, setFailure] = useState<ApiClientError | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const [checking, setChecking] = useState(false);
    const uncertain = outcome.status === "uncertain" || Boolean(outcome.resending);
    const rejected = outcome.firstSendFailure ?? outcome.postReplayRejection;
    // An act-as session can start while the dialog is open: the four signed actions then neither confirm nor resend (BR19, R3-R2-F1).
    // Mulai Revisi follows its key (Q39).
    const actAsDenied = useAtomValue(isActAsAtom) && action !== "revise";

    useEffect(() => {
        if (!rejected) return;
        // A confirmed refusal: show it, then let the slot go. The unchanged retry keeps its key (BR11).
        const handled = onRejected?.(rejected.error) ?? false;
        if (!handled) {
            if (isToastError(rejected.error)) setErrorToast({ message: recommendationErrorMessage(rejected.error, action) });
            else setFailure(rejected.error);
        }
        outcome.acknowledge(rejected.key);
        // Only a new rejection (a new key) runs this effect again.
    }, [rejected?.key]);

    const finish = (response: TResponse) => {
        const { toast, result } = settle(response);
        if (toast) notify({ title: "Rekomendasi", message: toast });
        if (result) setHasil(result);
        else onClose();
    };
    const run = async () => {
        if (actAsDenied) return;
        setFailure(null);
        try {
            const answer = uncertain ? await outcome.resend() : await send();
            if (answer.sent) finish(answer.response);
        } catch {
            // The outcome layer holds the state: a confirmed refusal shows in `rejected`, a lost answer in `uncertain`.
        }
    };
    const check = async () => {
        setChecking(true);
        try {
            await outcome.checkData();
        } finally {
            setChecking(false);
        }
    };
    const requestClose = () => {
        if (outcome.isSaving || checking) return;
        if (uncertain && hasil === null) setConfirmClose(true);
        else onClose();
    };
    const reload = () => {
        onReload();
        onClose();
    };

    const custom = failure && renderFailure ? renderFailure(failure) : null;
    const terminal = custom?.terminal ?? false;
    const uncertainText = outcome.reloadError instanceof Error ? outcome.reloadError.message : undefined;
    const submit = methods.handleSubmit(() => run());
    const closeLabel = hasil !== null ? "Tutup" : uncertain || terminal ? "Tutup" : "Batal";

    return (
        <>
            <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>{hasil ? "Hasil" : title}</DialogTitle>
                        <DialogDescription>{hasil ? "Ringkasan hasil dan penyebab untuk setiap unit." : description}</DialogDescription>
                    </DialogHeader>
                    {savedStale && onRetryRefresh && (
                        <MutationOutcomeNotice title="Tersimpan, tetapi data gagal dimuat ulang" actionLabel="Coba Lagi" onAction={onRetryRefresh} />
                    )}
                    {hasil ? (
                        <RecommendationResult {...hasil} />
                    ) : (
                        <Form methods={methods} noValidate onSubmit={(event) => { event.preventDefault(); void submit(event); }} className="flex flex-col gap-4">
                            {uncertain && (
                                <>
                                    <RecommendationUncertain description={uncertainText} />
                                    <Button type="button" variant="outline" size="sm" className="self-start" disabled={checking || outcome.isSaving} onClick={() => void check()}>
                                        Periksa Data
                                    </Button>
                                </>
                            )}
                            {!uncertain && failure && (custom ? custom.content : <FailureAlert error={failure} action={action} onReload={reload} />)}
                            {children}
                            <DialogFooter>
                                {!terminal && (actAsDenied || (!uncertain && confirmDisabled && confirmDisabledReason)) && (
                                    <span id="recommendation-confirm-reason" className="mr-auto self-center text-xs text-muted-foreground">{actAsDenied ? ACT_AS_REASON : confirmDisabledReason}</span>
                                )}
                                <Button type="button" variant="outline" size="sm" disabled={outcome.isSaving} onClick={requestClose}>{closeLabel}</Button>
                                {terminal ? null : uncertain ? (
                                    outcome.canResend && (
                                        <Button type="button" size="sm" disabled={outcome.isSaving || checking || actAsDenied} aria-describedby={actAsDenied ? "recommendation-confirm-reason" : undefined} onClick={() => void run()}>Kirim Ulang</Button>
                                    )
                                ) : (
                                    <Button
                                        type="submit" size="sm" variant={confirmVariant}
                                        disabled={outcome.isSaving || checking || confirmDisabled || actAsDenied}
                                        aria-describedby={actAsDenied || (confirmDisabled && confirmDisabledReason) ? "recommendation-confirm-reason" : undefined}
                                    >
                                        {outcome.isSaving ? "Menyimpan..." : confirmLabel}
                                    </Button>
                                )}
                            </DialogFooter>
                        </Form>
                    )}
                    {hasil && (
                        <DialogFooter>
                            <Button type="button" size="sm" onClick={onClose}>Tutup</Button>
                        </DialogFooter>
                    )}
                </DialogContent>
            </Dialog>
            <ConfirmDialog
                open={confirmClose}
                onOpenChange={setConfirmClose}
                title={UNCERTAIN_CLOSE_TITLE}
                description={UNCERTAIN_CLOSE_TEXT}
                confirmLabel="Tutup"
                cancelLabel="Batal"
                onConfirm={() => {
                    // A send that runs cannot be discarded: the dialog stays open until the answer arrives.
                    if (!outcome.discard()) return;
                    setConfirmClose(false);
                    onClose();
                }}
            />
        </>
    );
}

/** The Alert of a refused request. A stale sign-off or a wrong stage offers "Muat Ulang" (ui.md → Forms). */
function FailureAlert({ error, action, onReload }: { error: ApiClientError; action: RecommendationErrorAction; onReload: () => void }) {
    return (
        <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
                <span>{recommendationErrorMessage(error, action)}</span>
                {isRecommendationStale(error) && (
                    <Button type="button" variant="outline" size="sm" onClick={onReload}>Muat Ulang</Button>
                )}
            </AlertDescription>
        </Alert>
    );
}
