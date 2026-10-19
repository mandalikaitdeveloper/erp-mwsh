import { useEffect } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { cn } from "@/lib/utils";
import { useIncomingDecide } from "../use.incoming";
import { buildDecisionItems, holdAfterDecision, type DecisionRow } from "../incoming-forms";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, qty } from "../../components/qc-ui";

type Values = { rows: DecisionRow[] };
type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type LotRow = { item: Item; lot: Item["lots"][number] };

const DecisionCheckSchema = RequestQCIncomingSchema
  .pick({ decision_items: true })
  .required({ decision_items: true })
  .superRefine(validateQCIncomingRequest);

const ROW_FIELDS = ["good_qty", "reject_qty", "reason", "notes"] as const;
const isRowField = (value: string | undefined): value is (typeof ROW_FIELDS)[number] => ROW_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  const match = /^decision_items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  // "GOOD + REJECT must be positive" is reported on the item; show it under GOOD.
  const field = match[2] ?? "good_qty";
  return isRowField(field) ? `rows.${row}.${field}` : null;
};

// Only counted lots with HOLD can get a decision; sampling does not release the rest of the lot.
const decidableLots = (incoming: ResponseQCIncomingDTO): LotRow[] =>
  (incoming.items ?? []).flatMap((item) => item.lots.filter((lot) => lot.hold_qty > 0 && lot.counted_at !== null).map((lot) => ({ item, lot })));

const initialRows = (lots: LotRow[]): DecisionRow[] =>
  lots.map(({ lot }) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: null, reject_qty: null, reason: "", notes: "" }));

export function IncomingDecisionDialog({ open, onOpenChange, incoming }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incoming: ResponseQCIncomingDTO;
}) {
  const decide = useIncomingDecide(incoming.slug);
  const lots = decidableLots(incoming);
  const form = useForm<Values>({ defaultValues: { rows: initialRows(lots) } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const watched = form.watch("rows");

  useEffect(() => {
    if (open) form.reset({ rows: initialRows(decidableLots(incoming)) });
  }, [open, form]);

  const versions = new Map(lots.map(({ lot }) => [lot.slug, lot.version]));

  const submit = form.handleSubmit(async (values) => {
    const current = values.rows.map((row) => ({ ...row, expected_lot_version: versions.get(row.lot_slug) ?? row.expected_lot_version }));
    const { items, wireRows } = buildDecisionItems(current);
    const mapPath = pathMapper(wireRows);
    const checked = DecisionCheckSchema.safeParse({ decision_items: items });
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const isCurrent = startRequest();
    try {
      await decide.mutateAsync({ decision_items: items, expected_version: incoming.version });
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
          icon={ShieldCheck}
          title="Keputusan Kualitas"
          description="Isi jumlah GOOD dan REJECT dari saldo HOLD. Sisa yang belum diputuskan tetap HOLD."
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          {lots.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada lot terhitung dengan saldo HOLD.</p>}
          {lots.map(({ item, lot }) => {
            // Rows keep their lot slug; a reload after 409 can change the lot list.
            const index = watched.findIndex((entry) => entry.lot_slug === lot.slug);
            const row = watched[index];
            if (!row) return null;
            const left = holdAfterDecision(lot.hold_qty, row.good_qty, row.reject_qty);
            return (
              <fieldset key={lot.slug} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <legend className="px-1 text-sm font-bold text-foreground">
                  {item.rm.name} · <span className="font-mono">{lot.lot_code}</span>
                </legend>
                <p className="text-xs text-muted-foreground">
                  HOLD {qty(lot.hold_qty, item.rm.uom)} · sisa HOLD sesudah keputusan{" "}
                  <span className={cn("font-mono font-bold tabular-nums", left < 0 ? "text-destructive" : "text-foreground")}>{qty(left, item.rm.uom)}</span>
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  <InputForm name={`rows.${index}.good_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="GOOD" />
                  <InputForm name={`rows.${index}.reject_qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="REJECT" />
                  {(row.reject_qty ?? 0) > 0 && (
                    <InputForm name={`rows.${index}.reason`} control={form.control} label="Alasan reject" maxLength={500} />
                  )}
                  <InputForm name={`rows.${index}.notes`} control={form.control} label="Catatan (opsional)" maxLength={2000} />
                </div>
              </fieldset>
            );
          })}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting || lots.length === 0}>
              {isSubmitting ? "Menyimpan..." : "Simpan Keputusan"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
