import { useState } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { PERMISSIONS } from "@/shared/permissions";
import { QC_SAMPLING_NAME_MAX } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { aqlOptions, levelOptions } from "../sampling-standard.labels";
import {
    SamplingStandardCreateFormSchema, toSamplingStandardCreateRequest, type SamplingStandardCreateFormValues,
} from "../sampling-standard.schema";
import type { useActionSamplingStandardCreate } from "../use.sampling-standard";
import { RecoveryNotice } from "./sampling-standard-actions";

export type CreateBody = ReturnType<typeof toSamplingStandardCreateRequest>;
export type CreateSetError = UseFormSetError<SamplingStandardCreateFormValues>;
type CreateOutcome = ReturnType<typeof useActionSamplingStandardCreate>;

export function SamplingStandardCreateButton({ secondary, onOpen }: { secondary?: boolean; onOpen: () => void }) {
    return <Can perm={PERMISSIONS.qc.samplingStandardWrite}>
        <Button size="sm" variant={secondary ? "outline" : "default"} onClick={onOpen}>Buat Versi Baru</Button>
    </Can>;
}

/**
 * "Buat Versi Baru" (ui.md → Buat Versi Baru dialog): three fields, then one create. A lost answer keeps the dialog
 * open with read-only fields and "Kirim Ulang" (DS-M07). The list page owns the attempt, so it survives a close (L472).
 */
export function SamplingStandardCreateDialog({ outcome, onSubmit, onResend, onClose }: {
    outcome: CreateOutcome;
    onSubmit: (body: CreateBody, setError: CreateSetError) => Promise<void>;
    onResend: (setError: CreateSetError) => void;
    onClose: () => void;
}) {
    const form = useForm<SamplingStandardCreateFormValues>({
        resolver: zodResolver(SamplingStandardCreateFormSchema),
        defaultValues: { name: "", aql: null, default_level: "II" },
    });
    const { control, formState: { errors } } = form;
    const [confirmClose, setConfirmClose] = useState(false);
    const uncertain = outcome.status === "uncertain" || outcome.resending;
    const locked = uncertain || outcome.isSaving;
    const requestClose = () => {
        if (outcome.isSaving) return;
        if (uncertain) setConfirmClose(true);
        else onClose();
    };
    return <>
        <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Buat Versi Baru</DialogTitle>
                    <DialogDescription>Matriks draft diisi dari tabel ISO 2859-1 untuk Nilai AQL yang dipilih.</DialogDescription>
                </DialogHeader>
                <Form methods={form} noValidate className="flex flex-col gap-4"
                    onSubmit={form.handleSubmit(values => {
                        const { aql } = values;
                        if (!locked && aql !== null) return onSubmit(toSamplingStandardCreateRequest({ ...values, aql }), form.setError);
                    })}>
                    {uncertain && <RecoveryNotice outcome={outcome} />}
                    {errors.root?.message && <MutationOutcomeNotice title={errors.root.message} />}
                    <InputForm control={control} name="name" label="Nama Versi" required maxLength={QC_SAMPLING_NAME_MAX} readOnly={locked} />
                    <SelectForm control={control} name="aql" label="Nilai AQL" required placeholder="Pilih Nilai AQL"
                        options={aqlOptions} error={errors.aql} disabled={locked} />
                    <SelectForm control={control} name="default_level" label="Level Inspeksi" required
                        options={levelOptions} error={errors.default_level} disabled={locked} />
                    <DialogFooter>
                        {uncertain ? <>
                            <Button type="button" size="sm" variant="outline" disabled={outcome.isSaving} onClick={requestClose}>Tutup</Button>
                            {outcome.canResend && <Button type="button" size="sm" disabled={outcome.isSaving}
                                onClick={() => onResend(form.setError)}>Kirim Ulang</Button>}
                        </> : <>
                            <Button type="button" size="sm" variant="outline" disabled={outcome.isSaving} onClick={requestClose}>Batal</Button>
                            <Button type="submit" size="sm" disabled={outcome.isSaving}>{outcome.isSaving ? "Membuat..." : "Buat"}</Button>
                        </>}
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
        <ConfirmDialog open={confirmClose} onOpenChange={setConfirmClose} title="Tutup tanpa memastikan status?"
            description="Anda masih dapat memeriksa status dari daftar standar sampling."
            confirmLabel="Tutup" onConfirm={onClose} />
    </>;
}
