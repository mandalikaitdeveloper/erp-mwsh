import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { QC_ISSUE_RELEASE_ERROR_CODE, RequestQCIssueReleaseSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { useActionReleaseIssue } from "../use.issue";
import { releasableQty, releaseCapMessage } from "../issue-forms";
import { applyQCIssues, showQCApiError } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { QCItemIdentity, qcItemUnitText, qcLineUnit, qcQty } from "@/features/qc/components/qc-item-display";

type Values = { qty: number | null; reason: string };

const ReleaseCheckSchema = RequestQCIssueReleaseSchema.pick({ issue_item_slug: true, qty: true, reason: true });

const mapPath = (path: string): "qty" | "reason" | null => (path === "qty" || path === "reason" ? path : null);

// "Lepas ke Good": one LOAN issue line, REJECT to GOOD at the QC Warehouse, in the line unit (BR48, AC62).
export function IssueReleaseDialog({ open, onOpenChange, issue, itemSlug }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: ResponseQCIssueDTO;
  itemSlug: string | null;
}) {
  const release = useActionReleaseIssue(issue.slug);
  const form = useForm<Values>({ defaultValues: { qty: null, reason: "" } });
  const startRequest = useQCDialogSession(open);
  const { errors, isSubmitting } = form.formState;
  const item = (issue.items ?? []).find((entry) => entry.slug === itemSlug);

  useEffect(() => {
    if (open) form.reset({ qty: null, reason: "" });
  }, [open, itemSlug, form]);

  if (!item) return null;
  const maximum = releasableQty(item);
  const equivalent = qcItemUnitText(item.lot, form.watch("qty"));

  const submit = form.handleSubmit(async (values) => {
    const body = { issue_item_slug: item.slug, qty: values.qty ?? 0, reason: values.reason };
    const checked = ReleaseCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, mapPath);
      return;
    }
    const capMessage = releaseCapMessage(maximum, checked.data.qty, qcLineUnit(item.lot));
    if (capMessage) {
      form.setError("qty", { type: "validate", message: capMessage });
      return;
    }
    const isCurrent = startRequest();
    try {
      await release.mutateAsync({ ...checked.data, expected_version: issue.version });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof ApiClientError && error.status === 422 && apiErrorCode(error) === QC_ISSUE_RELEASE_ERROR_CODE.QC_RELEASE_QTY_INVALID) {
        form.setError("qty", { type: "server", message: error.message });
        return;
      }
      showQCApiError(error, form.setError, mapPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <QCDialogHeader icon={PackageCheck} title="Lepas ke Good" description="Barang pinjaman yang sudah kembali berpindah dari REJECT ke GOOD di Gudang QC." />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <div className="rounded-md border border-border p-3 text-xs">
            <p className="text-sm font-bold text-foreground"><QCItemIdentity row={item.lot} /> · <span className="font-mono">{item.lot.lot_code}</span></p>
            <p className="text-muted-foreground">
              Kembali {qcQty(item.lot, item.returned_qty)} · sudah dilepas {qcQty(item.lot, item.released_qty ?? 0)} · maksimum{" "}
              <span className="font-bold text-foreground">{qcQty(item.lot, maximum)}</span>
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <InputForm name="qty" control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Jumlah" error={errors.qty} />
            {equivalent && <span className="text-xs text-muted-foreground">{equivalent}</span>}
          </div>
          <TextareaForm name="reason" control={form.control} label="Alasan" maxLength={500} error={errors.reason} />
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant="success" disabled={isSubmitting}>
              {isSubmitting ? "Menyimpan..." : "Lepas ke Good"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
