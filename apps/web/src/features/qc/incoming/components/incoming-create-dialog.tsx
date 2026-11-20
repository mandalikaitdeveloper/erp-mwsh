import { useEffect, useMemo } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { useNavigate } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { RequestQCIncomingSchema, validateQCIncomingRequest, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCreate, useQCWarehouseOptions } from "../use.incoming";
import { apiErrorCode } from "@/lib/api";
import { arrivalRoom, buildArrivalItems, initialArrivalRow, SJ_FILE_REQUIRED_MESSAGE, type ArrivalRow } from "../incoming-forms";
import { IncomingCreateFiles } from "./incoming-create-files";
import { applyQCIssues, optionalText, showQCApiError, syncRows, todayInJakarta } from "@/features/qc/qc-form";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, qty } from "@/features/qc/components/qc-ui";

// The two file lists live in the form so a reset on open drops them and a server issue lands on their area.
type Values = {
  sj_number: string;
  sj_date: string;
  qc_warehouse_slug: string;
  notes: string;
  rows: ArrivalRow[];
  sj_files: QCFileSelection[];
  packing_list_files: QCFileSelection[];
};
type PoItem = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];

// Same picks as the create route; the API rechecks the PO remainder and active allocations.
const CreateCheckSchema = RequestQCIncomingSchema
  .pick({ po_slug: true, expected_po_version: true, sj_number: true, sj_date: true, qc_warehouse_slug: true, notes: true, items: true })
  .required({ po_slug: true, expected_po_version: true, sj_number: true, sj_date: true, qc_warehouse_slug: true, items: true })
  .superRefine(validateQCIncomingRequest);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (path === "sj_number" || path === "sj_date" || path === "qc_warehouse_slug" || path === "notes") return path;
  // A file issue of the API names its part: it goes to the area of that file.
  if (path.startsWith("sj_files")) return "sj_files";
  if (path.startsWith("packing_list_files")) return "packing_list_files";
  const match = /^items\.(\d+)(?:\.sj_qty)?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  return row === undefined ? null : `rows.${row}.sj_qty`;
};

const initialValues = (items: PoItem[]): Values => ({
  sj_number: "",
  sj_date: todayInJakarta(),
  qc_warehouse_slug: "",
  notes: "",
  rows: items.map(initialArrivalRow),
  sj_files: [],
  packing_list_files: [],
});

// Catat Kedatangan from PO Open. Creating an Incoming adds no stock and no PO receipt (QC-01).
export function IncomingCreateDialog({ open, onOpenChange, po, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  po: ResponsePurchaseOrderDTO;
  /** The caller's own success notice (Purchase shows one); the QC navigation below stays as it is. */
  onCreated?: (incoming: ResponseQCIncomingDTO) => void;
}) {
  const navigate = useNavigate();
  const { has } = usePermissions();
  const create = useIncomingCreate();
  const items = useMemo(() => (po.items ?? []).filter((item) => arrivalRoom(item) > 0), [po.items]);
  const form = useForm<Values>({ defaultValues: initialValues(items) });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;

  const warehouses = useQCWarehouseOptions({ enabled: open, canReadWarehouse: has(PERMISSIONS.warehouse.read) });

  useEffect(() => {
    if (open) form.reset(initialValues(items));
  }, [open, form]);

  // A 409 reload can change which PO items have room. Keep each typed quantity on its own item.
  const itemKey = items.map((item) => item.slug).join(",");
  useEffect(() => {
    const rows = form.getValues("rows");
    const bySlug = new Map(items.map((item) => [item.slug, item]));
    // A new row starts at its room (Dapat dicatat); a typed value stays on its item.
    const next = syncRows(rows, items.map((item) => item.slug), (row) => row.po_item_slug, (slug) => {
      const item = bySlug.get(slug);
      return item ? initialArrivalRow(item) : { po_item_slug: slug, sj_qty: null };
    });
    if (next !== rows) form.setValue("rows", [...next]);
  }, [itemKey, form]);

  const submit = form.handleSubmit(async (values) => {
    const { items: wireItems, wireRows } = buildArrivalItems(values.rows);
    const body = {
      po_slug: po.slug,
      expected_po_version: po.version,
      sj_number: values.sj_number.trim(),
      sj_date: values.sj_date,
      qc_warehouse_slug: values.qc_warehouse_slug,
      notes: optionalText(values.notes),
      items: wireItems,
    };
    const mapPath = pathMapper(wireRows);
    const checked = CreateCheckSchema.safeParse(body);
    const needsSJ = values.sj_files.length === 0;
    if (!checked.success || needsSJ) {
      if (!checked.success) applyQCIssues(checked.error.issues, form.setError, mapPath);
      if (needsSJ) form.setError("sj_files", { type: "validate", message: SJ_FILE_REQUIRED_MESSAGE });
      return;
    }
    const isCurrent = startRequest();
    try {
      const incoming = await create.mutateAsync({ payload: body, sj_files: values.sj_files, packing_list_files: values.packing_list_files });
      if (!isCurrent()) return;
      onOpenChange(false);
      onCreated?.(incoming);
      if (has(PERMISSIONS.qc.incomingRead)) void navigate({ to: "/qc/incoming/$slug", params: { slug: incoming.slug } });
    } catch (error) {
      if (!isCurrent()) return;
      // The server code QC_SJ_DOCUMENT_REQUIRED belongs to the Surat Jalan area, not to the dialog.
      if (apiErrorCode(error) === "QC_SJ_DOCUMENT_REQUIRED") form.setError("sj_files", { type: "server", message: SJ_FILE_REQUIRED_MESSAGE });
      else showQCApiError(error, form.setError, mapPath);
    }
  });

  const setFiles = (field: "sj_files" | "packing_list_files") => (files: QCFileSelection[]) => {
    form.setValue(field, files);
    form.clearErrors(field);
    form.clearErrors("root");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <QCDialogHeader icon={Truck} title="Catat Kedatangan" description="Kedatangan belum menambah stok atau penerimaan PO. QC menerima fisik sesudahnya." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <InputForm name="sj_number" control={form.control} label="Nomor SJ" maxLength={100} />
            <DatePickerForm name="sj_date" control={form.control} label="Tanggal SJ" error={errors.sj_date} />
            <div className="md:col-span-2">
              <SelectForm
                name="qc_warehouse_slug"
                control={form.control}
                label="Gudang QC"
                options={warehouses.options}
                placeholder="Pilih gudang QC"
                isLoading={warehouses.isLoading}
                error={errors.qc_warehouse_slug}
                description={warehouses.emptyMessage ?? undefined}
              />
            </div>
          </div>
          <IncomingCreateFiles
            sjFiles={form.watch("sj_files")}
            packingFiles={form.watch("packing_list_files")}
            onSjChange={setFiles("sj_files")}
            onPackingChange={setFiles("packing_list_files")}
            sjError={errors.sj_files?.message}
            packingError={errors.packing_list_files?.message}
            disabled={isSubmitting}
          />
          <div className="flex flex-col gap-2">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Jumlah per item pada SJ</p>
            <p className="text-xs text-muted-foreground">Sisa PO baru berkurang saat QC Terima Fisik.</p>
            {items.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada sisa supplier yang dapat dialokasikan.</p>}
            {items.map((item, index) => (
              <div key={item.slug} className="grid grid-cols-1 gap-2 rounded-md border border-border p-3 md:grid-cols-[1fr_12rem] md:items-end">
                <div className="text-xs">
                  <p className="text-sm font-bold text-foreground">{item.rm.name}</p>
                  <p className="text-muted-foreground">
                    Sisa supplier {qty(item.qc?.supplier_open_qty ?? item.open_qty, item.rm.uom)} · Kedatangan aktif {qty(item.qc?.active_incoming_qty ?? 0, item.rm.uom)} · Dapat dicatat{" "}
                    {qty(arrivalRoom(item), item.rm.uom)}
                  </p>
                </div>
                <InputForm name={`rows.${index}.sj_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Qty SJ" />
              </div>
            ))}
          </div>
          <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting || items.length === 0}>
              {isSubmitting ? "Menyimpan..." : "Catat Kedatangan"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
