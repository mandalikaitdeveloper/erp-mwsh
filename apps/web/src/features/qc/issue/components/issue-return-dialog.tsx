import { useEffect, useRef, useState } from "react";
import { useForm, type Control, type FieldErrors, type FieldPath, type FieldValues } from "react-hook-form";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { RequestQCIssueSchema, validateQCIssueRequest, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import type { IssueReturn } from "../use.issue";
import { buildEventItems, type EventRow } from "../issue-forms";
import { applyQCIssues, optionalText, showQCApiError, syncRows } from "@/features/qc/qc-form";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { useReturnFocusToPage } from "@/features/qc/incoming/use.return-focus";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { QCItemIdentity, qcItemUnitText, qcQty } from "@/features/qc/components/qc-item-display";

type Item = NonNullable<ResponseQCIssueDTO["items"]>[number];
type Values = { notes: string; rows: EventRow[] };

const ReturnCheckSchema = RequestQCIssueSchema
  .pick({ notes: true, event_items: true })
  .required({ event_items: true })
  .superRefine(validateQCIssueRequest);

// event_items.<i>(.qty) → rows.<row>.qty, shared by the return and settlement dialogs.
export const eventRowPath = (wireRows: readonly number[], path: string): `rows.${number}.qty` | null => {
  const match = /^event_items\.(\d+)/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  return row === undefined ? null : `rows.${row}.qty`;
};

export const outstandingItems = (issue: ResponseQCIssueDTO): Item[] => (issue.items ?? []).filter((item) => item.outstanding_qty > 0);

// The lot version comes from the current detail, so a retry after a 409 reload sends the new version.
const eventRow = (item: Item): EventRow => ({ issue_item_slug: item.slug, expected_lot_version: item.lot.version, qty: null });

export const eventRows = (items: Item[]): EventRow[] => items.map(eventRow);

// Rows matched to the current outstanding items by slug (see syncRows).
export const syncEventRows = (rows: readonly EventRow[], items: Item[]): readonly EventRow[] => {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  return syncRows(rows, [...bySlug.keys()], (row) => row.issue_item_slug, (slug) => {
    const item = bySlug.get(slug);
    return item ? eventRow(item) : { issue_item_slug: slug, expected_lot_version: 0, qty: null };
  });
};

export function IssueEventRows<T extends FieldValues & { rows: EventRow[] }>({ items, control, errors }: {
  items: Item[];
  control: Control<T>;
  errors: FieldErrors<T>;
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada pinjaman outstanding.</p>}
      {items.map((item, index) => (
        <div key={item.slug} className="grid grid-cols-1 gap-2 rounded-md border border-border p-3 md:grid-cols-[1fr_10rem] md:items-end">
          <div className="text-xs">
            <p className="text-sm font-bold text-foreground"><QCItemIdentity row={item.lot} /> · <span className="font-mono">{item.lot.lot_code}</span></p>
            <p className="text-muted-foreground">
              Keluar {qcQty(item.lot, item.issued_qty)} · kembali {qcQty(item.lot, item.returned_qty)} · diselesaikan {qcQty(item.lot, item.settled_qty)} · outstanding{" "}
              <span className="font-bold text-foreground">{qcQty(item.lot, item.outstanding_qty)}</span>
            </p>
            {qcItemUnitText(item.lot, item.outstanding_qty) && <span className="block text-muted-foreground">{qcItemUnitText(item.lot, item.outstanding_qty)}</span>}
          </div>
          <InputForm
            name={`rows.${index}.qty`}
            control={control}
            type="number"
            step="0.01"
            min="0"
            blankNumberValue={null}
            label="Jumlah"
            error={errors.rows && Array.isArray(errors.rows) ? errors.rows[index]?.qty : undefined}
          />
        </div>
      ))}
    </div>
  );
}

// A return can be partial; goods of an older lot come back undecided for a new decision (spec A6), and goods of a new lot come back as GOOD (lot-release BR12).
type IssueReturnDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; issue: ResponseQCIssueDTO; recordReturn: IssueReturn };

// The page keeps it mounted, so the entries of an unknown save show again, read-only (DS-M07).
export function IssueReturnDialog({ open, onOpenChange, issue, recordReturn }: IssueReturnDialogProps) {
  const { command, uncertain, check } = recordReturn;
  const busy = command.isSaving;
  const kept = command.attempt !== null;
  const wireRows = useRef<readonly number[]>([]);
  // The quantities of a sent return belong to the items that it was sent with, also after a reload (DS-M07).
  const [sentItems, setSentItems] = useState<Item[]>([]);
  const items = kept ? sentItems : outstandingItems(issue);
  const form = useForm<Values>({ defaultValues: { notes: "", rows: eventRows(items) }, shouldFocusError: false });
  const returnFocus = useReturnFocusToPage(open);
  const leave = useLeaveUnknownSave(uncertain, () => onOpenChange(false));
  const { errors } = form.formState;
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(uncertain || busy);

  useEffect(() => {
    if (open && !kept) form.reset({ notes: "", rows: eventRows(outstandingItems(issue)) });
  }, [open, form]);

  // A 409 reload can change the outstanding items. Keep each typed quantity on its own item.
  const itemKey = items.map((item) => item.slug).join(",");
  useEffect(() => {
    if (kept) return;
    const rows = form.getValues("rows");
    const next = syncEventRows(rows, items);
    if (next !== rows) form.setValue("rows", [...next]);
  }, [itemKey, kept, form]);

  const pathOf = (path: string): FieldPath<Values> | null => (path === "notes" ? "notes" : eventRowPath(wireRows.current, path));
  useQCRefusal(recordReturn, (error) => {
    showQCApiError(error, form.setError, pathOf);
    focusFirstError();
    if (error.status === 409) void check();
  });
  const finish = async (sending: ReturnType<typeof command.resend>) => {
    const result = await sending.catch(() => null);
    if (result?.sent) onOpenChange(false);
  };

  const submit = form.handleSubmit(async (values) => {
    const versions = new Map(items.map((item) => [item.slug, item.lot.version]));
    const current = values.rows.map((row) => ({ ...row, expected_lot_version: versions.get(row.issue_item_slug) ?? row.expected_lot_version }));
    const { items: eventItems, wireRows: sentRows } = buildEventItems(current);
    wireRows.current = sentRows;
    const body = { notes: optionalText(values.notes), event_items: eventItems };
    const checked = ReturnCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, pathOf);
      focusFirstError();
      return;
    }
    setSentItems(items);
    await finish(command.submit({ ...body, expected_version: issue.version }));
  }, focusFirstError);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) leave.requestClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader icon={Undo2} title="Catat Pengembalian Pinjaman" description="Barang kembali ke stok lot. Jika masuk sebagai Belum diputuskan, putuskan kualitasnya lagi." />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
            <fieldset ref={fields} disabled={uncertain || busy} className="flex min-w-0 flex-col gap-3">
              <IssueEventRows items={items} control={form.control} errors={errors} />
              <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
            </fieldset>
            <QCFormError message={errors.root?.message} />
            {/* Beside the buttons: the form can be longer than the screen. */}
            {uncertain && <QCCommandNotice command={command} subject="pengembalian" onCheck={() => void check()} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={leave.requestClose}>
                {uncertain ? "Tutup" : "Batal"}
              </Button>
              {uncertain ? command.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => void finish(command.resend())}>Kirim Ulang</Button> : (
                <Button type="submit" size="sm" variant="success" disabled={busy || items.length === 0}>
                  {busy ? "Menyimpan..." : "Simpan Pengembalian"}
                </Button>
              )}
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}
