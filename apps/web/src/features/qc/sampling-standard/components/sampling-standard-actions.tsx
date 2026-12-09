import { useState } from "react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { PERMISSIONS } from "@/shared/permissions";
import { formatBusinessDate } from "../../components/qc-ui";
import { standardNotice } from "../sampling-standard.labels";
import type { useActionSamplingStandardPublish } from "../use.sampling-standard";

export type VersionAction = "publish" | "delete";
export type VersionConfirmation = {
    kind: VersionAction;
    expectedVersion: number;
    effectiveFrom: string;
    scope: string;
};
type Outcome = ReturnType<typeof useActionSamplingStandardPublish>;
// The recovery parts read no submit, so every standard write (create included) fits them.
type RecoveryOutcome = Pick<Outcome, "reloadError" | "attempt" | "canResend" | "checkData" | "isSaving">;
// The removed manage key allowed every draft write; a holder of both new keys keeps that until the actions split by key.
const draftWriteKeys = [PERMISSIONS.qc.samplingStandardWrite, PERMISSIONS.qc.samplingStandardPublish];

export function SamplingStandardActions({ onOpen, onEdit }: { onOpen: (kind: VersionAction) => void; onEdit: () => void }) {
    return (
        <Can allOf={draftWriteKeys}>
            <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onOpen("publish")}>Terbitkan</Button>
                <Button size="sm" variant="outline" onClick={onEdit}>Ubah</Button>
                <Button size="sm" variant="destructive" onClick={() => onOpen("delete")}>Hapus Draft</Button>
            </div>
        </Can>
    );
}

export function RecoveryNotice({ outcome }: { outcome: RecoveryOutcome }) {
    const description = outcome.reloadError ? "Data terbaru gagal dimuat. Coba lagi."
        : !outcome.attempt ? "Sesi berubah. Muat ulang halaman."
        : outcome.canResend ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
        : "Periksa akses untuk melihat data terbaru.";
    return <MutationOutcomeNotice title={standardNotice.uncertain} description={description}
        actionLabel={outcome.canResend ? "Periksa Data" : "Periksa Akses"}
        onAction={() => void outcome.checkData()} disabled={outcome.isSaving} />;
}

function ResendButton({ outcome, onResend }: { outcome: RecoveryOutcome; onResend: () => void }) {
    return outcome.canResend && <Can allOf={draftWriteKeys}>
        <Button size="sm" disabled={outcome.isSaving} onClick={onResend}>Kirim Ulang</Button>
    </Can>;
}

export function SamplingStandardRecovery({ outcome, onResend }: { outcome: RecoveryOutcome; onResend: () => void }) {
    return <div className="flex flex-col items-stretch gap-2">
        <RecoveryNotice outcome={outcome} />
        <div className="self-end"><ResendButton outcome={outcome} onResend={onResend} /></div>
    </div>;
}

export function SamplingStandardActionDialog({ confirmation, outcome, uncertain, onSubmit, onResend, onClose }: {
    confirmation: VersionConfirmation;
    outcome: Outcome;
    uncertain: boolean;
    onSubmit: () => void;
    onResend: () => void;
    onClose: () => void;
}) {
    const [confirmClose, setConfirmClose] = useState(false);
    const publish = confirmation.kind === "publish";
    const title = publish ? "Terbitkan standar sampling?" : "Hapus draft standar sampling?";
    const description = publish
        ? `Versi ini berlaku mulai ${formatBusinessDate(confirmation.effectiveFrom)}. Versi yang terbit tidak dapat diubah atau dihapus.`
        : "Draft yang dihapus tidak dapat dipulihkan.";
    if (!uncertain) {
        const label = publish ? "Terbitkan" : "Hapus";
        return <ConfirmDialog open title={title} description={description}
            variant={publish ? "default" : "destructive"} confirmDisabled={outcome.isSaving}
            confirmLabel={outcome.isSaving ? (publish ? "Menerbitkan..." : "Menghapus...") : label}
            onConfirm={onSubmit} onOpenChange={open => { if (!open) onClose(); }} />;
    }
    const requestClose = () => { if (!outcome.isSaving) setConfirmClose(true); };
    return <>
        <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
                <RecoveryNotice outcome={outcome} />
                <DialogFooter>
                    <Button size="sm" variant="outline" onClick={requestClose} disabled={outcome.isSaving}>Tutup</Button>
                    <ResendButton outcome={outcome} onResend={onResend} />
                </DialogFooter>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
            description="Anda masih dapat memeriksa status dari halaman standar sampling." confirmLabel="Tutup" onConfirm={onClose} />
    </>;
}
