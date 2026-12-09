import { useRef, useState } from "react";
import { useForm, useWatch, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
    QC_SAMPLING_NAME_MAX, QC_SAMPLING_TEXT_MAX, type QCSamplingAqlDTO, type ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputForm } from "@/components/ui/form/input";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { isoMatrixFormRanges, samplingStandardFormValues } from "../sampling-standard-form";
import { aqlOptions, formatAql, levelOptions } from "../sampling-standard.labels";
import {
    AQL_REFILL_MESSAGE, SamplingStandardFormSchema, toSamplingStandardRequest, type SamplingStandardFormValues,
} from "../sampling-standard.schema";
import { useSamplingStandardIsoMatrix } from "../use.sampling-standard";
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
    const readIsoMatrix = useSamplingStandardIsoMatrix();
    // BR6, AC5: the form "aql" is the AQL value of the cells on screen. The select holds the candidate in its own control,
    // outside the form values, until the ISO cells of the candidate arrive; then the AQL value and the cells change together.
    const picker = useForm<{ aql: QCSamplingAqlDTO | null }>({ defaultValues: { aql: form.getValues("aql") } });
    const [pendingAql, setPendingAql] = useState<QCSamplingAqlDTO | null>(null);
    // "Simpan" waits while a confirmed refill reads the matrix, also after Escape closed the confirm.
    const [refilling, setRefilling] = useState(false);
    const refillRunning = useRef(false);
    const aql = useWatch({ control, name: "aql" });
    const showFormAql = () => picker.setValue("aql", form.getValues("aql"));

    const refill = async (next: QCSamplingAqlDTO) => {
        refillRunning.current = true;
        setRefilling(true);
        try {
            const values = isoMatrixFormRanges(await readIsoMatrix(next));
            form.setValue("aql", values.aql, { shouldDirty: true });
            form.setValue("first_lot_min", values.first_lot_min, { shouldDirty: true });
            form.setValue("ranges", values.ranges, { shouldDirty: true });
            form.clearErrors(["aql", "first_lot_min", "ranges"]);
        } catch {
            form.setError("aql", { type: "iso-matrix", message: "Matriks ISO gagal dimuat. Pilih Nilai AQL lagi." });
        } finally {
            refillRunning.current = false;
            setRefilling(false);
            showFormAql();
        }
    };
    const closeRefill = () => {
        // "Batal" keeps the AQL value of the cells on screen, and with it every correction (AC5). A running refill
        // shows its own result when its read ends.
        if (!refillRunning.current) showFormAql();
        setPendingAql(null);
    };
    return <>
        <Form methods={form} noValidate className="flex min-w-0 flex-col gap-5"
            onSubmit={form.handleSubmit(values => {
                const { aql: chosen } = values;
                if (!locked && !stale && !refilling && chosen !== null) return onSave(toSamplingStandardRequest({ ...values, aql: chosen }), form.setError);
            })}>
            {errors.root?.message && <MutationOutcomeNotice title={errors.root.message} />}
            <Card>
                <CardHeader><h2 className="text-base font-semibold">Info Umum</h2></CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <InputForm control={control} name="name" label="Nama Versi" required maxLength={QC_SAMPLING_NAME_MAX} readOnly={locked} />
                    <SelectForm control={picker.control} name="aql" label="Nilai AQL" required placeholder="Pilih Nilai AQL" options={aqlOptions}
                        error={errors.aql} disabled={locked || refilling} description={aql === null ? AQL_REFILL_MESSAGE : undefined}
                        onValueChange={value => {
                            const next = aqlOptions.find(option => String(option.value) === value)?.value;
                            if (next !== undefined && next !== form.getValues("aql")) setPendingAql(next);
                        }} />
                    <SelectForm control={control} name="default_level" label="Level Inspeksi" required disabled={locked}
                        options={levelOptions} error={errors.default_level} />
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
            {/* BR19: a legacy draft holds the ISO cells of its AQL value once a refill set that value. */}
            <SamplingStandardMatrixEdit locked={locked} refilling={refilling} isoOnly={!version.iso_based && aql !== null} />
            <footer className="sticky bottom-0 z-10 flex justify-end gap-2 border-t bg-background py-3">
                <Button type="button" variant="outline" disabled={locked} onClick={guard.requestClose}>Batal</Button>
                {uncertain ? canResend && <Button type="button" disabled={busy} onClick={() => void onSave(undefined, form.setError)}>Kirim Ulang</Button>
                    : <Button type="submit" variant="success" disabled={busy || stale || refilling}>{busy ? "Menyimpan..." : "Simpan"}</Button>}
            </footer>
        </Form>
        <ConfirmDialog open={pendingAql !== null} onOpenChange={open => { if (!open) closeRefill(); }} title="Isi ulang matriks?"
            description={`Semua sel diisi ulang dari tabel ISO untuk AQL ${formatAql(pendingAql ?? 0)}. Koreksi sel akan hilang.`}
            confirmLabel="Isi Ulang" onConfirm={() => pendingAql === null ? undefined : refill(pendingAql)} />
        <ConfirmDialog {...guard.discard} title="Buang perubahan?" description="Perubahan pada draft ini akan hilang."
            confirmLabel="Buang" variant="destructive" />
        <ConfirmDialog {...guard.leave} title="Tinggalkan halaman tanpa menyimpan?" description="Perubahan pada draft ini akan hilang."
            confirmLabel="Tinggalkan" variant="destructive" />
    </>;
}
