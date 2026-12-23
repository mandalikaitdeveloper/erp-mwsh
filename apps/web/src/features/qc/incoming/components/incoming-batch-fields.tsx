import { Controller, type FieldError, type UseFormReturn } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatSjDate, formatSjNumber } from "@/features/qc/qc-format";
import type { SupplierBatchFormValues } from "../incoming-supplier-batch-form.schema";
import { InternalSjBadge } from "./internal-batch-badge";
import { dateTouchField, touchField } from "./lot-fields";

/** The stored Surat Jalan of "Ubah Terima Fisik" as text: the number with "Nomor internal" when internal, and the date (BR67). */
export function StoredSjText({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  return (
    <div>
      <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Surat Jalan</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {/* A 100-character number wraps inside the card and keeps its inner spaces (BR67, DS-L05). */}
        <p className="min-w-0 whitespace-pre-wrap break-all text-sm text-foreground">{formatSjNumber(incoming.delivery_note_number)} · {formatSjDate(incoming.delivery_note_date)}</p>
        {incoming.delivery_note_number_internal === true && <InternalSjBadge />}
      </div>
    </div>
  );
}

type RealSjFieldsProps = {
  form: UseFormReturn<SupplierBatchFormValues>;
  /** The user sees "Tambah Lampiran" of the page (`qc:incoming:create` + PO category `read`). */
  canUpload: boolean;
};

/**
 * "Nomor SJ asli" and "Tanggal SJ asli" of an internal SJ number, one below the other (BR68, BR69, DS-O01). Both empty is no
 * replacement, so neither has a required mark; the form schema asks for the other one when one is filled. The file goes
 * through "Tambah Lampiran" of the page.
 */
export function RealSjFields({ form, canUpload }: RealSjFieldsProps) {
  const errors = form.formState.errors.sj;
  return (
    <section aria-label="Nomor SJ asli" className="flex flex-col gap-3 rounded-md border border-border p-3">
      <InputForm name="sj.delivery_note_number" control={form.control} label="Nomor SJ asli" autoComplete="off" className={touchField} error={errors?.delivery_note_number} />
      {/* A date picked by mistake clears to "": an empty pair is no replacement (AC97). The trigger is 44 px on a phone. */}
      <DatePickerForm name="sj.delivery_note_date" control={form.control} label="Tanggal SJ asli" error={errors?.delivery_note_date} className={dateTouchField} clearable
        onClear={() => form.setValue("sj.delivery_note_date", "")} />
      <p className="text-xs text-muted-foreground">Setelah disimpan, nomor SJ asli tidak dapat diubah lagi.</p>
      {canUpload && <p className="text-xs text-muted-foreground">Tambah file lewat Tambah Lampiran.</p>}
    </section>
  );
}

type AbsentBatchBoxProps = { form: UseFormReturn<SupplierBatchFormValues>; index: number; lotCode: string; error: FieldError | undefined };

/**
 * "Tidak ada batch" of an open lot (BR61, BR62). A change empties the batch input: checked, the lot takes the internal number;
 * unchecked, the input comes back empty. A server refusal of the mark shows under it (QC_SUPPLIER_BATCH_DUPLICATE).
 */
export function AbsentBatchBox({ form, index, lotCode, error }: AbsentBatchBoxProps) {
  const name = `lots.${index}.supplier_batch_absent` as const;
  const errorId = `${name}-error`;
  return (
    <Controller control={form.control} name={name} render={({ field }) => (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 max-sm:min-h-11">
          <Checkbox id={name} ref={field.ref} checked={field.value === true} aria-label={`Tidak ada batch ${lotCode}`} aria-invalid={error ? true : undefined}
            aria-describedby={error?.message ? errorId : undefined} onCheckedChange={(checked) => {
              field.onChange(checked === true);
              form.setValue(`lots.${index}.supplier_batch`, "");
              form.clearErrors([`lots.${index}.supplier_batch`, name]);
            }} />
          <label htmlFor={name} className="text-xs font-medium text-foreground">Tidak ada batch</label>
        </div>
        {error?.message && <p id={errorId} className="text-xs text-destructive">{error.message}</p>}
      </div>
    )} />
  );
}
