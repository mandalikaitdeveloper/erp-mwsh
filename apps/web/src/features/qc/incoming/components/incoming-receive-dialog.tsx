import { useEffect } from "react";
import { useFieldArray, useForm, type FieldPath } from "react-hook-form";
import { PackageCheck, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingReceive } from "../use.incoming";
import { buildReceiveItems, type ReceiveRow } from "../incoming-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty } from "@/features/qc/components/qc-ui";

type Values = { received_on: string; notes: string; rows: ReceiveRow[] };
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

// Client check with the same picks as the receive route; the API stays the authority.
const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, notes: true, items: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["received_qty", "supplier_batch", "over_receipt_reason"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (path === "received_on" || path === "notes") return path;
  const match = /^items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // A duplicate PO item without a different batch is reported on the item; show it on the batch field.
  const field = match[2] ?? "supplier_batch";
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

const initialRows = (items: Item[]): ReceiveRow[] =>
  items.map((item) => ({ po_item_slug: item.po_item_slug, received_qty: item.sj_qty, supplier_batch: "", over_receipt_reason: "" }));

export function IncomingReceiveDialog({ open, onOpenChange, incoming }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
}) {
  const receive = useIncomingReceive(incoming.slug);
  const items = incoming.items ?? [];
  const form = useForm<Values>({ defaultValues: { received_on: todayInJakarta(), notes: "", rows: initialRows(items) } });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");

  // Reset only when the dialog opens: a 409 reload keeps the entered quantities and the message.
  useEffect(() => {
    if (open) form.reset({ received_on: todayInJakarta(), notes: "", rows: initialRows(incoming.items ?? []) });
  }, [open, form]);

  const receivedFor = (poItemSlug: string): number =>
    watched.filter((row) => row.po_item_slug === poItemSlug).reduce((sum, row) => sum + (row.received_qty ?? 0), 0);

  const submit = form.handleSubmit(async (values) => {
    const allocated = new Map(items.map((item) => [item.po_item_slug, item.allocated_qty]));
    const { items: wireItems, wireRows } = buildReceiveItems(values.rows, allocated);
    const body = { received_on: values.received_on, notes: optionalText(values.notes), items: wireItems };
    const mapPath = pathMapper(wireRows);
    const checked = ReceiveCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const isCurrent = startRequest();
    try {
      await receive.mutateAsync({ ...body, expected_version: incoming.version, expected_po_version: incoming.po.version });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) showQCApiError(error, form.setError, mapPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader
          icon={PackageCheck}
          title="Terima Fisik ke Gudang QC"
          description={`Barang masuk HOLD di ${incoming.qc_warehouse.name}. Item yang tidak datang tetap menjadi sisa PO.`}
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
          <DatePickerForm name="received_on" control={form.control} label="Tanggal terima fisik" required error={errors.received_on} />
          <div className="flex flex-col gap-3">
            {items.map((item) => {
              const over = receivedFor(item.po_item_slug) > item.allocated_qty;
              return (
                <fieldset key={item.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                  <legend className="px-1 text-sm font-bold text-foreground">{item.rm.name}</legend>
                  <p className="text-xs text-muted-foreground">
                    SJ <QCQty value={item.sj_qty} uom={item.rm.uom} /> · Alokasi kedatangan <QCQty value={item.allocated_qty} uom={item.rm.uom} />
                  </p>
                  {rows.fields.map((field, index) => field.po_item_slug === item.po_item_slug && (
                    <div key={field.id} className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_auto] md:items-start">
                      <InputForm name={`rows.${index}.received_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Jumlah diterima" />
                      <InputForm name={`rows.${index}.supplier_batch`} control={form.control} label="Batch supplier (opsional)" maxLength={100} />
                      {watched.filter((row) => row.po_item_slug === item.po_item_slug).length > 1 && (
                        <Button type="button" variant="ghost" size="icon" className="mt-5 size-8" aria-label={`Hapus baris batch ${item.rm.name}`} onClick={() => rows.remove(index)}>
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      )}
                      {over && (
                        <div className="md:col-span-3">
                          <InputForm name={`rows.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terima" maxLength={500} />
                        </div>
                      )}
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    onClick={() => rows.append({ po_item_slug: item.po_item_slug, received_qty: null, supplier_batch: "", over_receipt_reason: "" })}
                  >
                    <Plus className="mr-1 size-3.5" aria-hidden /> Tambah batch
                  </Button>
                </fieldset>
              );
            })}
          </div>
          <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant="success" disabled={isSubmitting}>
              {isSubmitting ? "Menyimpan..." : "Terima ke HOLD"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
