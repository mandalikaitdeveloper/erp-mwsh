import { Controller, useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { QC_COUNT_MAX_BOX_LINES, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCItemIdentity, QCItemQty } from "@/features/qc/components/qc-item-display";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { formatQuantity } from "@/lib/utils";
import { qty } from "@/features/qc/qc-format";
import { isAboveTolerance } from "@erp/shared/qc/incoming/count-calculation";
import {
  blankReceiveLine, isOverReceived, receiveItemLotCount, receiveRestLine, receivedQuantity, receivedTotal, sjDifferenceText, suggestBoxes,
  type ReceiveItemLines, type ReferenceBasis,
} from "../incoming-forms";
import type { useReceiveDestinationOptions } from "../use.incoming";
import { InternalBatchText } from "./internal-batch-number";

export type ReceiveFormValues = {
  received_on: string;
  /** The box lines of each item, in the order of the items (final-decision BR54). */
  items: ReceiveItemLines[];
  /** The items that did not arrive, by PO item slug. */
  absent: Record<string, boolean>;
  delivery_note_number: string;
  delivery_note_date: string;
  /** "Tidak ada nomor SJ": the SJ number is the internal number, and the server sets the SJ date (BR63–BR65). */
  delivery_note_number_absent: boolean;
  sj_files: QCFileSelection[];
  packing_list_files: QCFileSelection[];
  // Part B (BR14): the destination warehouse of each item, keyed by PO item slug.
  destinations: Record<string, string>;
  /** "Nomor internal": one per Incoming, for "Tidak ada nomor SJ" and the lines with "Tidak ada batch" (BR57, BR64). */
  internal_batch_number: string;
};
type Form = UseFormReturn<ReceiveFormValues>;
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LinePath = `items.${number}.lines.${number}`;

/** A batch or a mark that QC sets on the rest line makes the line QC's own: a later rest no longer replaces it (BR29). */
const ownRestLine = (form: Form, path: LinePath) => {
  if (form.getValues(`${path}.suggested`) === "REST") form.setValue(`${path}.suggested`, "COUNT");
};

type LineBatchProps = { form: Form; path: LinePath; label: string; number: string };

/** The batch of a line (BR54), or the internal batch number of the receipt for a line with "Tidak ada batch" (BR56). */
function LineBatch({ form, path, label, number }: LineBatchProps) {
  const absent = useWatch({ control: form.control, name: `${path}.supplier_batch_absent` });
  if (absent) return <InternalBatchText compact number={number} />;
  return <InputForm name={`${path}.supplier_batch`} control={form.control} label="Batch supplier" aria-label={`Batch supplier ${label}`} onChange={() => ownRestLine(form, path)} />;
}

type LineAbsentBatchProps = { form: Form; path: LinePath; id: string; label: string };

/** "Tidak ada batch" of one line (BR56). The batch input goes while it is checked, and comes back empty. */
function LineAbsentBatch({ form, path, id, label }: LineAbsentBatchProps) {
  return (
    <Controller control={form.control} name={`${path}.supplier_batch_absent`} render={({ field }) => (
      <div className="col-span-2 flex items-center gap-2 max-sm:min-h-11 sm:col-span-1 md:mt-5 md:h-9">
        <Checkbox id={id} checked={field.value === true} aria-label={`Tidak ada batch ${label}`} onCheckedChange={(checked) => {
          field.onChange(checked === true);
          ownRestLine(form, path);
          form.setValue(`${path}.supplier_batch`, "");
          form.clearErrors(`${path}.supplier_batch`);
        }} />
        <label htmlFor={id} className="whitespace-nowrap text-xs font-medium text-foreground">Tidak ada batch</label>
      </div>
    )} />
  );
}

/**
 * "10 box @ 200" per line, as the Packing List states it (final-decision BR22), each with its batch (BR54). Isi per Box fills
 * Jumlah Box from the reference: the shipment quantity, or the allocation without a shipment (receive-quantity-difference BR1).
 * A new line takes the rest with the batch and the mark of its line (BR29). A rest line that the form still owns follows the
 * line of the latest edit; a line that QC changed stays.
 */
type ReceiveBoxLinesProps = { form: Form; index: number; name: string; unit: string | null; sentQty: number; basis: ReferenceBasis };

function ReceiveBoxLines({ form, index, name, unit, sentQty, basis }: ReceiveBoxLinesProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: `items.${index}.lines` });
  const lines = useWatch({ control: form.control, name: `items.${index}.lines` }) ?? [];
  const number = useWatch({ control: form.control, name: "internal_batch_number" }) ?? "";
  const suggest = (line: number, edited: "box_count" | "box_content_qty") => {
    const current = form.getValues(`items.${index}.lines`);
    const { box_count, suggested, rest } = suggestBoxes(current, line, edited, sentQty);
    const path = `items.${index}.lines.${line}` as const;
    form.setValue(`${path}.suggested`, suggested);
    if (edited === "box_content_qty" && box_count !== current[line]?.box_count) {
      form.setValue(`${path}.box_count`, box_count);
      form.clearErrors(`${path}.box_count`);
    }
    const restLine = current.findIndex((box, other) => other !== line && box.suggested === "REST");
    if (restLine < 0) {
      if (rest !== null) append(receiveRestLine(current[line]!, rest), { shouldFocus: false });
    } else if (rest === null) {
      remove(restLine);
    } else {
      // The rest belongs to the edited line now: its batch and its mark replace the ones of the line that made it first.
      form.setValue(`items.${index}.lines.${restLine}`, receiveRestLine(current[line]!, rest));
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Isi per Box dari Packing List. Jumlah Box dihitung dari jumlah {basis}; ubah bila Packing List berbeda.</p>
      {fields.map((field, line) => {
        const label = `${name}${line > 0 ? ` baris ${line + 1}` : ""}`;
        const path = `items.${index}.lines.${line}` as const;
        const box = lines[line];
        const total = box ? receivedQuantity([box]) : 0;
        // Two columns below md, one row from md (ui.md → Known deviations). Below sm the mark and the total have their own rows. A long total wraps.
        return (
          <div key={field.id} role="group" aria-label={`Baris box ${line + 1} ${name}`}
            className="grid grid-cols-2 items-start gap-x-2.5 gap-y-2 border-b border-border pb-2.5 last:border-b-0 last:pb-0 md:grid-cols-[5.5rem_8rem_minmax(10rem,1fr)_auto_auto]">
            <InputForm name={`${path}.box_count`} control={form.control} type="number" step="1" min="0" blankNumberValue={null} required
              className="tabular-nums" onChange={() => suggest(line, "box_count")} label="Jumlah Box" aria-label={`Jumlah Box ${label}`} />
            <InputForm name={`${path}.box_content_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} required
              className="tabular-nums" onChange={() => suggest(line, "box_content_qty")} label={unit ? `Isi per Box (${unit})` : "Isi per Box"} aria-label={`Isi per Box ${label}`} />
            <div className="col-span-2 min-w-0 md:col-span-1">
              <LineBatch form={form} path={path} label={label} number={number} />
            </div>
            <LineAbsentBatch form={form} path={path} id={`absent-batch-${field.id}`} label={label} />
            <div className="col-span-2 flex min-w-0 items-center justify-between gap-1 sm:col-span-1 sm:justify-end md:mt-5 md:min-h-9">
              <p className="min-w-0 wrap-anywhere text-sm font-semibold tabular-nums text-foreground sm:text-right md:min-w-24">= {total === 0 ? "—" : qty(total, unit)}</p>
              {fields.length > 1 && (
                <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 max-sm:size-11" aria-label={`Hapus baris box ${line + 1} ${name}`} onClick={() => remove(line)}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {fields.length < QC_COUNT_MAX_BOX_LINES && (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => append(blankReceiveLine())}>
          <Plus className="mr-1 size-3.5" aria-hidden /> Tambah Isi Lain
        </Button>
      )}
    </div>
  );
}

/**
 * One item of Terima Fisik: its box lines with their batches, and the mark that it did not arrive. Every item goes into Gudang QC.
 * The warehouse after Keputusan Akhir comes from Tandai Tiba, so its select shows only when that one is missing or refused.
 */
export type ReceiveItemProps = {
  form: Form;
  item: Item;
  /** The place of this item in the form values. */
  index: number;
  references: ReadonlyMap<string, number>;
  /** The name of Gudang QC. */
  qcWarehouse: string;
  /** The arrival is a shipment of Tracking, so the reference is its quantity. */
  shipped: boolean;
  direct: boolean;
  destinations: ReturnType<typeof useReceiveDestinationOptions>;
};

export function ReceiveItem({ form, item, index, references, qcWarehouse, shipped, direct, destinations }: ReceiveItemProps) {
  const { name } = item.item;
  const uom = item.unit.name;
  const values = useWatch({ control: form.control, name: `items.${index}` });
  const absent = useWatch({ control: form.control, name: `absent.${item.po_item_slug}` }) === true;
  const chosen = useWatch({ control: form.control, name: `destinations.${item.po_item_slug}` });
  const lines = values?.lines ?? [];
  const over = values ? isOverReceived(values, references) : false;
  const total = values ? receivedTotal(values) : 0;
  const boxCount = lines.reduce((sum, box) => sum + (box.box_count ?? 0), 0);
  const lots = values ? receiveItemLotCount(values) : 0;
  // receive-quantity-difference BR1: one reference for the text and the checks: the shipment, or the allocation without one.
  // The item total counts every box line of every batch of the item.
  const reference = references.get(item.po_item_slug) ?? item.delivery_note_qty;
  const basis = shipped ? "dikirim" : "dialokasikan";
  const difference = total > 0 ? sjDifferenceText(total, reference, uom, basis) : null;
  const aboveTolerance = isAboveTolerance(total, reference);
  const stored = item.destination_warehouse?.slug;
  const destinationError = form.formState.errors.destinations?.[item.po_item_slug];
  const choosesDestination = direct && (!stored || destinationError !== undefined || Boolean(chosen && chosen !== stored));
  return (
    <fieldset className="flex flex-col gap-2.5 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-bold text-foreground"><QCItemIdentity row={item} /></legend>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-foreground">
          <p>{shipped ? "Jumlah dikirim supplier" : "Jumlah surat jalan"}: <strong><QCItemQty row={item} value={item.delivery_note_qty} /></strong></p>
          {!absent && (
            <>
              <span aria-hidden className="text-muted-foreground">·</span>
              <p>Masuk ke <strong>{qcWarehouse}</strong></p>
            </>
          )}
        </div>
        <CheckboxForm name={`absent.${item.po_item_slug}`} control={form.control} label="Item ini tidak datang" className="text-xs font-medium normal-case text-foreground" />
      </div>
      {!absent && (
        <>
          {choosesDestination && (
            <SelectForm
              name={`destinations.${item.po_item_slug}`}
              control={form.control}
              label={`Gudang sesudah QC ${name}`}
              // BR13: an FG item may also go to an FG warehouse; the item type decides, there is no FG pair.
              options={item.item.type === "FG" ? [...destinations.options, ...destinations.finishGoodsOptions] : destinations.options}
              placeholder="Pilih gudang tujuan"
              isLoading={destinations.isLoading}
              error={destinations.isError ? { message: "Pilihan gudang tujuan gagal dimuat." } : destinationError}
            />
          )}
          <ReceiveBoxLines form={form} index={index} name={name} unit={uom} sentQty={reference} basis={basis} />
          {over && <InputForm name={`items.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terima" required maxLength={500} />}
          <p className="text-sm tabular-nums text-foreground" role="status">
            {formatQuantity(boxCount)} box · {formatQuantity(lots)} lot · Jumlah diterima <strong>{qty(total, uom)}</strong> dari {qty(reference, uom)}
            {difference && <span className="block text-xs text-warning">{difference}</span>}
            {aboveTolerance && <span className="block text-xs font-medium text-warning">Di atas 110% jumlah {basis}. Konfirmasi saat simpan.</span>}
          </p>
        </>
      )}
    </fieldset>
  );
}
