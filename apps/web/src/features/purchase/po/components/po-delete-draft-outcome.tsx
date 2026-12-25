import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import type { PoDeleteDraftFlow } from "../use.po-delete-draft";

export const DELETE_UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
export const DELETE_UNCERTAIN_TEXT = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
export const DELETE_GONE_TEXT = "Draft sudah dihapus";

/** The DS-M07 notice of a lost delete answer, with "Periksa Data". It leads the body of the dialog and of the recovery panel (DS-W04). */
export function PoDeleteDraftNotice({ flow }: { flow: PoDeleteDraftFlow }) {
    return (
        <MutationOutcomeNotice
            title={DELETE_UNCERTAIN_TITLE}
            description={flow.identityChanged ? undefined : DELETE_UNCERTAIN_TEXT}
            actionLabel={flow.checking ? "Memeriksa..." : "Periksa Data"}
            onAction={() => void flow.check()}
            disabled={flow.isSending || flow.checking || flow.reloading}
        />
    );
}

/**
 * The outcome of a delete when the detail cannot show its dialog: a refetch answered 404 after a lost answer, or the draft
 * left the DRAFT status. The status, the check, and "Kirim Ulang" stay available (P2-R1-F3).
 */
export function PoDeleteDraftRecovery({ flow, onDeleted }: { flow: PoDeleteDraftFlow; onDeleted: () => void }) {
    if (flow.phase === "gone") {
        return (
            <div className="flex flex-col items-start gap-3">
                <Alert variant="warning"><AlertDescription>{DELETE_GONE_TEXT}</AlertDescription></Alert>
                <Button type="button" size="sm" onClick={onDeleted}>Kembali ke Daftar</Button>
            </div>
        );
    }
    const busy = flow.isSending || flow.checking || flow.reloading;
    return (
        <div className="flex flex-col items-start gap-3">
            <PoDeleteDraftNotice flow={flow} />
            {flow.message && <p role="alert" className="text-sm text-destructive">{flow.message}</p>}
            {flow.canResend && (
                // A resend that commits ends the delete here: the detail is not on screen, so the list is the way on (P2-R2-F4).
                <Button type="button" variant="destructive" size="sm" className="font-bold" disabled={busy} onClick={() => void flow.resend().then((result) => { if (result.kind === "deleted") onDeleted(); })}>
                    {flow.isSending ? "Memproses..." : "Kirim Ulang"}
                </Button>
            )}
        </div>
    );
}
