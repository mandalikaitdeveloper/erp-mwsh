import { useEffect } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import { RequestQCIssueSchema, validateQCIssueRequest, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { useIssueSettle } from "../use.issue";
import { buildEventItems, type EventRow } from "../issue-forms";
import { applyQCIssues, showQCApiError } from "../../qc-form";
import { useFocusFirstError } from "../../use.focus-first-error";
import { useQCDialogSession } from "../../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "../../components/qc-ui";
import { IssueEventRows, eventRowPath, eventRows, outstandingItems, syncEventRows } from "./issue-return-dialog";

type Values = { reason: string; rows: EventRow[] };

const SettleCheckSchema = RequestQCIssueSchema
  .pick({ reason: true, event_items: true })
  .required({ reason: true, event_items: true })
  .superRefine(validateQCIssueRequest);

// A loan that is used up or will not come back closes with a reasoned settlement.
// The goods already left QC on the loan, so the settlement does not reduce QC stock again (QC-13).
export function IssueSettlementDialog({ open, onOpenChange, issue }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: ResponseQCIssueDTO;
}) {
  const settle = useIssueSettle(issue.slug);
  const items = outstandingItems(issue);
  const form = useForm<Values>({ defaultValues: { reason: "", rows: eventRows(items) } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const [actions, focusFirstError] = useFocusFirstError<HTMLDivElement>();

  useEffect(() => {
    if (open) form.reset({ reason: "", rows: eventRows(outstandingItems(issue)) });
  }, [open, form]);

  // A 409 reload can change the outstanding items. Keep each typed quantity on its own item.
  const itemKey = items.map((item) => item.slug).join(",");
  useEffect(() => {
    const rows = form.getValues("rows");
    const next = syncEventRows(rows, items);
    if (next !== rows) form.setValue("rows", [...next]);
  }, [itemKey, form]);

  const submit = form.handleSubmit(async (values) => {
    const versions = new Map(items.map((item) => [item.slug, item.lot.version]));
    const current = values.rows.map((row) => ({ ...row, expected_lot_version: versions.get(row.issue_item_slug) ?? row.expected_lot_version }));
    const { items: eventItems, wireRows } = buildEventItems(current);
    const body = { reason: values.reason.trim(), event_items: eventItems };
    const mapPath = (path: string): FieldPath<Values> | null => (path === "reason" ? "reason" : eventRowPath(wireRows, path));
    const checked = SettleCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      focusFirstError();
      return;
    }
    const isCurrent = startRequest();
    try {
      await settle.mutateAsync({ ...body, expected_version: issue.version });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (!isCurrent()) return;
      showQCApiError(error, form.setError, mapPath);
      focusFirstError();
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <QCDialogHeader icon={FileCheck2} title="Selesaikan Pinjaman" description="Sisa pinjaman dicatat sebagai pemakaian. Saldo QC tidak berkurang lagi." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <IssueEventRows items={items} control={form.control} errors={errors} />
          <TextareaForm name="reason" control={form.control} label="Alasan penyelesaian" maxLength={500} error={errors.reason} />
          {errors.root?.message && <div data-form-error tabIndex={-1}><QCFormError message={errors.root.message} /></div>}
          <div ref={actions} className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting || items.length === 0}>
              {isSubmitting ? "Menyimpan..." : "Selesaikan"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
