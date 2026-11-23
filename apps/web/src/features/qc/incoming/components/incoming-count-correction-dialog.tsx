import { useEffect } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RequestQCIncomingSchema, validateQCIncomingRequest, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingCorrectCount, useIncomingMutationSession } from "../use.incoming";
import { buildCountCorrection, canMatchSJ, countFinalQuantity, countPathMapper, validateCountCorrectionReason, validateCountRows, type CountCorrectionRow } from "../incoming-forms";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, QCQty } from "../../components/qc-ui";
import type { IncomingCorrectionTarget } from "./incoming-lots";

type CountTarget = Extract<IncomingCorrectionTarget, { kind: "COUNT" }>;
type Values = { rows: CountCorrectionRow[] };

const CountCheckSchema = RequestQCIncomingSchema
  .pick({ count_items: true })
  .required({ count_items: true })
  .superRefine(validateQCIncomingRequest);

const initialRow = (target: CountTarget): CountCorrectionRow => ({
  lot_slug: target.lot.slug,
  expected_lot_version: target.lot.version,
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
  const correct = useIncomingCorrectCount(incoming.slug, sessionId);
  const form = useForm<Values>({ defaultValues: { rows: [initialRow(target)] } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const row = form.watch("rows.0") ?? initialRow(target);
  const matchSJ = canMatchSJ(target.item);
  const reference = matchSJ ? target.item.sj_qty : target.lot.received_qty;
  const actual = countFinalQuantity(row, reference);
  const above = row.choice !== null && actual > target.lot.accepted_qty;

  useEffect(() => {
    if (open) form.reset({ rows: [initialRow(target)] });
  }, [open, target, form]);

  const submit = form.handleSubmit(async ({ rows }) => {
    const current = { ...initialRow(target), ...rows[0], expected_lot_version: target.lot.version };
    const correctionReason = validateCountCorrectionReason(current.correction_reason);
    const countIssues = validateCountRows([{ ...current, reason: current.correction_reason }], new Map([[current.lot_slug, reference]]));
    if (correctionReason) form.setError(`rows.0.${correctionReason.field}`, { type: "validate", message: correctionReason.message });
    countIssues.forEach(({ field, message }) => {
      if (field === "root") form.setError("root", { type: "validate", message });
      else if (field === "reason") form.setError("rows.0.correction_reason", { type: "validate", message: "Alasan koreksi wajib diisi" });
      else form.setError(`rows.0.${field}` as FieldPath<Values>, { type: "validate", message });
    });
    if (correctionReason || countIssues.length > 0) return;

    const { items, wireRows } = buildCountCorrection(current, reference, target.lot.accepted_qty);
    const mapPath = countPathMapper(wireRows, [current], true);
    const checked = CountCheckSchema.safeParse({ count_items: items });
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const reason = current.correction_reason.trim();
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
      if (isCurrent()) showQCApiError(error, form.setError, mapPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <QCDialogHeader icon={ClipboardCheck} title="Koreksi Hitung" description="Balik hitung terakhir lot ini dan catat hasil hitung baru." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-bold text-foreground">
              {target.item.rm.name} · <span className="font-mono">{target.lot.lot_code}</span>
            </legend>
            <p className="text-xs text-muted-foreground">
              {matchSJ && <>SJ <QCQty value={target.item.sj_qty} uom={target.item.rm.uom} /> · </>}
              Diterima <QCQty value={target.lot.received_qty} uom={target.item.rm.uom} /> · Hitung sebelumnya <QCQty value={target.count.actual_qty} uom={target.item.rm.uom} />
            </p>
            <ToggleGroup
              type="single"
              value={row.choice ?? ""}
              onValueChange={(value) => {
                form.clearErrors("root");
                form.setValue("rows.0.choice", value ? value as CountCorrectionRow["choice"] : null, { shouldDirty: true });
                form.clearErrors(["rows.0.short_qty", "rows.0.over_qty", "rows.0.correction_reason"]);
              }}
              aria-label={`Hasil koreksi hitung ${target.lot.lot_code}`}
              className="w-full flex-wrap"
            >
              {matchSJ && <ToggleGroupItem value="sj">Sesuai SJ</ToggleGroupItem>}
              {!matchSJ && <ToggleGroupItem value="received">Sesuai Diterima</ToggleGroupItem>}
              <ToggleGroupItem value="difference">Ada Selisih</ToggleGroupItem>
            </ToggleGroup>
            {row.choice === "difference" && (
              <div className="grid grid-cols-1 gap-2">
                <InputForm name="rows.0.short_qty" control={form.control} type="number" step="0.01" min="0" label="Kurang" error={errors.rows?.[0]?.short_qty} />
                <InputForm name="rows.0.over_qty" control={form.control} type="number" step="0.01" min="0" label="Lebih" error={errors.rows?.[0]?.over_qty} />
              </div>
            )}
            {row.choice !== null && <p className="text-sm font-semibold text-foreground">Jumlah akhir <QCQty value={actual} uom={target.item.rm.uom} /></p>}
            {above && <InputForm name="rows.0.over_receipt_reason" control={form.control} label="Alasan kelebihan terhadap sisa PO" maxLength={500} error={errors.rows?.[0]?.over_receipt_reason} />}
            <TextareaForm name="rows.0.correction_reason" control={form.control} label="Alasan koreksi" required maxLength={500} error={errors.rows?.[0]?.correction_reason} />
          </fieldset>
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
