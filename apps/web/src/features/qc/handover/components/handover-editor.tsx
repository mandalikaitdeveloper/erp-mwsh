import { useEffect, useState } from "react";
import { useFieldArray, useForm, type FieldPath } from "react-hook-form";
import { useNavigate } from "@tanstack/react-router";
import { FilePlus2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectFilter, SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { apiErrorCode, ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { RequestQCHandoverSchema, validateQCHandoverRequest, type ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingDetail, useIncomingList } from "@/features/qc/incoming/use.incoming";
import { useHandoverCreate, useHandoverDestinationOptions, useHandoverEdit, useHandoverLotVersions } from "../use.handover";
import { buildHandoverItems, fractionalFgRows, handoverDefaultDestination, handoverSource, type HandoverItemRow } from "../handover-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, formatSjNumber, qty } from "@/features/qc/components/qc-ui";

// A row keeps its display data; only lot_slug, expected_lot_version, and qty go on the wire.
type Row = HandoverItemRow & {
  // The Incoming detail of the lot gives its current version at submit.
  incoming_slug: string;
  lot_code: string;
  rm_name: string;
  uom: string | null;
  incoming_number: string;
  source_warehouse_slug: string;
  source_name: string;
  // The destination a pre-release lot still holds; "" for a lot created by an arrival. It only feeds the default of "Gudang Tujuan".
  destination_warehouse_slug: string;
  destination_name: string;
  // Free GOOD of the lot when it was added; null for a row of the saved document (the API rechecks it).
  free_good_qty: number | null;
  // README handover-to-fg: the paired FG the lot becomes at receive (Kertas Tester); null for an RM lot.
  fg: { code: string; name: string } | null;
};
type Values = { destination_warehouse_slug: string; occurred_on: string; notes: string; rows: Row[] };

const CheckSchema = RequestQCHandoverSchema
  .pick({ source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, notes: true, items: true })
  .required({ source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, items: true })
  .superRefine(validateQCHandoverRequest);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (path === "destination_warehouse_slug" || path === "occurred_on" || path === "notes") return path;
  const match = /^items\.(\d+)/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  return row === undefined ? null : `rows.${row}.qty`;
};

const savedRows = (handover: ResponseQCHandoverDTO | undefined): Row[] =>
  (handover?.items ?? []).map((item) => ({
    lot_slug: item.lot.slug,
    expected_lot_version: item.lot.version,
    qty: item.qty,
    incoming_slug: item.lot.incoming_slug,
    lot_code: item.lot.lot_code,
    rm_name: item.lot.rm.name,
    uom: item.lot.rm.uom,
    incoming_number: item.lot.incoming_number,
    source_warehouse_slug: item.lot.qc_warehouse.slug,
    source_name: item.lot.qc_warehouse.name,
    destination_warehouse_slug: item.lot.destination_warehouse?.slug ?? "",
    destination_name: item.lot.destination_warehouse?.name ?? "—",
    free_good_qty: null,
    fg: item.fg ?? item.lot.fg ?? null,
  }));

// A saved document keeps its destination; a new one starts from the destination of a pre-release lot, or empty.
const initialValues = (handover: ResponseQCHandoverDTO | undefined): Values => {
  const rows = savedRows(handover);
  return {
    destination_warehouse_slug: handover?.destination_warehouse.slug ?? handoverDefaultDestination(rows),
    occurred_on: handover?.occurred_on ?? todayInJakarta(),
    notes: handover?.notes ?? "",
    rows,
  };
};

// Draft or revision of a handover. Only free GOOD can be allocated; the stock moves only on the RM receipt.
export function HandoverEditor({ open, onOpenChange, handover, sourceIncoming }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceIncoming?: Pick<ResponseQCIncomingDTO, "slug" | "incoming_number" | "sj_number" | "supplier">;
  // A saved document to revise; a revision makes approvals of the old revision ineffective.
  handover?: ResponseQCHandoverDTO;
}) {
  const navigate = useNavigate();
  const { has } = usePermissions();
  const create = useHandoverCreate();
  const edit = useHandoverEdit(handover?.slug ?? "");
  const lotVersions = useHandoverLotVersions();
  const [search, setSearch] = useState("");
  const [incomingSlug, setIncomingSlug] = useState<string | undefined>();
  const candidates = useIncomingList({ search: search || undefined, take: 25 }, open);
  const incoming = useIncomingDetail(open ? incomingSlug : undefined);
  const form = useForm<Values>({ defaultValues: initialValues(handover) });
  const startRequest = useQCDialogSession(open);
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");

  useEffect(() => {
    if (!open) return;
    setIncomingSlug(sourceIncoming?.slug);
    setSearch("");
    form.reset(initialValues(handover));
  }, [open, form, sourceIncoming?.slug]);

  const incomingOptions = (candidates.data?.items ?? [])
    .filter((row) => row.summary.good_qty - row.summary.allocated_good_qty > 0)
    .map((row) => ({ value: row.slug, label: `${row.incoming_number} · SJ ${formatSjNumber(row.sj_number)}`, description: row.supplier.name }));
  if (sourceIncoming && !search && !incomingOptions.some((option) => option.value === sourceIncoming.slug)) {
    incomingOptions.unshift({
      value: sourceIncoming.slug,
      label: `${sourceIncoming.incoming_number} · SJ ${formatSjNumber(sourceIncoming.sj_number)}`,
      description: sourceIncoming.supplier.name,
    });
  }
  const freeLots = (incoming.data?.items ?? []).flatMap((item) =>
    item.lots.filter((lot) => lot.free_good_qty > 0 && !watched.some((row) => row.lot_slug === lot.slug)).map((lot) => ({ item, lot })));
  const source = handoverSource(watched);
  // FG warehouses only for "Kertas Tester" lots with an active paired FG (BR8).
  const allowFg = watched.length > 0 && watched.every((row) => row.fg !== null);
  const carried = handover
    ? handover.destination_warehouse
    : (() => {
      const held = watched.find((row) => row.destination_warehouse_slug !== "");
      return held ? { slug: held.destination_warehouse_slug, name: held.destination_name } : null;
    })();
  const destinations = useHandoverDestinationOptions({ enabled: open, canReadWarehouse: has(PERMISSIONS.warehouse.read), allowFg, carried });

  // The first lot that holds a destination fills an empty "Gudang Tujuan" as a default; QC may change it (Q9).
  const addLot = (row: Row) => {
    rows.append(row);
    if (form.getValues("destination_warehouse_slug") === "") {
      form.setValue("destination_warehouse_slug", handoverDefaultDestination([...form.getValues("rows"), row]));
    }
  };

  const submit = form.handleSubmit(async (values) => {
    const fractional = fractionalFgRows(values.rows);
    if (fractional.length > 0) {
      fractional.forEach((index) => form.setError(`rows.${index}.qty`, { type: "validate", message: "Lot yang menjadi FG harus berjumlah bulat" }));
      return;
    }
    const { items, wireRows } = buildHandoverItems(values.rows);
    const mapPath = pathMapper(wireRows);
    const lotSource = handoverSource(values.rows);
    if (!lotSource) {
      form.setError("root", { type: "validate", message: "Semua lot harus berasal dari gudang QC yang sama." });
      return;
    }
    if (values.destination_warehouse_slug !== "" && !destinations.options.some((option) => option.value === values.destination_warehouse_slug)) {
      form.setError("destination_warehouse_slug", { type: "validate", message: "Gudang tujuan tidak sesuai dengan lot yang dipilih." });
      return;
    }
    const body = {
      source_warehouse_slug: lotSource,
      destination_warehouse_slug: values.destination_warehouse_slug,
      occurred_on: values.occurred_on,
      notes: optionalText(values.notes),
      items,
    };
    const checked = CheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const isCurrent = startRequest();
    try {
      // A row keeps the lot version from when it was added; after a 409 the reloaded version is sent.
      const versions = await lotVersions(values.rows.map((row) => row.incoming_slug));
      const current = { ...body, items: items.map((item) => ({ ...item, expected_lot_version: versions.get(item.lot_slug) ?? item.expected_lot_version })) };
      const saved = handover
        ? await edit.mutateAsync({ ...current, expected_version: handover.version })
        : await create.mutateAsync(current);
      if (!isCurrent()) return;
      onOpenChange(false);
      if (!handover && has(PERMISSIONS.qc.handoverRead)) void navigate({ to: "/qc/handover/$slug", params: { slug: saved.slug } });
    } catch (error) {
      if (!isCurrent()) return;
      // 422 HANDOVER_DESTINATION_*: the server refused the destination for these lots (BR8, AB4); show it at the field.
      if (error instanceof ApiClientError && error.status === 422 && apiErrorCode(error)?.startsWith("HANDOVER_DESTINATION_")) {
        form.setError("destination_warehouse_slug", { type: "server", message: error.message });
        return;
      }
      showQCApiError(error, form.setError, mapPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader
          icon={FilePlus2}
          title={handover ? `Revisi ${handover.handover_number}` : "Draft Penyerahan ke Gudang RM"}
          description={handover
            ? "Revisi kembali ke DRAFT. Approval revisi lama tetap tercatat, tetapi tidak berlaku lagi."
            : "Alokasikan GOOD bebas. Stok pindah hanya saat gudang RM menerima fisik."}
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
          <SelectForm
            name="destination_warehouse_slug"
            control={form.control}
            label="Gudang Tujuan"
            required
            options={destinations.options}
            placeholder="Pilih gudang tujuan"
            isLoading={destinations.isLoading}
            error={errors.destination_warehouse_slug}
            description={destinations.emptyMessage ?? undefined}
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <DatePickerForm name="occurred_on" control={form.control} label="Tanggal penyerahan" error={errors.occurred_on} />
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Tambah lot dari Incoming</span>
              <SelectFilter
                aria-label="Pilih Incoming dengan GOOD bebas"
                value={incomingSlug ?? null}
                options={incomingOptions}
                placeholder="Pilih Incoming"
                canSearching
                onSearchChange={setSearch}
                searchMaxLength={100}
                isLoading={candidates.isLoading}
                className="h-9 w-full text-xs"
                onChange={(value) => setIncomingSlug(String(value))}
              />
            </div>
          </div>
          {incomingSlug && (
            <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-border p-3">
              {incoming.isLoading && <p className="text-xs text-muted-foreground">Memuat lot…</p>}
              {!incoming.isLoading && freeLots.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada lot GOOD bebas yang belum dipilih.</p>}
              {incoming.data && freeLots.map(({ item, lot }) => (
                <div key={lot.slug} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    {item.rm.name} · <span className="font-mono">{lot.lot_code}</span> · GOOD bebas {qty(lot.free_good_qty, item.rm.uom)}
                  </span>
                  <Button type="button" size="sm" variant="outline" className="h-7"
                    onClick={() => incoming.data && addLot({
                      lot_slug: lot.slug,
                      expected_lot_version: lot.version,
                      qty: lot.free_good_qty,
                      incoming_slug: incoming.data.slug,
                      lot_code: lot.lot_code,
                      rm_name: item.rm.name,
                      uom: item.rm.uom,
                      incoming_number: incoming.data.incoming_number,
                      source_warehouse_slug: incoming.data.qc_warehouse.slug,
                      source_name: incoming.data.qc_warehouse.name,
                      destination_warehouse_slug: incoming.data.destination_warehouse?.slug ?? "",
                      destination_name: incoming.data.destination_warehouse?.name ?? "—",
                      free_good_qty: lot.free_good_qty,
                      fg: lot.fg ?? null,
                    })}>
                    <Plus className="mr-1 size-3.5" aria-hidden /> Tambah
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
              Lot dialokasikan{source ? ` · dari ${watched[0]?.source_name}` : ""}
            </p>
            {rows.fields.length === 0 && <p className="text-xs text-muted-foreground">Belum ada lot.</p>}
            {rows.fields.map((field, index) => (
              <div key={field.id} className="grid grid-cols-1 gap-2 rounded-md border border-border p-3 md:grid-cols-[1fr_10rem_auto] md:items-end">
                <div className="text-xs">
                  <p className="text-sm font-bold text-foreground">{field.rm_name} · <span className="font-mono">{field.lot_code}</span></p>
                  <p className="text-muted-foreground">
                    {field.incoming_number} · {field.source_name}
                    {field.free_good_qty !== null && <> · GOOD bebas {qty(field.free_good_qty, field.uom)}</>}
                  </p>
                  {field.fg && <p className="font-semibold text-info">→ FG {field.fg.code} · {field.fg.name} (masuk stok FG, jumlah bulat)</p>}
                </div>
                <InputForm name={`rows.${index}.qty`} control={form.control} type="number" step={field.fg ? "1" : "0.01"} min="0" blankNumberValue={null} label="Jumlah GOOD" />
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Hapus lot ${field.lot_code}`} onClick={() => rows.remove(index)}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            {watched.length > 0 && !source && (
              <p role="alert" className="text-xs text-destructive">Lot berbeda gudang asal. Pisahkan ke dokumen lain.</p>
            )}
          </div>
          <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant="success" disabled={isSubmitting || watched.length === 0}>
              {isSubmitting ? "Menyimpan..." : handover ? "Simpan Revisi" : "Simpan Draft"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
