import { useCallback, useEffect, useRef, useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { revisionFailureView, type RevisionFailureView } from "../revision-dialog-failure";
import type { PurchaseOrderRevisionCommand, PurchaseOrderRevisionCommandKind, PurchaseOrderRevisionCommandSlot, useActionRevisionApprove } from "../use.revision";

type RevisionOutcome = ReturnType<typeof useActionRevisionApprove>;

interface RunOptions {
    kind: PurchaseOrderRevisionCommandKind;
    outcome: RevisionOutcome;
    slot: PurchaseOrderRevisionCommandSlot;
    onOpenChange: (open: boolean) => void;
    /** Runs once after a confirmed commit: the dialog closes before this, so the toast is the only follow-up. */
    onDone: (response: ResponsePurchaseOrderDTO) => void;
}

/**
 * The send, resend, close, and refusal handling that the three revision dialogs share (DS-M07, FS10, FS12): a lost answer keeps
 * the dialog open with "Kirim Ulang"; a refusal shows as a dialog Alert; a restored attempt closes on its commit.
 */
export function useRevisionDialogRun({ kind, outcome, slot, onOpenChange, onDone }: RunOptions) {
    const [failure, setFailure] = useState<RevisionFailureView | null>(null);
    const [closeConfirm, setCloseConfirm] = useState(false);
    const restoredKey = useRef(outcome.attempt?.key ?? null);
    useEffect(() => {
        if (restoredKey.current !== null && slot.committedKey === restoredKey.current) {
            restoredKey.current = null;
            onOpenChange(false);
        }
    }, [slot.committedKey, onOpenChange]);

    const rejection = outcome.postReplayRejection ?? outcome.firstSendFailure;
    useEffect(() => {
        if (!rejection) return;
        setFailure(revisionFailureView(rejection.error, kind));
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);

    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const finish = (response: ResponsePurchaseOrderDTO) => {
        onOpenChange(false);
        onDone(response);
    };
    const run = async (command: PurchaseOrderRevisionCommand) => {
        setFailure(null);
        try {
            const result = await outcome.submit(command);
            if (result.sent) finish(result.response);
        } catch { /* The slot holds the outcome. */ }
    };
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) finish(result.response);
        } catch { /* The slot holds the outcome. */ }
    };
    const requestClose = useCallback((next: boolean) => {
        if (next) return onOpenChange(true);
        if (outcome.isSaving) return;
        if (uncertain) return setCloseConfirm(true);
        outcome.discard();
        setFailure(null);
        onOpenChange(false);
    }, [onOpenChange, outcome, uncertain]);
    const confirmClose = () => {
        if (outcome.discard()) onOpenChange(false);
    };
    // A failure that is not an ApiClientError (a lost session) has no rejection: read it from the status.
    const statusFailure = outcome.status === "failure" ? revisionFailureView(outcome.error, kind) : null;
    const clearFailure = useCallback(() => setFailure(null), []);
    return { failure: failure ?? statusFailure, clearFailure, uncertain, run, resend, requestClose, closeConfirm, setCloseConfirm, confirmClose };
}
