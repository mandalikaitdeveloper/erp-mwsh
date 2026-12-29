import { useState } from "react";
import { SIGN_OFF_ERROR_CODE, type ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiErrorCode } from "@/lib/api";
import { RevokeDialog, SignDialog } from "./sign-off-dialogs";
import { SignaturePanel } from "./signature-panel";

/** The approver side ("Diketahui", BR26): the same dialogs, with its own mutations. */
export interface ApproverActionsProps {
    /** The user holds a candidate-approve key mapped to the unit (UX only; the backend decides). */
    canApprove: boolean;
    /** Signs with the maker fingerprint of the last view (BR26). */
    onSign: (fingerprint: string) => Promise<unknown>;
    signPending: boolean;
    signError: unknown;
    onResetSign: () => void;
    onRevoke: () => Promise<unknown>;
    revokePending: boolean;
}

export interface SignOffSectionProps {
    embedded?: boolean;
    view: ResponseSignOffDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    /** The view query fetches now (a reload after a stale conflict). */
    isRefreshing: boolean;
    onReload: () => void;
    canSign: boolean;
    /** For example "Rekomendasi FFO November 2026". */
    unitLabel: string;
    /** Signs with the fingerprint of the last view (BR19). */
    onSign: (fingerprint: string) => Promise<unknown>;
    signPending: boolean;
    signError: unknown;
    onResetSign: () => void;
    onRevoke: () => Promise<unknown>;
    revokePending: boolean;
    approver: ApproverActionsProps;
}

/** Signs with the fingerprint of the view. Without a view nothing is signed and the promise rejects, so no dialog closes as if it had signed. */
const signWithView = (view: ResponseSignOffDTO | undefined, sign: (fingerprint: string) => Promise<unknown>): Promise<unknown> =>
    view ? sign(view.fingerprint) : Promise.reject(new Error("Data rekomendasi belum dimuat"));

/** The panel and its four dialogs. Each feature passes the data and its mutation callbacks. */
export function SignOffSection({
    embedded, view, isLoading, isError, isRefreshing, onReload, canSign, unitLabel, onSign, signPending, signError, onResetSign, onRevoke, revokePending, approver,
}: SignOffSectionProps) {
    const [signOpen, setSignOpen] = useState(false);
    const [revokeOpen, setRevokeOpen] = useState(false);
    const [approverSignOpen, setApproverSignOpen] = useState(false);
    const [approverRevokeOpen, setApproverRevokeOpen] = useState(false);
    const stale = apiErrorCode(signError) === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE;
    const approverStale = apiErrorCode(approver.signError) === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE;

    const changeSignOpen = (open: boolean): void => {
        setSignOpen(open);
        if (!open) onResetSign();
    };
    const reload = (): void => {
        onResetSign();
        onReload();
    };
    const changeApproverSignOpen = (open: boolean): void => {
        setApproverSignOpen(open);
        if (!open) approver.onResetSign();
    };
    const reloadApprover = (): void => {
        approver.onResetSign();
        onReload();
    };

    return (
        <>
            <SignaturePanel
                embedded={embedded}
                view={view}
                isLoading={isLoading}
                isError={isError}
                onRetry={onReload}
                canSign={canSign}
                onSignClick={() => setSignOpen(true)}
                onRevokeClick={() => setRevokeOpen(true)}
                canApprove={approver.canApprove}
                onApproverSignClick={() => setApproverSignOpen(true)}
                onApproverRevokeClick={() => setApproverRevokeOpen(true)}
            />
            <SignDialog
                open={signOpen}
                onOpenChange={changeSignOpen}
                unitLabel={unitLabel}
                stale={stale}
                onReload={reload}
                unavailable={!view}
                onConfirm={() => signWithView(view, onSign)}
                isPending={signPending || isRefreshing}
            />
            <RevokeDialog
                open={revokeOpen}
                onOpenChange={setRevokeOpen}
                unitLabel={unitLabel}
                signerName={view?.signer_name ?? null}
                onConfirm={onRevoke}
                isPending={revokePending}
            />
            <SignDialog
                open={approverSignOpen}
                onOpenChange={changeApproverSignOpen}
                unitLabel={unitLabel}
                asApprover
                stale={approverStale}
                onReload={reloadApprover}
                unavailable={!view}
                onConfirm={() => signWithView(view, approver.onSign)}
                isPending={approver.signPending || isRefreshing}
            />
            <RevokeDialog
                open={approverRevokeOpen}
                onOpenChange={setApproverRevokeOpen}
                unitLabel={unitLabel}
                signerName={view?.approver_sign_off?.signer_name ?? null}
                onConfirm={approver.onRevoke}
                isPending={approver.revokePending}
            />
        </>
    );
}
