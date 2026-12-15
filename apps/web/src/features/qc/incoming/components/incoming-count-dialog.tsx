import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
  type QCIncomingCountItemInputDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCount, useIncomingMutationSession } from "../use.incoming";
import { canMatchSJ, countPathMapper, countReference, isCountableLot, itemQtyIssue, itemQtyStep, type CountRow } from "../incoming-forms";
import { applyQCIssues, keepRows, optionalText, showQCApiError, syncRows } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty, qty } from "@/features/qc/components/qc-ui";
import { QCItemIdentity, qcItemUnitText, qcLineUnit } from "@/features/qc/components/qc-item-display";

type PhysicalCountRow = Omit<CountRow, "short_qty" | "over_qty"> & { actual_qty: number | null };
type Values = { rows: PhysicalCountRow[] };
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LotRow = { item: Item; lot: Item["lots"][number] };

const CountCheckSchema = RequestQCIncomingSchema
  .pick({ count_items: true })
  .required({ count_items: true })
  .superRefine(validateQCIncomingRequest);

const lotRows = (incoming: ResponseQCIncomingDTO): LotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter(isCountableLot).map((lot) => ({ item, lot })));

const blankRow = (lot_slug: string, version: number): PhysicalCountRow => ({
  lot_slug,
  expected_lot_version: version,
  choice: null,
  actual_qty: null,
  reason: "",
  over_receipt_reason: "",
});

const initialRows = (lots: LotRow[]) => lots.map(({ lot }) => blankRow(lot.slug, lot.version));

const referencesFor = (rows: LotRow[]): Map<string, number> => new Map(rows.map(({ item, lot }) => [lot.slug, countReference(item, lot)]));

export function IncomingCountDialog({ open, onOpenChange, incoming }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
}) {
  const sessionId = useIncomingMutationSession(open);
  const count = useIncomingCount(incoming.slug, sessionId);
  const [revealedOverReceiptReasons, setRevealedOverReceiptReasons] = useState<ReadonlySet<string>>(() => new Set());
  const lots = lotRows(incoming);
  const form = useForm<Values>({ defaultValues: { rows: initialRows(lots) } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");
  const versions = new Map(lots.map(({ lot }) => [lot.slug, lot.version]));
  const sjLots = new Set(lots.filter(({ item }) => canMatchSJ(item)).map(({ lot }) => lot.slug));
  const references = referencesFor(lots);

  useEffect(() => {
    if (open) {
      form.reset({ rows: initialRows(lotRows(incoming)) });
      setRevealedOverReceiptReasons(new Set());
    }
  }, [open, incoming.slug, form]);

  useEffect(() => {
    if (!open) return;
    const current = form.getValues("rows");
    const slugs = lots.map(({ lot }) => lot.slug);
    const next = syncRows(current, slugs, (row) => row.lot_slug, (slug) => {
      const version = versions.get(slug) ?? 0;
      return blankRow(slug, version);
    });
    if (next !== current) form.setValue("rows", [...next], { shouldDirty: false });
  }, [incoming, open, form]);

  const submit = form.handleSubmit(async (values) => {
    const current = syncRows(values.rows, lots.map(({ lot }) => lot.slug), (row) => row.lot_slug, (slug) => blankRow(slug, versions.get(slug) ?? 0)).map((row) => ({
      ...row,
      expected_lot_version: versions.get(row.lot_slug) ?? row.expected_lot_version,
      choice: row.choice === "sj" && !sjLots.has(row.lot_slug) ? "received" : row.choice,
    }));
    if (!current.some((row) => row.choice !== null)) {
      form.setError("root", { type: "validate", message: "Pilih Sesuai atau Ada Selisih pada minimal satu lot" });
      return;
    }
    const accepted = new Map(lots.map(({ lot }) => [lot.slug, lot.accepted_qty]));
    let valid = true;
    current.forEach((row, index) => {
      if (row.choice !== "difference") return;
      if (row.actual_qty === references.get(row.lot_slug)) {
        form.setError(`rows.${index}.actual_qty`, { type: "validate", message: "Jumlah sama dengan acuan. Pilih hasil yang sesuai." });
        valid = false;
      }
      // AC16 (BR15): an FG item takes whole numbers in the item unit; the server checks it again.
      const whole = itemQtyIssue(lots.find(({ lot }) => lot.slug === row.lot_slug)?.item ?? {}, row.actual_qty);
      if (whole) {
        form.setError(`rows.${index}.actual_qty`, { type: "validate", message: whole });
        valid = false;
      }
      if (!row.reason.trim()) {
        form.setError(`rows.${index}.reason`, { type: "validate", message: "Alasan selisih wajib diisi" });
        valid = false;
      }
    });
    if (!valid) return;

    const { items, wireRows } = keepRows(current, (row) => row.choice !== null, (row): QCIncomingCountItemInputDTO => {
      const actual = row.choice === "difference" ? row.actual_qty : references.get(row.lot_slug);
      const needsOverReason = (actual != null && actual > (accepted.get(row.lot_slug) ?? 0)) || revealedOverReceiptReasons.has(row.lot_slug);
      return {
        lot_slug: row.lot_slug,
        expected_lot_version: row.expected_lot_version,
        matches_sj: row.choice === "sj",
        ...(row.choice !== "sj" && actual != null && { actual_qty: actual }),
        ...(row.choice === "difference" && { reason: row.reason.trim() }),
        ...(needsOverReason && optionalText(row.over_receipt_reason) && { over_receipt_reason: row.over_receipt_reason.trim() }),
      };
    });
    const mapPath = countPathMapper(wireRows, current);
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
      if (isCurrent()) {
        showQCApiError(error, form.setError, mapPath);
        const revealed = current.flatMap((row, index) => form.getFieldState(`rows.${index}.over_receipt_reason`).error ? [row.lot_slug] : []);
        if (revealed.length > 0) setRevealedOverReceiptReasons((previous) => new Set([...previous, ...revealed]));
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader icon={ClipboardCheck} title="Hitung Kuantitas" description="Pilih hasil hitung fisik per lot. Lot tanpa pilihan tidak disimpan." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {lots.length === 0 && <p className="text-xs text-muted-foreground">Semua lot sudah dihitung. Gunakan Koreksi pada riwayat lot untuk mengubah hasil hitung.</p>}
          {lots.map(({ item, lot }) => {
            const index = watched.findIndex((entry) => entry.lot_slug === lot.slug);
            const row = watched[index];
            if (!row) return null;
            const canMatch = sjLots.has(lot.slug);
            const reference = references.get(lot.slug) ?? 0;
            const actual = row.choice === "difference" ? row.actual_qty : reference;
            const difference = actual === null ? null : Math.round((actual - reference) * 100) / 100;
            const showOverReceiptReason = row.choice !== null && (
              (actual !== null && actual > lot.accepted_qty) ||
              Boolean(errors.rows?.[index]?.over_receipt_reason) || revealedOverReceiptReasons.has(row.lot_slug)
            );
            return (
              <fieldset key={lot.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-bold text-foreground">
                  <QCItemIdentity row={item} /> · <span className="font-mono">{lot.lot_code}</span>
                </legend>
                <p className="text-xs text-muted-foreground">
                  {canMatch && <>SJ <QCQty value={item.sj_qty} uom={qcLineUnit(item)} /> · </>}
                  Diterima <QCQty value={lot.received_qty} uom={qcLineUnit(item)} />
                  {qcItemUnitText(item, lot.received_qty) && <>{" "}<span>{qcItemUnitText(item, lot.received_qty)}</span></>}
                </p>
                <ToggleGroup
                  type="single"
                  value={row.choice ?? ""}
                  onValueChange={(value) => {
                    form.clearErrors("root");
                    form.setValue(`rows.${index}.choice`, value ? value as CountRow["choice"] : null, { shouldDirty: true });
                    form.clearErrors([`rows.${index}.actual_qty`, `rows.${index}.reason`]);
                  }}
                  aria-label={`Hasil hitung ${lot.lot_code}`}
                  className="w-full flex-wrap"
                >
                  {canMatch && <ToggleGroupItem value="sj">Sesuai SJ</ToggleGroupItem>}
                  {!canMatch && <ToggleGroupItem value="received">Sesuai Diterima</ToggleGroupItem>}
                  <ToggleGroupItem value="difference">Ada Selisih</ToggleGroupItem>
                </ToggleGroup>
                {row.choice === "difference" && (
                  <div className="grid grid-cols-1 gap-2">
                    <InputForm name={`rows.${index}.actual_qty`} control={form.control} type="number" step={itemQtyStep(item)} min="0" blankNumberValue={null} label="Hasil hitung fisik" error={errors.rows?.[index]?.actual_qty} />
                    <InputForm name={`rows.${index}.reason`} control={form.control} label="Alasan selisih" maxLength={500} error={errors.rows?.[index]?.reason} />
                  </div>
                )}
                {row.choice !== null && actual !== null && (
                  <div aria-live="polite" className="flex flex-wrap gap-x-4 text-sm font-semibold">
                    <span>Jumlah akhir <QCQty value={actual} uom={qcLineUnit(item)} /></span>
                    {qcItemUnitText(item, actual) && <span className="font-normal text-muted-foreground">{qcItemUnitText(item, actual)}</span>}
                    {difference !== null && row.choice === "difference" && <span>Selisih {difference > 0 ? "+" : ""}{qty(difference, qcLineUnit(item))}</span>}
                  </div>
                )}
                {showOverReceiptReason && (
                  <InputForm name={`rows.${index}.over_receipt_reason`} control={form.control} label="Alasan kelebihan terhadap sisa PO" required maxLength={500} error={errors.rows?.[index]?.over_receipt_reason} />
                )}
              </fieldset>
            );
          })}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" variant="success" size="sm" disabled={isSubmitting || lots.length === 0}>
              {isSubmitting ? "Menyimpan..." : "Simpan Hitung"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
