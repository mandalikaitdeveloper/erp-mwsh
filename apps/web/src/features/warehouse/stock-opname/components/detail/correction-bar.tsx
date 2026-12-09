import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
    count: number;
    reason: string;
    onReasonChange: (value: string) => void;
    onCancel: () => void;
    onSave: () => void;
    saving: boolean;
    uncertain?: boolean;
    onResend?: () => void;
    saveLabel?: string;
}

export function CorrectionBar({ count, reason, onReasonChange, onCancel, onSave, saving, uncertain, onResend, saveLabel = "Simpan koreksi" }: Props) {
    const [error, setError] = useState(false);
    return <div className="sticky bottom-0 z-10 flex flex-wrap items-end gap-3 border border-border bg-card p-4 shadow-md">
        <span>{count} baris diubah</span>
        <div className="min-w-48 flex-1">
            <Label htmlFor="correction-reason">Alasan koreksi <span aria-hidden="true">*</span></Label>
            <Textarea id="correction-reason" value={reason} disabled={saving || uncertain} onChange={(event) => { onReasonChange(event.target.value); setError(false); }} />
            {error && <p role="alert" className="text-sm text-destructive">Alasan koreksi wajib diisi</p>}
        </div>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>Batal</Button>
        {uncertain ? <Button type="button" onClick={onResend} disabled={saving}>Kirim Ulang</Button> : <Button type="button" disabled={!count || saving} onClick={() => { if (!reason.trim()) { setError(true); return; } onSave(); }}>{saving ? "Menyimpan..." : saveLabel}</Button>}
    </div>;
}

import { useSetAtom } from "jotai";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { useActionCorrectStockOpnameCounts, type StockOpnameCorrectionSlot } from "@/features/warehouse/stock-opname/use.stock-opname";
import { buildValidatedCountRows, mapCountRowServerErrors } from "./count-helpers";
import type { CountDraftMap } from "./item-columns";

interface ModeProps {
    slug: string;
    drafts: CountDraftMap;
    /** The page owns the reason, so it survives "Tutup" together with the drafts and the attempt. */
    reason: string;
    onReasonChange: (value: string) => void;
    /** Discards the drafts and leaves the mode. */
    onCancel: () => void;
    /** Leaves the mode and keeps the drafts, the reason, and the uncertain attempt. */
    onClose: () => void;
    onSaved: () => void;
    onErrors: (errors: Record<string, string>) => void;
    onLockChange: (locked: boolean) => void;
    /** The page owns the attempt slot, so an uncertain attempt outlives this bar (FS12). */
    slot?: StockOpnameCorrectionSlot;
}
export function CorrectionModeBar({ slug, drafts, reason, onReasonChange, onCancel, onClose, onSaved, onErrors, onLockChange, slot }: ModeProps) {
    const action = useActionCorrectStockOpnameCounts(slug, slot);
    const notify = useSetAtom(notificationAtom);
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(false);
    const uncertain = action.status === "uncertain" || action.resending;
    useEffect(() => { onLockChange(action.isSaving || uncertain); return () => onLockChange(false); }, [action.isSaving, uncertain, onLockChange]);
    useEffect(() => { const failure = action.firstSendFailure ?? action.postReplayRejection; if (failure) action.acknowledge(failure.key); }, [action.firstSendFailure, action.postReplayRejection, action.acknowledge]);
    const done = () => { notify({ title: "Stock Opname", message: "Koreksi hitungan disimpan" }); onSaved(); };
    const save = async () => {
        const { validRows, errors } = buildValidatedCountRows(drafts);
        if (Object.keys(errors).length) { onErrors(errors); return; }
        const items = validRows.filter((row) => "line_id" in row);
        try { setError(""); const result = await action.submit({ items, reason: reason.trim() }); if (result.sent) done(); }
        catch (err) { if (err instanceof ApiClientError) { const mapped = mapCountRowServerErrors(err, validRows); if (Object.keys(mapped).length) { onErrors(mapped); return; } setError(err.message); } else setError("Gagal menyimpan koreksi. Coba lagi."); }
    };
    const resend = async () => { try { const result = await action.resend(); if (result.sent) done(); } catch (err) { setError(err instanceof ApiClientError ? err.message : "Gagal mengirim ulang."); } };
    return <>{error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description="Kirim ulang untuk memastikan status." actionLabel="Periksa Data" disabled={action.isSaving} onAction={() => void action.checkData()} />}
        <CorrectionBar count={Object.keys(drafts).length} reason={reason} onReasonChange={onReasonChange} saving={action.isSaving} uncertain={uncertain} onResend={() => void resend()} onSave={() => void save()} onCancel={() => { if (uncertain || Object.keys(drafts).length) setConfirm(true); else onCancel(); }} />
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={uncertain ? "Tutup tanpa memastikan status?" : "Buang perubahan?"} description={uncertain ? "Periksa status opname sebelum mencoba lagi." : "Hitungan yang belum disimpan akan hilang."} confirmLabel={uncertain ? "Tutup" : "Buang"} onConfirm={() => { if (uncertain) onClose(); else onCancel(); }} />
    </>;
}
