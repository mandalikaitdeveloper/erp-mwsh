import { Button } from "@/components/ui/button";

type PoFormFooterProps = {
    /** "Buat Draf" before the first save, "Simpan Draf" after it (DS-W01, BR7). */
    saveLabel: "Buat Draf" | "Simpan Draf";
    pending: boolean;
    /** True while a stale-version notice waits for a reload. */
    blocked: boolean;
    /** Hidden without the order key of the category. */
    canSubmit: boolean;
    /** A submit cause of BR10 still holds: the button stays disabled, as on the detail (BB74). */
    submitBlocked: boolean;
    onCancel: () => void;
    onPreview?: () => void;
    onSubmitApproval: () => void;
};

/**
 * Left to right: Batal, Pratinjau PO, the save, and "Ajukan Persetujuan" as the one primary action (DS-B01).
 * The save button is the submit button of the form, so Enter in a field saves the draft.
 */
export function PoFormFooter({ saveLabel, pending, blocked, canSubmit, submitBlocked, onCancel, onPreview, onSubmitApproval }: PoFormFooterProps) {
    const busy = pending || blocked;
    return (
        // Match the sticky inset to the shell's responsive main padding so the footer meets the scrollport edge.
        <footer className="sticky -bottom-4 z-10 -mb-4 flex w-full min-w-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-background px-4 py-3 md:-bottom-6 md:-mb-6">
            <Button type="button" variant="ghost" onClick={onCancel}>Batal</Button>
            <Button type="button" variant="outline" disabled={onPreview === undefined} onClick={onPreview}>Pratinjau PO</Button>
            <Button type="submit" variant="outline" disabled={busy}>{pending ? "Menyimpan..." : saveLabel}</Button>
            {canSubmit && <Button type="button" disabled={busy || submitBlocked} onClick={onSubmitApproval}>Ajukan Persetujuan</Button>}
        </footer>
    );
}
