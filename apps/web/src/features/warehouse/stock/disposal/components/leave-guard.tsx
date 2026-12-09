import { useBlocker } from "@tanstack/react-router";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";

interface LeaveGuardProps {
    /** Read at each leave attempt, so a ref flag set just before an own navigation is seen at once. */
    shouldBlock: () => boolean;
    /** The outcome of the send is not known (FS12): leaving drops the idempotency key and the payload. */
    uncertain: boolean;
    /** The document the page creates, in the status text: "retur outlet", "pemusnahan". */
    subject: string;
}

/**
 * Leave guard of a create page that owns an attempt (FS10, FS12). A lost answer, a leave, and a reopened page would send a
 * new key for a command that may have committed. The dialog asks before the page unmounts (same pattern as the transfer form).
 */
export function LeaveGuard({ shouldBlock, uncertain, subject }: LeaveGuardProps) {
    const blocker = useBlocker({ shouldBlockFn: shouldBlock, enableBeforeUnload: shouldBlock, withResolver: true });
    return (
        <ConfirmDialog open={blocker.status === "blocked"} onOpenChange={(open) => { if (!open) blocker.reset?.(); }}
            title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"}
            description={uncertain ? `Periksa status ${subject} sebelum mencoba lagi.` : "Perubahan yang belum disimpan akan hilang."}
            confirmLabel={uncertain ? "Tutup" : "Buang"} variant="destructive" onConfirm={() => blocker.proceed?.()} />
    );
}
