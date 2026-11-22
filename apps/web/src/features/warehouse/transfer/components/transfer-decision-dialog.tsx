import { useEffect } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { RequestStockTransferActionSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { RequestStockTransferActionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";

const DecisionFormSchema = RequestStockTransferActionSchema.omit({ idempotency_key: true, expected_version: true }).extend({
  reason: z.string().trim().max(500, "Alasan maksimal 500 karakter").optional(),
});
type DecisionFormValues = z.input<typeof DecisionFormSchema>;
interface Props {
  open: boolean;
  title: string;
  requiresReason?: boolean;
  pending?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  summary?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (body: Omit<RequestStockTransferActionDTO, "idempotency_key">) => Promise<unknown>;
}

export function TransferDecisionDialog({ open, title, requiresReason = false, pending = false, confirmLabel = "Simpan", cancelLabel = "Batal", destructive = false, summary, onOpenChange, onConfirm }: Props) {
  const form = useForm<DecisionFormValues>({ resolver: zodResolver(DecisionFormSchema), defaultValues: { reason: "" } });
  useEffect(() => { form.reset({ reason: "" }); }, [form, open]);

  const submit = form.handleSubmit(async (values) => {
    if (requiresReason && !values.reason?.trim()) {
      form.setError("reason", { message: "Alasan wajib diisi" });
      return;
    }
    try {
      await onConfirm({ reason: values.reason?.trim() || undefined });
      onOpenChange(false);
    } catch (error) {
      const unmappedMessages: string[] = [];
      const routeError: UseFormSetError<DecisionFormValues> = (name, fieldError, options) => {
        if (requiresReason && name === "reason") form.setError("reason", fieldError, options);
        else if (fieldError.message) unmappedMessages.push(fieldError.message);
      };
      const mapped = handleApiFormError(error, routeError, {
        mapPath: (path) => requiresReason && (path === "reason" || (Array.isArray(path) && path.length === 1 && path[0] === "reason")) ? "reason" : null,
        onUnmappedIssue: (message) => unmappedMessages.push(message),
      });
      if (unmappedMessages.length > 0) form.setError("root.server", { message: unmappedMessages.join(" · ") });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan keputusan" });
    }
  });

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
    <Form methods={form} noValidate onSubmit={submit}>
      {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
      {requiresReason && <TextareaForm control={form.control} name="reason" label="Alasan" maxLength={500} required error={form.formState.errors.reason} />}
      {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{cancelLabel}</Button><Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>{pending ? "Menyimpan..." : confirmLabel}</Button></DialogFooter>
    </Form>
  </DialogContent></Dialog>;
}
