import { useEffect, useId } from "react";
import { useForm } from "react-hook-form";
import { CircleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TextareaForm } from "@/components/ui/form/text.area";
import { StockReasonSchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { applyQCIssues, showQCApiError } from "../qc-form";
import { useQCDialogSession } from "../use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError } from "./qc-ui";

type ReasonValues = { reason: string; confirmed: boolean };

// One dialog for actions that need only a reason: cancel, reject, reverse, and corrections.
// onSubmit is a mutateAsync call; the hook owns the idempotency key and the 409 reload.
export function QCReasonDialog({
  open,
  onOpenChange,
  icon = CircleAlert,
  title,
  description,
  confirmLabel,
  destructive = false,
  confirmation,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon?: LucideIcon;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  // A statement the officer must tick before the action runs (for example, goods came back physically).
  confirmation?: string;
  onSubmit: (reason: string) => Promise<unknown>;
}) {
  const confirmId = useId();
  const form = useForm<ReasonValues>({ defaultValues: { reason: "", confirmed: false } });
  const startRequest = useQCDialogSession(open);
  const { isSubmitting, errors } = form.formState;

  useEffect(() => {
    if (open) form.reset({ reason: "", confirmed: false });
  }, [open, form]);

  const submit = form.handleSubmit(async ({ reason, confirmed }) => {
    const parsed = StockReasonSchema.safeParse(reason);
    if (!parsed.success) {
      applyQCIssues(parsed.error.issues.map((issue) => ({ ...issue, path: ["reason"] })), form.setError, (path) => (path === "reason" ? "reason" : null));
      return;
    }
    if (confirmation && !confirmed) {
      form.setError("confirmed", { type: "validate", message: "Centang konfirmasi sebelum melanjutkan" });
      return;
    }
    const isCurrent = startRequest();
    try {
      await onSubmit(parsed.data);
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) showQCApiError(error, form.setError, (path) => (path === "reason" ? "reason" : null));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent role={destructive ? "alertdialog" : "dialog"} className="max-w-md">
        <QCDialogHeader icon={icon} title={title} description={description} />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <TextareaForm name="reason" control={form.control} label="Alasan" maxLength={500} error={errors.reason} />
          {confirmation && (
            <div className="flex flex-col gap-1">
              <div className="flex items-start gap-2">
                <Checkbox
                  id={confirmId}
                  checked={form.watch("confirmed")}
                  onCheckedChange={(checked) => {
                    // confirmed is not a registered field, so handleSubmit never clears its error.
                    form.setValue("confirmed", checked === true, { shouldValidate: false });
                    form.clearErrors("confirmed");
                  }}
                  aria-invalid={Boolean(errors.confirmed)}
                />
                <label htmlFor={confirmId} className="text-xs font-semibold text-foreground">
                  {confirmation}
                </label>
              </div>
              {errors.confirmed?.message && <p role="alert" className="text-xs text-destructive">{errors.confirmed.message}</p>}
            </div>
          )}
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant={destructive ? "destructive" : "default"} disabled={isSubmitting}>
              {isSubmitting ? "Memproses..." : confirmLabel}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
