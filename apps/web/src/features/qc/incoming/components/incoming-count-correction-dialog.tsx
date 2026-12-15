import { useEffect, useState } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RequestQCIncomingSchema, validateQCIncomingRequest, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCorrect, useIncomingMutationSession } from "../use.incoming";
import { buildCountCorrection, canMatchSJ, countFinalQuantity, countPathMapper, countReference, itemQtyIssue, itemQtyStep, shouldShowCountOverReceiptReason, validateCountCorrectionReason, validateCountRows, type CountCorrectionRow } from "../incoming-forms";
import { applyQCIssues, showQCApiError } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty } from "@/features/qc/components/qc-ui";
import { QCItemIdentity, QCItemQty, qcLineUnit } from "@/features/qc/components/qc-item-display";
import type { IncomingCountCorrectionTarget } from "./incoming-lots";

type CountTarget = IncomingCountCorrectionTarget;
type Values = { rows: CountCorrectionRow[] };

const CountCheckSchema = RequestQCIncomingSchema
  .pick({ count_items: true })
  .required({ count_items: true })
  .superRefine(validateQCIncomingRequest);

const initialRow = (lotSlug: string, lotVersion: number): CountCorrectionRow => ({
  lot_slug: lotSlug,
  expected_lot_version: lotVersion,
  choice: null,
  short_qty: 0,
  over_qty: 0,
  reason: "",
  correction_reason: "",
  over_receipt_reason: "",
});

export function IncomingCountCorrectionDialog({ open, onOpenChange, incoming, target }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
  target: CountTarget;
}) {
  const sessionId = useIncomingMutationSession(open);
  const correct = useIncomingCorrect(incoming.slug, sessionId);
  const [overReceiptReasonRevealed, setOverReceiptReasonRevealed] = useState(false);
  const candidate = (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({
    item,
    lot,
    count: lot.counts.find((count) => count.slug === target.sourceSlug),
  }))).find(({ lot, count }) => lot.slug === target.lotSlug && count !== undefined);
  const current = candidate?.count ? { ...candidate, count: candidate.count } : undefined;
  const sourceIsValid = current !== undefined && !current.count.reversed;
  const fallback = initialRow(target.lotSlug, current?.lot.version ?? 0);
  const form = useForm<Values>({ defaultValues: { rows: [fallback] } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const row = form.watch("rows.0") ?? fallback;
  const matchSJ = current ? canMatchSJ(current.item) : false;
  const reference = current ? countReference(current.item, current.lot) : 0;
  const actual = countFinalQuantity(row, reference);
  const showOverReceiptReason = shouldShowCountOverReceiptReason(
    row,
    reference,
    current?.count.previous_qty ?? 0,
    Boolean(errors.rows?.[0]?.over_receipt_reason) || overReceiptReasonRevealed,
  );

  useEffect(() => {
    if (open) {
      form.reset({ rows: [fallback] });
      setOverReceiptReasonRevealed(false);
    }
  }, [open, target.sourceSlug, target.lotSlug, form]);

  // A save reverses its own source count before the request settles; that is success, not an error.
  useEffect(() => {
    if (open && !sourceIsValid && !isSubmitting) form.setError("root", { type: "server", message: "Hitung sumber tidak tersedia atau sudah dikoreksi." });
  }, [open, sourceIsValid, isSubmitting, form]);

  const submit = form.handleSubmit(async ({ rows }) => {
    if (!sourceIsValid || !current) {
      form.setError("root", { type: "server", message: "Hitung sumber tidak tersedia atau sudah dikoreksi." });
      return;
    }
    const currentRow = { ...fallback, ...rows[0], lot_slug: current.lot.slug, expected_lot_version: current.lot.version };
    const correctionReason = validateCountCorrectionReason(currentRow.correction_reason);
    const countIssues = validateCountRows([{ ...currentRow, reason: currentRow.correction_reason }], new Map([[currentRow.lot_slug, reference]]));
    if (correctionReason) form.setError(`rows.0.${correctionReason.field}`, { type: "validate", message: correctionReason.message });
    countIssues.forEach(({ field, message }) => {
      // The dialog holds one lot, so the shared "at least one lot" message does not apply.
      if (field === "root") form.setError("root", { type: "validate", message: "Pilih hasil koreksi hitung" });
      else if (field === "reason") form.setError("rows.0.correction_reason", { type: "validate", message: "Alasan koreksi wajib diisi" });
      else form.setError(`rows.0.${field}` as FieldPath<Values>, { type: "validate", message });
    });
    // AC16 (BR15): the final quantity of an FG item is whole in the item unit.
    const whole = itemQtyIssue(current.item, countFinalQuantity(currentRow, reference));
    if (whole) form.setError(currentRow.over_qty > 0 ? "rows.0.over_qty" : "rows.0.short_qty", { type: "validate", message: whole });
    if (correctionReason || countIssues.length > 0 || whole) return;

    const { items, wireRows } = buildCountCorrection(currentRow, reference, current.count.previous_qty, shouldShowCountOverReceiptReason(
      currentRow,
      reference,
      current.count.previous_qty,
      Boolean(errors.rows?.[0]?.over_receipt_reason) || overReceiptReasonRevealed,
    ));
    const mapPath = countPathMapper(wireRows, [currentRow], true);
    const checked = CountCheckSchema.safeParse({ count_items: items });
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const reason = currentRow.correction_reason.trim();
    const isCurrent = startRequest();
    try {
      await correct.mutateAsync({
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
        correction_kind: "COUNT",
        source_event_slug: target.sourceSlug,
        reason,
        count_items: items,
      });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) {
        showQCApiError(error, form.setError, mapPath);
        if (form.getFieldState("rows.0.over_receipt_reason").error) setOverReceiptReasonRevealed(true);
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader icon={ClipboardCheck} title="Koreksi Hitung" description="Balik hitung terakhir lot ini dan catat hasil hitung baru." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {!sourceIsValid || !current ? null : <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-bold text-foreground">
              <QCItemIdentity row={current.item} /> · <span className="font-mono">{current.lot.lot_code}</span>
            </legend>
            <p className="text-xs text-muted-foreground">
              {matchSJ && <>SJ <QCQty value={current.item.sj_qty} uom={qcLineUnit(current.item)} /> · </>}
              Diterima <QCQty value={current.lot.received_qty} uom={qcLineUnit(current.item)} /> · Hitung sebelumnya <QCQty value={current.count.actual_qty} uom={qcLineUnit(current.item)} />
            </p>
            <ToggleGroup
              type="single"
              value={row.choice ?? ""}
              onValueChange={(value) => {
                form.clearErrors("root");
                form.setValue("rows.0.choice", value ? value as CountCorrectionRow["choice"] : null, { shouldDirty: true });
                form.clearErrors(["rows.0.short_qty", "rows.0.over_qty", "rows.0.correction_reason"]);
              }}
              aria-label={`Hasil koreksi hitung ${current.lot.lot_code}`}
              className="w-full flex-wrap"
            >
              {matchSJ && <ToggleGroupItem value="sj">Sesuai SJ</ToggleGroupItem>}
              {!matchSJ && <ToggleGroupItem value="received">Sesuai Diterima</ToggleGroupItem>}
              <ToggleGroupItem value="difference">Ada Selisih</ToggleGroupItem>
            </ToggleGroup>
            {row.choice === "difference" && (
              <div className="grid grid-cols-1 gap-2">
                <InputForm name="rows.0.short_qty" control={form.control} type="number" step={itemQtyStep(current.item)} min="0" label="Kurang" error={errors.rows?.[0]?.short_qty} />
                <InputForm name="rows.0.over_qty" control={form.control} type="number" step={itemQtyStep(current.item)} min="0" label="Lebih" error={errors.rows?.[0]?.over_qty} />
              </div>
            )}
            {row.choice !== null && <p className="text-sm font-semibold text-foreground">Jumlah akhir <QCItemQty row={current.item} value={actual} /></p>}
            {showOverReceiptReason && <InputForm name="rows.0.over_receipt_reason" control={form.control} label="Alasan kelebihan terhadap sisa PO" required maxLength={500} error={errors.rows?.[0]?.over_receipt_reason} />}
            <InputForm name="rows.0.correction_reason" control={form.control} label="Alasan koreksi" required maxLength={500} error={errors.rows?.[0]?.correction_reason} />
          </fieldset>}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" variant="success" size="sm" disabled={isSubmitting}>
              {isSubmitting ? "Menyimpan..." : "Simpan Koreksi"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
