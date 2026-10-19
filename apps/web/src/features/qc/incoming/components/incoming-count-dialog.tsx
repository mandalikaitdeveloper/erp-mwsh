import { useEffect } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CheckboxForm } from "@/components/ui/form/checkbox";
import { InputForm } from "@/components/ui/form/input";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCount } from "../use.incoming";
import { buildCountItems, canMatchSJ, type CountRow } from "../incoming-forms";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty } from "../../components/qc-ui";

type Values = { rows: CountRow[] };
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LotRow = { item: Item; lot: Item["lots"][number] };

const CountCheckSchema = RequestQCIncomingSchema
  .pick({ count_items: true })
  .required({ count_items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["actual_qty", "reason", "over_receipt_reason", "matches_sj"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  const match = /^count_items\.(\d+)\.(\w+)$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined || !isRowField(match[2])) return null;
  return `rows.${row}.${match[2]}`;
};

const lotRows = (incoming: ResponseQCIncomingDTO): LotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ item, lot })));

// A lot that has no count yet is selected by default; a recount is a deliberate choice.
const initialRows = (lots: LotRow[]): CountRow[] =>
  lots.map(({ lot }) => ({
    lot_slug: lot.slug,
    expected_lot_version: lot.version,
    include: lot.counted_at === null,
    matches_sj: false,
    actual_qty: null,
    reason: "",
    over_receipt_reason: "",
  }));

export function IncomingCountDialog({ open, onOpenChange, incoming }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
}) {
  const count = useIncomingCount(incoming.slug);
  const lots = lotRows(incoming);
  const form = useForm<Values>({ defaultValues: { rows: initialRows(lots) } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");

  useEffect(() => {
    if (open) form.reset({ rows: initialRows(lotRows(incoming)) });
  }, [open, form]);

  // A newer lot version after a 409 reload is sent with the next attempt.
  const versions = new Map(lots.map(({ lot }) => [lot.slug, lot.version]));
  // A reload can add a lot to an item; a hidden "sesuai SJ" choice is then not sent.
  const sjLots = new Set(lots.filter(({ item }) => canMatchSJ(item)).map(({ lot }) => lot.slug));

  const submit = form.handleSubmit(async (values) => {
    const current = values.rows.map((row) => ({
      ...row,
      expected_lot_version: versions.get(row.lot_slug) ?? row.expected_lot_version,
      matches_sj: row.matches_sj && sjLots.has(row.lot_slug),
    }));
    const { items, wireRows } = buildCountItems(current, new Map(lots.map(({ lot }) => [lot.slug, lot.accepted_qty])));
    const mapPath = pathMapper(wireRows);
    const checked = CountCheckSchema.safeParse({ count_items: items });
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const isCurrent = startRequest();
    try {
      await count.mutateAsync({ count_items: items, expected_version: incoming.version, expected_po_version: incoming.po.version });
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
          icon={ClipboardCheck}
          title="Hitung Kuantitas"
          description="Centang sesuai SJ hanya sesudah barang fisik dihitung. Selisih wajib berisi jumlah aktual dan alasan."
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {lots.length === 0 && <p className="text-xs text-muted-foreground">Belum ada lot yang diterima.</p>}
          {lots.map(({ item, lot }) => {
            // Rows keep their lot slug; a reload after 409 can change the lot list.
            const index = watched.findIndex((entry) => entry.lot_slug === lot.slug);
            const row = watched[index];
            if (!row) return null;
            const canMatch = sjLots.has(lot.slug);
            const differs = row.include && !(row.matches_sj && canMatch);
            const above = differs && (row.actual_qty ?? 0) > lot.accepted_qty;
            return (
              <fieldset key={lot.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-bold text-foreground">
                  {item.rm.name} · <span className="font-mono">{lot.lot_code}</span>
                </legend>
                <p className="text-xs text-muted-foreground">
                  SJ item <QCQty value={item.sj_qty} uom={item.rm.uom} /> · Diakui saat ini <QCQty value={lot.accepted_qty} uom={item.rm.uom} />
                  {lot.counted_at ? " · sudah pernah dihitung" : " · belum dihitung"}
                </p>
                <div className="flex flex-wrap gap-4">
                  <CheckboxForm name={`rows.${index}.include`} control={form.control} label="Catat hitung lot ini" />
                  {row.include && canMatch && (
                    <CheckboxForm name={`rows.${index}.matches_sj`} control={form.control} label="Jumlah fisik sesuai SJ" error={errors.rows?.[index]?.matches_sj} />
                  )}
                </div>
                {row.include && !canMatch && (
                  <p className="text-xs text-muted-foreground">Item ini punya beberapa lot. Isi jumlah aktual per lot.</p>
                )}
                {differs && (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    <InputForm name={`rows.${index}.actual_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Jumlah aktual" />
                    <InputForm name={`rows.${index}.reason`} control={form.control} label="Alasan selisih" maxLength={500} />
                    {above && (
                      <div className="md:col-span-2">
                        <InputForm name={`rows.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terhadap sisa PO" maxLength={500} />
                      </div>
                    )}
                  </div>
                )}
              </fieldset>
            );
          })}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting || lots.length === 0}>
              {isSubmitting ? "Menyimpan..." : "Simpan Hitung"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
