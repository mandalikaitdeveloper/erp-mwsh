import { useState } from "react";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { reloadPage } from "../reload-page";
import { specialDefaultText, standardNotice } from "../sampling-standard.labels";
import type { useActionSamplingStandardPublish } from "../use.sampling-standard";

/** The confirmed actions: publish cannot be undone, delete destroys data (DS-M03). */
export type VersionAction = "publish" | "delete";
/**
 * Reversible actions run at once and confirm with a toast (ui.md → Confirmations). The first "Jadikan Default Uji Khusus"
 * asks before it runs (special-test AC45); a move of the mark does not.
 */
export type VersionTransition = "set-default" | "set-special-default" | "archive" | "restore";
export type VersionConfirmation = { kind: VersionAction; expectedVersion: number; scope: string };
type Outcome = ReturnType<typeof useActionSamplingStandardPublish>;
// The recovery parts read no submit, so every standard write (create included) fits them.
type RecoveryOutcome = Pick<Outcome, "reloadError" | "attempt" | "canResend" | "checkData" | "isSaving" | "replayUnavailable">;
const { samplingStandardWrite: write, samplingStandardPublish: publish } = PERMISSIONS.qc;
/** The key a resend needs: the same key as the first send of that write. */
export const writeKey = (kind: VersionAction | VersionTransition | "save" | "create"): PermissionKey =>
    kind === "delete" || kind === "save" || kind === "create" ? write : publish;

type MarkFields = Pick<ResponseQCSamplingStandardDTO, "slug" | "is_special_default" | "special_default_slug">;
/**
 * special-test ui.md: the page shows the mark from the current `special_default_slug` of the detail. An answer stored
 * before that change has neither field, so it shows no mark.
 */
export const holdsSpecialDefault = (version: MarkFields): boolean =>
    version.special_default_slug === undefined ? version.is_special_default === true : version.special_default_slug === version.slug;

/**
 * ui.md → Header actions: one primary at most, by status and key. A default version has no "Jadikan Default" and no
 * "Arsipkan" (AC10); the version with the mark "Default Uji Khusus" has no such action and no "Arsipkan" (special-test AC13).
 */
export function SamplingStandardActions({ version, onOpen, onEdit, onTransition }: {
    version: Pick<ResponseQCSamplingStandardDTO, "status" | "is_default"> & MarkFields;
    onOpen: (kind: VersionAction) => void;
    onEdit: () => void;
    onTransition: (kind: VersionTransition) => void;
}) {
    const { has } = usePermissions();
    if (version.status === "DRAFT") {
        return <div className="flex flex-wrap gap-2">
            <Can perm={publish}><Button size="sm" onClick={() => onOpen("publish")}>Terbitkan</Button></Can>
            <Can perm={write}>
                <Button size="sm" variant={has(publish) ? "outline" : "default"} onClick={onEdit}>Ubah</Button>
                <Button size="sm" variant="destructive" onClick={() => onOpen("delete")}>Hapus Draft</Button>
            </Can>
        </div>;
    }
    if (version.status === "ARCHIVED") {
        return <Can perm={publish}><Button size="sm" variant="outline" onClick={() => onTransition("restore")}>Pulihkan</Button></Can>;
    }
    const marked = holdsSpecialDefault(version);
    if (version.is_default && marked) return null;
    // DS-B01: "Jadikan Default" stays the one primary; the mark of the special test is outline (special-test ui.md).
    return <Can perm={publish}>
        <div className="flex flex-wrap gap-2">
            {!version.is_default && <Button size="sm" onClick={() => onTransition("set-default")}>Jadikan Default</Button>}
            {!marked && <Button size="sm" variant="outline" onClick={() => onTransition("set-special-default")}>{specialDefaultText.action}</Button>}
            {!version.is_default && !marked
                && <Button size="sm" variant="outline" onClick={() => onTransition("archive")}>Arsipkan</Button>}
        </div>
    </Can>;
}

type SpecialDefaultConfirmProps = { name: string; onConfirm: () => Promise<void>; onClose: () => void };

/** special-test AC45: the first mark "Default Uji Khusus" asks; the confirm stays busy until the send settles. */
export function SpecialDefaultConfirm({ name, onConfirm, onClose }: SpecialDefaultConfirmProps) {
    return <ConfirmDialog open title={specialDefaultText.question(name)} description={specialDefaultText.description}
        confirmLabel={specialDefaultText.action} onConfirm={onConfirm} onOpenChange={open => { if (!open) onClose(); }} />;
}

export function RecoveryNotice({ outcome }: { outcome: RecoveryOutcome }) {
    // AC32: the server cannot replay this send, so only a page reload shows its result (BR20).
    if (outcome.replayUnavailable) {
        return <MutationOutcomeNotice title={standardNotice.uncertain} description={standardNotice.replayUnavailable}
            actionLabel="Muat Ulang" onAction={reloadPage} />;
    }
    const description = outcome.reloadError ? "Data terbaru gagal dimuat. Coba lagi."
        : !outcome.attempt ? "Sesi berubah. Muat ulang halaman."
        : outcome.canResend ? "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."
        : "Periksa akses untuk melihat data terbaru.";
    return <MutationOutcomeNotice title={standardNotice.uncertain} description={description}
        actionLabel={outcome.canResend ? "Periksa Data" : "Periksa Akses"}
        onAction={() => void outcome.checkData()} disabled={outcome.isSaving} />;
}

function ResendButton({ outcome, perm, onResend }: { outcome: RecoveryOutcome; perm: PermissionKey; onResend: () => void }) {
    return outcome.canResend && <Can perm={perm}>
        <Button size="sm" disabled={outcome.isSaving} onClick={onResend}>Kirim Ulang</Button>
    </Can>;
}

export function SamplingStandardRecovery({ outcome, perm, onResend }: { outcome: RecoveryOutcome; perm: PermissionKey; onResend: () => void }) {
    return <div className="flex flex-col items-stretch gap-2">
        <RecoveryNotice outcome={outcome} />
        <div className="self-end"><ResendButton outcome={outcome} perm={perm} onResend={onResend} /></div>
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
    const isPublish = confirmation.kind === "publish";
    const title = isPublish ? "Terbitkan standar sampling?" : "Hapus draft standar sampling?";
    const description = isPublish ? "Versi yang terbit tidak dapat diubah atau dihapus." : "Draft yang dihapus tidak dapat dipulihkan.";
    if (!uncertain) {
        const label = isPublish ? "Terbitkan" : "Hapus";
        return <ConfirmDialog open title={title} description={description}
            variant={isPublish ? "default" : "destructive"} confirmDisabled={outcome.isSaving}
            confirmLabel={outcome.isSaving ? (isPublish ? "Menerbitkan..." : "Menghapus...") : label}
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
                    <ResendButton outcome={outcome} perm={writeKey(confirmation.kind)} onResend={onResend} />
                </DialogFooter>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
            description="Anda masih dapat memeriksa status dari halaman standar sampling." confirmLabel="Tutup" onConfirm={onClose} />
    </>;
}
