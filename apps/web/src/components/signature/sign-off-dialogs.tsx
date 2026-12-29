import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { OwnSignaturePreview } from "./own-signature-preview";

interface SignDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** For example "Rekomendasi FFO November 2026". */
    unitLabel: string;
    /** A stale conflict came back: the dialog stays open with an Alert and a reload button. */
    stale: boolean;
    onReload: () => void;
    /** Rejects on a failed sign, so the dialog stays open. */
    onConfirm: () => Promise<unknown>;
    isPending: boolean;
    /** The approver signs "Diketahui" (BR26): the title says so. */
    asApprover?: boolean;
    /** The unit view (with the fingerprint) is not loaded: nothing can be signed, the dialog offers a reload. */
    unavailable?: boolean;
}

// removed in T30 with the candidates feature
export function SignDialog({ open, onOpenChange, unitLabel, stale, onReload, onConfirm, isPending, asApprover = false, unavailable = false }: SignDialogProps) {
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title={`Tandatangani ${unitLabel}?${asApprover ? " sebagai Diketahui" : ""}`}
            description="Nama, waktu, dan tanda tangan Anda tampil di layar dan print."
            confirmLabel="Tandatangani"
            isPending={isPending}
            confirmDisabled={unavailable}
            onConfirm={async () => { await onConfirm(); }}
        >
            <div className="flex flex-col gap-3">
                <OwnSignaturePreview />
                {unavailable ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-3">
                            <span>Data rekomendasi tidak dapat dimuat. Muat ulang, lalu tandatangani lagi.</span>
                            <Button type="button" variant="outline" size="sm" onClick={onReload}>Muat ulang</Button>
                        </AlertDescription>
                    </Alert>
                ) : null}
                {stale ? (
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-3">
                            <span>Isi rekomendasi berubah. Muat ulang, lalu tanda tangani lagi.</span>
                            <Button type="button" variant="outline" size="sm" onClick={onReload}>Muat ulang</Button>
                        </AlertDescription>
                    </Alert>
                ) : null}
            </div>
        </ConfirmDialog>
    );
}

interface RevokeDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    unitLabel: string;
    /** The name on the signature that the revoke removes. */
    signerName: string | null;
    onConfirm: () => Promise<unknown>;
    isPending: boolean;
}

// removed in T30 with the candidates feature
export function RevokeDialog({ open, onOpenChange, unitLabel, signerName, onConfirm, isPending }: RevokeDialogProps) {
    return (
        <ConfirmDialog
            open={open}
            onOpenChange={onOpenChange}
            title={`Batalkan tanda tangan ${unitLabel}?`}
            description={`Tanda tangan ${signerName ?? "ini"} tidak lagi tampil di layar dan print.`}
            confirmLabel="Batalkan tanda tangan"
            variant="destructive"
            isPending={isPending}
            onConfirm={async () => { await onConfirm(); }}
        />
    );
}
