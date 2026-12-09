import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { StockConditionDTO } from "@erp/shared/enums";
import { RequestItemStockConditionReverseSchema } from "@erp/shared/warehouse/stock/condition/condition.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";
import type { useActionReverseCondition } from "../use.condition";
import { reverseInsufficientMessage } from "../condition-view";
import { adjustOutcomeDescription } from "@/features/warehouse/stock/stock/components/stock-adjust-form";
import { ReverseConditionForm } from "./reverse-condition-form";

const schema = RequestItemStockConditionReverseSchema.pick({ reason: true });
const messages: Record<string, string> = {
    STALE_VERSION: "Dokumen berubah. Muat ulang.",
    STOCK_DOCUMENT_REVERSED: "Dokumen ini sudah dibalik. Muat ulang.",
    STOCK_LOCATION_INVALID: "Gudang pada dokumen ini ada di Sampah. Pulihkan gudang lebih dulu, lalu balik dokumen.",
    STOCK_ITEM_NOT_FOUND: "Item pada dokumen ini ada di Sampah. Pulihkan item lebih dulu, lalu balik dokumen.",
};
// The Warehouse hook and the outlet hook (S7f) share every field except the response of a send: the dialog reads only `sent`.
type SendResult = { sent: boolean };
type Outcome = Omit<ReturnType<typeof useActionReverseCondition>, "submit" | "resend"> & {
    submit: (command: { reason: string; expected_version: number }) => Promise<SendResult>;
    resend: () => Promise<SendResult>;
};
export function ReverseConditionDialog({ documentNumber, version, drainedCondition, outcome, onClose, onCheck, checking = false, checkError = false }: {
    documentNumber: string; version: number;
    /** The condition the reversal takes stock out of: the condition the document put stock in (`to_condition`). */
    drainedCondition: StockConditionDTO;
    outcome: Outcome; onClose: () => void; onCheck: () => Promise<void>; checking?: boolean; checkError?: boolean;
}) {
    const setErrorToast = useSetAtom(errorAtom);
    const setNotification = useSetAtom(notificationAtom);
    const form = useForm<{ reason: string }>({ resolver: zodResolver(schema), defaultValues: { reason: outcome.attempt?.payload.reason ?? "" } });
    const [message, setMessage] = useState<string | null>(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const rejection = outcome.firstSendFailure ?? outcome.postReplayRejection;
    const initialError = useRef(outcome.error);
    useEffect(() => {
        if (outcome.error !== initialError.current && outcome.error instanceof ApiClientError && outcome.error.status === 429) {
            setErrorToast({ message: "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi." });
        }
    }, [outcome.error, setErrorToast]);
    useEffect(() => {
        if (!rejection) return;
        const error = rejection.error;
        const code = apiErrorCode(error);
        if (error.status === 429) { outcome.acknowledge(rejection.key); return; }
        if (code && messages[code]) setMessage(messages[code]);
        else if (code === "STOCK_INSUFFICIENT") setMessage(reverseInsufficientMessage(error, drainedCondition));
        else if (!handleApiFormError(error, (path, issue) => { if (path === "reason") form.setError(path, issue); else setMessage(issue.message ?? "Pembalikan gagal. Coba lagi."); }, { mapPath: (path) => (Array.isArray(path) ? path.join(".") : path) === "reason" ? "reason" : null, onUnmappedIssue: setMessage })) setMessage(error instanceof ApiClientError ? error.message : "Pembalikan gagal. Coba lagi.");
        outcome.acknowledge(rejection.key);
    }, [rejection?.key]);
    const close = () => { if (uncertain) setConfirmClose(true); else onClose(); };
    const confirm = async () => {
        if (uncertain) {
            const result = await outcome.resend();
            if (result.sent) { setNotification({ title: "Berhasil", message: "Dokumen kondisi dibalik" }); onClose(); }
            else throw new Error("Not sent");
            return;
        }
        let valid = false;
        await form.handleSubmit(async ({ reason }) => {
            valid = true;
            setMessage(null);
            const result = await outcome.submit({ reason, expected_version: version });
            if (result.sent) { setNotification({ title: "Berhasil", message: "Dokumen kondisi dibalik" }); onClose(); }
            else throw new Error("Not sent");
        })();
        if (!valid) throw new Error("Invalid form");
    };
    return <>
        <ConfirmDialog open onOpenChange={(open) => { if (!open && !outcome.isSaving && !checking) close(); }} title={`Balik dokumen ${documentNumber}?`}
            description="Dokumen pembalik akan dicatat pada waktu ini." confirmLabel={uncertain ? "Kirim Ulang" : "Balik Dokumen"}
            cancelLabel="Batal" isPending={outcome.isSaving} confirmDisabled={uncertain && !outcome.canResend} onConfirm={confirm}>
            {uncertain && <MutationOutcomeNotice title="Status penyimpanan belum pasti" description={adjustOutcomeDescription(null, outcome.error instanceof ApiClientError && outcome.error.status === 429 ? null : outcome.error)} actionLabel="Periksa Data" disabled={checking || outcome.isSaving} onAction={() => void onCheck()} />}
            {outcome.status === "failure" && outcome.error !== null && !(outcome.error instanceof ApiClientError) && <Alert variant="destructive"><AlertDescription>Pembalikan belum tersimpan. Coba lagi.</AlertDescription></Alert>}
            {checkError && <Alert variant="destructive"><AlertDescription>Data terbaru gagal dimuat. Coba lagi.</AlertDescription></Alert>}
            {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
            <ReverseConditionForm form={form} readOnly={uncertain || outcome.isSaving} />
        </ConfirmDialog>
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
            description="Periksa status dokumen sebelum membalik lagi agar tidak ganda." confirmLabel="Tutup" cancelLabel="Batal"
            onConfirm={() => { setConfirmClose(false); onClose(); }} />
    </>;
}
