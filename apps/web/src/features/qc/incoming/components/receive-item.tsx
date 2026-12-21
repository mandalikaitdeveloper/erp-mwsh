import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { QC_COUNT_MAX_BOX_LINES, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { formatQuantity } from "@/lib/utils";
import { qty } from "../../qc-format";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import { blankReceiveBox, isOverReceived, receivedQuantity, receivedTotal, sjDifferenceText, suggestBoxes, type ReceiveRow, type ReferenceBasis } from "../incoming-forms";
import type { useReceiveDestinationOptions } from "../use.incoming";

export type ReceiveFormValues = {
  received_on: string;
  notes: string;
  rows: ReceiveRow[];
  /** The items that did not arrive, by PO item slug. */
  absent: Record<string, boolean>;
  sj_number: string;
  sj_date: string;
  sj_files: QCFileSelection[];
  packing_list_files: QCFileSelection[];
  // Part B (BR14): the destination warehouse of each item, keyed by PO item slug.
  destinations: Record<string, string>;
};
type Form = UseFormReturn<ReceiveFormValues>;
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

/**
 * "10 box @ 200" per line, as the Packing List states it (final-decision BR22). Isi per Box fills Jumlah Box from the
 * reference, and a new line takes the rest (BR29): the shipment quantity, or the allocation without a shipment
 * (receive-quantity-difference BR1). `name`: the item, and its batch when it has several.
 */
type ReceiveBoxLinesProps = { form: Form; row: number; name: string; unit: string | null; sentQty: number; basis: ReferenceBasis };

function ReceiveBoxLines({ form, row, name, unit, sentQty, basis }: ReceiveBoxLinesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: `rows.${row}.boxes` });
  const boxes = form.watch(`rows.${row}.boxes`) ?? [];
  const suggest = (line: number, edited: "box_count" | "box_content_qty") => {
    const all = form.getValues("rows");
    const current = all[row]!;
    const openQty = sentQty - receivedTotal(all.filter((_, index) => index !== row), current.po_item_slug);
    const { box_count, suggested, rest } = suggestBoxes(current.boxes, line, edited, openQty);
    const path = `rows.${row}.boxes.${line}` as const;
    form.setValue(`${path}.suggested`, suggested);
    if (edited === "box_content_qty" && box_count !== current.boxes[line]?.box_count) {
      form.setValue(`${path}.box_count`, box_count);
      form.clearErrors(`${path}.box_count`);
    }
    const restLine = current.boxes.findIndex((box, index) => index !== line && box.suggested === "REST");
    if (restLine < 0) {
      if (rest !== null) append({ box_count: 1, box_content_qty: rest, suggested: "REST" }, { shouldFocus: false });
    } else if (rest === null) {
      remove(restLine);
    } else {
      form.setValue(`rows.${row}.boxes.${restLine}.box_content_qty`, rest);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Isi per Box dari Packing List. Jumlah Box dihitung dari jumlah {basis}; ubah bila Packing List berbeda.</p>
      {fields.map((field, index) => {
        const place = fields.length > 1 ? ` baris ${index + 1}` : "";
        const box = boxes[index];
        const total = box ? receivedQuantity({ po_item_slug: "", boxes: [box], supplier_batch: "", over_receipt_reason: "" }) : 0;
        return (
          <div key={field.id} className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[1fr_1fr_minmax(7rem,auto)_auto]">
            <InputForm name={`rows.${row}.boxes.${index}.box_count`} control={form.control} type="number" step="1" min="0" blankNumberValue={null} required
              onChange={() => suggest(index, "box_count")} label="Jumlah Box" aria-label={`Jumlah Box ${name}${index > 0 ? place : ""}`} />
            <InputForm name={`rows.${row}.boxes.${index}.box_content_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} required
              onChange={() => suggest(index, "box_content_qty")} label={unit ? `Isi per Box (${unit})` : "Isi per Box"} aria-label={`Isi per Box ${name}${index > 0 ? place : ""}`} />
            <p className="self-center text-sm font-semibold tabular-nums text-foreground sm:pt-5">= {total === 0 ? "—" : qty(total, unit)}</p>
            {fields.length > 1 && (
              <Button type="button" variant="ghost" size="icon" className="justify-self-end sm:mt-5" aria-label={`Hapus baris box ${index + 1} ${name}`} onClick={() => remove(index)}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        );
      })}
      {fields.length < QC_COUNT_MAX_BOX_LINES && (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => append(blankReceiveBox())}>
          <Plus className="mr-1 size-3.5" aria-hidden /> Tambah Isi Lain
        </Button>
      )}
    </div>
  );
}

/**
 * One item of Terima Fisik: its boxes per batch, and the mark that it did not arrive. Every item goes into Gudang QC. The
 * warehouse after Keputusan Akhir comes from Tandai Tiba, so its select shows only when that one is missing or refused.
 */
export type ReceiveItemProps = {
  form: Form;
  item: Item;
  /** The batches of this item: the key and the place of each form row. */
  rows: readonly { id: string; index: number }[];
  references: ReadonlyMap<string, number>;
  /** The name of Gudang QC. */
  qcWarehouse: string;
  /** The arrival is a shipment of Tracking, so the reference is its quantity. */
  shipped: boolean;
  direct: boolean;
  destinations: ReturnType<typeof useReceiveDestinationOptions>;
  onAddBatch: () => void;
  onRemoveBatch: (index: number) => void;
};

export function ReceiveItem({ form, item, rows, references, qcWarehouse, shipped, direct, destinations, onAddBatch, onRemoveBatch }: ReceiveItemProps) {
  const { name, uom } = item.rm;
  const all = form.watch("rows");
  const absent = form.watch(`absent.${item.po_item_slug}`) === true;
  const over = isOverReceived(all, item.po_item_slug, references);
  const total = receivedTotal(all, item.po_item_slug);
  const boxCount = all.filter((row) => row.po_item_slug === item.po_item_slug).flatMap((row) => row.boxes).reduce((sum, box) => sum + (box.box_count ?? 0), 0);
  // receive-quantity-difference BR1: one reference for the text and the checks: the shipment, or the allocation without one.
  const reference = references.get(item.po_item_slug) ?? item.sj_qty;
  const basis = shipped ? "dikirim" : "dialokasikan";
  const difference = total > 0 ? sjDifferenceText(total, reference, uom, basis) : null;
  const aboveTolerance = isAboveTolerance(total, reference);
  const stored = item.destination_warehouse?.slug;
  const chosen = form.watch(`destinations.${item.po_item_slug}`);
  const destinationError = form.formState.errors.destinations?.[item.po_item_slug];
  const choosesDestination = direct && (!stored || destinationError !== undefined || Boolean(chosen && chosen !== stored));
  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-bold text-foreground">{name}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-foreground">{shipped ? "Jumlah dikirim supplier" : "Jumlah surat jalan"}: <strong className="tabular-nums">{qty(item.sj_qty, uom)}</strong></p>
        <CheckboxForm name={`absent.${item.po_item_slug}`} control={form.control} label="Item ini tidak datang" className="text-xs font-medium normal-case text-foreground" />
      </div>
      {!absent && (
        <>
          <p className="text-sm text-foreground">Masuk ke <strong>{qcWarehouse}</strong></p>
          {choosesDestination && (
            <SelectForm
              name={`destinations.${item.po_item_slug}`}
              control={form.control}
              label={`Gudang sesudah QC ${name}`}
              // BR14: a Kertas Tester item with a paired FG may also go to an FG warehouse (BR13).
              options={item.paired_fg ? [...destinations.options, ...destinations.finishGoodsOptions] : destinations.options}
              placeholder="Pilih gudang tujuan"
              isLoading={destinations.isLoading}
              error={destinations.isError ? { message: "Pilihan gudang tujuan gagal dimuat." } : destinationError}
            />
          )}
          {rows.map(({ id, index }, batch) => (
            <div key={id} className="flex flex-col gap-2">
              <ReceiveBoxLines form={form} row={index} name={batch > 0 ? `${name} batch ${batch + 1}` : name} unit={uom} sentQty={reference} basis={basis} />
              <div className="flex items-start gap-2">
                <InputForm name={`rows.${index}.supplier_batch`} control={form.control} label="Batch supplier" maxLength={100} />
                {rows.length > 1 && (
                  <Button type="button" variant="ghost" size="icon" className="mt-5 size-8" aria-label={`Hapus batch ${batch + 1} ${name}`} onClick={() => onRemoveBatch(index)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
              {over && <InputForm name={`rows.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terima" required maxLength={500} />}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onAddBatch}>
              <Plus className="mr-1 size-3.5" aria-hidden /> Tambah batch
            </Button>
            <p className="text-sm tabular-nums text-foreground" role="status">
              {formatQuantity(boxCount)} box · Jumlah diterima <strong>{qty(total, uom)}</strong> dari {qty(reference, uom)}
              {difference && <span className="block text-xs text-warning">{difference}</span>}
              {aboveTolerance && <span className="block text-xs font-medium text-warning">Di atas 110% jumlah {basis}. Konfirmasi saat simpan.</span>}
            </p>
          </div>
        </>
      )}
    </fieldset>
  );
}
