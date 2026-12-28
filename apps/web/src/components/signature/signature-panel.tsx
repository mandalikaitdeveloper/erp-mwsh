import { useState } from "react";
import type { ApproverSignOffDTO, ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignatureImageRetry } from "@/features/me/signature/use.signature";
import { StagePill } from "./stage-pill";
import { NOT_ALL_APPROVED_HINT, signatureActions } from "./unit-stage";
import { ACKNOWLEDGER_CAPTION, ACKNOWLEDGER_TITLE, APPROVER_TITLE, DIRECTOR_CAPTION, SIGNER_TITLE, STALE_NOTE, UNSIGNED_NOTE, formatSignatureDate, safeSignatureSrc, type SignerSource } from "@/lib/utils/print-signature";

type ImageRefetch = () => void | Promise<unknown>;

interface SignatureBoxProps {
    title: string;
    name?: string | null;
    at?: Date | null;
    imageUrl?: string | null;
    /** Identity of the image for the retry guard: a new presigned URL after a refetch is the same image. */
    imageKey: string;
    note?: string;
    withTime?: boolean;
    onImageRefetch: ImageRefetch;
}

/** One box: title, image, name, time. A failed image refetches once, then shows a text (use.signature.ts). */
function SignatureBox({ title, name, at, imageUrl, imageKey, note, withTime, onImageRefetch }: SignatureBoxProps) {
    const src = safeSignatureSrc(imageUrl);
    const [unavailable, setUnavailable] = useState<{ imageKey: string; src: string }>();
    const { imageFailed, onImageError, resetImageRetry } = useSignatureImageRetry(imageKey, () => {
        // An unchanged URL does not fire a second image error after the read finishes.
        const refresh = onImageRefetch();
        if (refresh && src) {
            const markUnavailable = () => setUnavailable({ imageKey, src });
            void refresh.then(markUnavailable, markUnavailable);
        }
    });
    const failed = imageFailed || (unavailable?.imageKey === imageKey && unavailable.src === src);

    return (
        <div className="flex flex-col items-center gap-1 rounded-md border border-border bg-card p-3 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{title}</p>
            <div className="flex h-12 items-center justify-center">
                {src && !failed ? (
                    <img src={src} alt={`Tanda tangan ${name ?? ""}`.trim()} onError={onImageError} onLoad={resetImageRetry} className="max-h-12 max-w-full object-contain" />
                ) : src ? (
                    <p className="text-xs text-muted-foreground">TTD tidak dapat dimuat</p>
                ) : null}
            </div>
            {name ? <p className="text-sm font-semibold text-foreground">{name}</p> : null}
            {at ? <p className="text-xs text-muted-foreground">{formatSignatureDate(at, withTime === true)}</p> : null}
            {note ? <p className="text-xs italic text-muted-foreground">{note}</p> : null}
        </div>
    );
}

interface MakerBoxProps {
    view: SignerSource & { signer_email?: string | null };
    onImageRefetch: ImageRefetch;
}

/** "Dibuat Oleh": the sign-off of the unit (name, image, time), or the unsigned or stale text. Shared by the Recommendation panel and the candidates card. */
export function MakerBox({ view, onImageRefetch }: MakerBoxProps) {
    if (view.status === "VALID") {
        return (
            <SignatureBox
                title={SIGNER_TITLE}
                name={view.signer_name}
                at={view.signed_at}
                imageUrl={view.signature_url}
                imageKey={`${view.signer_email ?? view.signer_name ?? ""}|${view.signed_at?.toISOString() ?? ""}`}
                withTime
                onImageRefetch={onImageRefetch}
            />
        );
    }
    return <SignatureBox title={SIGNER_TITLE} imageKey="unsigned" note={view.status === "STALE" ? STALE_NOTE : UNSIGNED_NOTE} onImageRefetch={onImageRefetch} />;
}

interface ApproverBoxesProps {
    /** The approver sign-off of the unit (BR15, BR26); null shows the role caption. */
    approverSignOff: ApproverSignOffDTO | null;
    onImageRefetch: ImageRefetch;
}

/** "Diketahui Oleh" (the approver sign-off) and "Disetujui Oleh" (fixed text). The candidates card uses this part alone. */
export function ApproverBoxes({ approverSignOff, onImageRefetch }: ApproverBoxesProps) {
    return (
        <>
            {approverSignOff ? (
                <SignatureBox
                    title={ACKNOWLEDGER_TITLE}
                    name={approverSignOff.signer_name}
                    at={approverSignOff.signed_at}
                    imageUrl={approverSignOff.signature_url}
                    imageKey={`${approverSignOff.signer_name}|${approverSignOff.signed_at.toISOString()}`}
                    withTime
                    onImageRefetch={onImageRefetch}
                />
            ) : (
                <SignatureBox title={ACKNOWLEDGER_TITLE} imageKey="no-approver" note={ACKNOWLEDGER_CAPTION} onImageRefetch={onImageRefetch} />
            )}
            <SignatureBox title={APPROVER_TITLE} imageKey="director" note={DIRECTOR_CAPTION} onImageRefetch={onImageRefetch} />
        </>
    );
}

export interface SignaturePanelProps {
    view: ResponseSignOffDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: ImageRefetch;
    /** The user holds the sign key of the unit (UX only; the backend decides). */
    canSign: boolean;
    onSignClick: () => void;
    onRevokeClick: () => void;
    /** The user holds a candidate-approve key mapped to the unit (UX only; the backend decides). */
    canApprove: boolean;
    onApproverSignClick: () => void;
    onApproverRevokeClick: () => void;
}

/** The signer box, the approver boxes, and the sign and revoke buttons of one Recommendation unit (ui.md → Signature panel). */
export function SignaturePanel({ view, isLoading, isError, onRetry, canSign, onSignClick, onRevokeClick, canApprove, onApproverSignClick, onApproverRevokeClick }: SignaturePanelProps) {
    const actions = view ? signatureActions({ stage: view.stage, allApproved: view.all_approved, canSign, canApprove }) : { maker: null, approver: null };
    return (
        <section aria-label="Tanda tangan" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">Tanda tangan</h3>
                {view && !isLoading && !isError ? <StagePill stage={view.stage} /> : null}
            </div>
            {isLoading ? (
                <div aria-label="Memuat tanda tangan" aria-busy="true" className="grid gap-3 sm:grid-cols-3">
                    <Skeleton className="h-28 w-full" />
                    <Skeleton className="h-28 w-full" />
                    <Skeleton className="h-28 w-full" />
                </div>
            ) : isError || !view ? (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                        <span>Tanda tangan tidak dapat dimuat</span>
                        <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button>
                    </AlertDescription>
                </Alert>
            ) : (
                <>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <MakerBox view={view} onImageRefetch={onRetry} />
                        <ApproverBoxes approverSignOff={view.approver_sign_off} onImageRefetch={onRetry} />
                    </div>
                    {actions.maker || actions.approver ? (
                        <div className="flex flex-wrap items-center gap-2">
                            {actions.maker === "sign" ? <Button type="button" variant="outline" size="sm" onClick={onSignClick}>Tandatangani</Button> : null}
                            {actions.maker === "revoke" ? <Button type="button" variant="ghost" size="sm" onClick={onRevokeClick}>Batalkan tanda tangan</Button> : null}
                            {actions.approver === "sign" ? <Button type="button" variant="outline" size="sm" onClick={onApproverSignClick}>Tandatangani (Diketahui)</Button> : null}
                            {actions.approver === "sign-disabled" ? (
                                <>
                                    <Button type="button" variant="outline" size="sm" disabled>Tandatangani (Diketahui)</Button>
                                    <span className="text-xs text-muted-foreground">{NOT_ALL_APPROVED_HINT}</span>
                                </>
                            ) : null}
                            {actions.approver === "revoke" ? <Button type="button" variant="ghost" size="sm" onClick={onApproverRevokeClick}>Batalkan tanda tangan</Button> : null}
                        </div>
                    ) : null}
                </>
            )}
        </section>
    );
}
