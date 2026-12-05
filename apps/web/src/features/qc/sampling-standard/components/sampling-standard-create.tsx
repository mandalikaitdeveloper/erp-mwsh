import { useState } from "react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { PERMISSIONS } from "@/shared/permissions";
import { standardNotice } from "../sampling-standard.labels";
import type { useActionSamplingStandardCreate } from "../use.sampling-standard";
import { SamplingStandardRecovery } from "./sampling-standard-actions";

export function SamplingStandardCreateButton({ busy, disabled, secondary, onCreate }: {
    busy: boolean;
    disabled: boolean;
    secondary?: boolean;
    onCreate: () => void;
}) {
    return <Can perm={PERMISSIONS.qc.samplingStandardManage}>
        <Button size="sm" variant={secondary ? "outline" : "default"} disabled={disabled} onClick={onCreate}>
            {busy ? "Menyimpan..." : "Buat Versi Baru"}
        </Button>
    </Can>;
}

export function SamplingStandardCreateRecovery({ outcome, onResend }: {
    outcome: ReturnType<typeof useActionSamplingStandardCreate>;
    onResend: () => void;
}) {
    const [closed, setClosed] = useState(false);
    const [confirmClose, setConfirmClose] = useState(false);
    if (closed || !outcome.attempt) return <SamplingStandardRecovery outcome={outcome} onResend={onResend} />;

    const requestClose = () => { if (!outcome.isSaving) setConfirmClose(true); };
    return <>
        <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Buat Versi Baru</DialogTitle>
                    <DialogDescription>Periksa status pembuatan draft standar sampling.</DialogDescription>
                </DialogHeader>
                <MutationOutcomeNotice title={standardNotice.uncertain}
                    description={outcome.reloadError ? "Data terbaru gagal dimuat. Coba lagi."
                        : outcome.canResend ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
                        : "Periksa akses untuk melihat data terbaru."}
                    actionLabel={outcome.canResend ? "Periksa Data" : "Periksa Akses"}
                    onAction={() => void outcome.checkData()} disabled={outcome.isSaving} />
                <DialogFooter>
                    <Button size="sm" variant="outline" disabled={outcome.isSaving} onClick={requestClose}>Tutup</Button>
                    {outcome.canResend && <Can perm={PERMISSIONS.qc.samplingStandardManage}>
                        <Button size="sm" disabled={outcome.isSaving} onClick={onResend}>Kirim Ulang</Button>
                    </Can>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
            description="Anda masih dapat memeriksa status dari daftar standar sampling."
            confirmLabel="Tutup" onConfirm={() => setClosed(true)} />
    </>;
}
