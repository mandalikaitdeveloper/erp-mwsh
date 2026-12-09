import { format } from "date-fns";
import { useForm, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { QCInspectionLevel } from "@erp/shared";
import { QC_SAMPLING_TEXT_MAX, type ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { todayInJakarta } from "@/features/qc/qc-form";
import { samplingStandardFormValues } from "../sampling-standard-form";
import { SamplingStandardFormSchema, toSamplingStandardRequest, type SamplingStandardFormValues } from "../sampling-standard.schema";
import { SamplingStandardMatrixEdit } from "./sampling-standard-matrix-edit";

type Props = {
    version: ResponseQCSamplingStandardDTO;
    uncertain: boolean;
    busy: boolean;
    stale: boolean;
    canResend: boolean;
    onCancel: () => void;
    onSave: (body: ReturnType<typeof toSamplingStandardRequest> | undefined, setError: UseFormSetError<SamplingStandardFormValues>) => Promise<void>;
};

export function SamplingStandardEditForm({ version, uncertain, busy, stale, canResend, onCancel, onSave }: Props) {
    const form = useForm<SamplingStandardFormValues>({
        resolver: zodResolver(SamplingStandardFormSchema, {
            error: issue => issue.code === "invalid_type" ? "Isi kolom ini dengan nilai yang sesuai." : undefined,
        }),
        defaultValues: samplingStandardFormValues(version),
    });
    const { control, formState: { errors, isDirty } } = form;
    const guard = usePanelGuard({ dirty: isDirty || uncertain, onClose: onCancel });
    const locked = uncertain || busy;
    const today = todayInJakarta();
    return <>
        <Form methods={form} noValidate className="flex min-w-0 flex-col gap-5"
            onSubmit={form.handleSubmit(values => {
                if (!locked && !stale) return onSave(toSamplingStandardRequest(values), form.setError);
            })}>
            {errors.root?.message && <MutationOutcomeNotice title={errors.root.message} />}
            <Card>
                <CardHeader><h2 className="text-base font-semibold">Info Umum</h2></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <DatePickerForm control={control} name="effective_from" label="Tanggal Berlaku" required disabled={locked}
                        isDateDisabled={date => format(date, "yyyy-MM-dd") < today} error={errors.effective_from} />
                    <SelectForm control={control} name="default_level" label="Level Inspeksi" required disabled={locked}
                        options={QCInspectionLevel.map(level => ({ value: level, label: level }))} error={errors.default_level} />
                    <InputForm control={control} type="number" name="aql" label="Nilai AQL" required step="any" blankNumberValue={null} readOnly={locked} />
                    <InputForm control={control} type="number" name="full_inspection_limit" label="Batas Inspeksi Penuh" required min={0} blankNumberValue={null} readOnly={locked} />
                    <InputForm control={control} name="document_code" label="Kode Dokumen" maxLength={QC_SAMPLING_TEXT_MAX.document_code} readOnly={locked} />
                    <InputForm control={control} name="revision" label="Revisi" maxLength={QC_SAMPLING_TEXT_MAX.revision} readOnly={locked} />
                    <InputForm control={control} name="basis" label="Dasar Standar" maxLength={QC_SAMPLING_TEXT_MAX.basis} readOnly={locked} />
                    <div><TextareaForm control={control} name="notes" label="Catatan" error={errors.notes} readOnly={locked}
                        maxLength={QC_SAMPLING_TEXT_MAX.notes} aria-describedby="sampling-notes-hint" />
                        <p id="sampling-notes-hint" className="mt-1 text-xs text-muted-foreground">Catatan terlihat oleh semua pembaca dan tersimpan permanen. Jangan isi data pribadi.</p>
                    </div>
                </CardContent>
            </Card>
            <SamplingStandardMatrixEdit locked={locked} />
            <footer className="sticky bottom-0 z-10 flex justify-end gap-2 border-t bg-background py-3">
                <Button type="button" variant="outline" disabled={locked} onClick={guard.requestClose}>Batal</Button>
                {uncertain ? canResend && <Button type="button" disabled={busy} onClick={() => void onSave(undefined, form.setError)}>Kirim Ulang</Button>
                    : <Button type="submit" variant="success" disabled={busy || stale}>{busy ? "Menyimpan..." : "Simpan"}</Button>}
            </footer>
        </Form>
        <ConfirmDialog {...guard.discard} title="Buang perubahan?" description="Perubahan pada draft ini akan hilang."
            confirmLabel="Buang" variant="destructive" />
        <ConfirmDialog {...guard.leave} title="Tinggalkan halaman tanpa menyimpan?" description="Perubahan pada draft ini akan hilang."
            confirmLabel="Tinggalkan" variant="destructive" />
    </>;
}
