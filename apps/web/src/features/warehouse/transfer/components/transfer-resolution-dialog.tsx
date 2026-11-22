import { useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { RequestStockTransferResolutionSchema, type RequestStockTransferResolutionDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { transferResolutionKindLabels } from "../transfer.labels";

const ResolutionFormBaseSchema = RequestStockTransferResolutionSchema.omit({ idempotency_key: true, expected_version: true });
type ResolutionFormValues = z.input<typeof ResolutionFormBaseSchema>;
interface Props {
  open: boolean;
  lineId: string;
  itemName: string;
  entityType: ResponseStockTransferDTO["entity_type"];
  maximum: number;
  pending?: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (body: Omit<RequestStockTransferResolutionDTO, "idempotency_key" | "expected_version">) => Promise<unknown>;
}

export function TransferResolutionDialog({ open, lineId, itemName, entityType, maximum, pending = false, onOpenChange, onSave }: Props) {
  const schema = useMemo(() => ResolutionFormBaseSchema.superRefine((values, ctx) => {
    if (values.qty > maximum) ctx.addIssue({ code: "custom", path: ["qty"], message: `Jumlah tidak boleh melebihi ${maximum}` });
    if (entityType === "FG" && !Number.isInteger(values.qty)) ctx.addIssue({ code: "custom", path: ["qty"], message: "Jumlah Finish Good harus bilangan bulat" });
  }), [entityType, maximum]);
  const form = useForm<ResolutionFormValues>({ resolver: zodResolver(schema), defaultValues: { line_id: lineId, kind: "RETURN", qty: maximum, reason: "" } });
  useEffect(() => { form.reset({ line_id: lineId, kind: "RETURN", qty: maximum, reason: "" }); }, [form, lineId, maximum, open]);

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSave(ResolutionFormBaseSchema.parse(values));
      onOpenChange(false);
    } catch (error) {
      const mapped = handleApiFormError(error, form.setError, { onUnmappedIssue: (message) => form.setError("root.server", { message }) });
      if (!mapped) form.setError("root.server", { message: error instanceof Error ? error.message : "Gagal menyimpan penyelesaian" });
    }
  });

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Selesaikan Selisih: {itemName}</DialogTitle></DialogHeader>
    <p className="text-xs text-muted-foreground">Sisa selisih: {maximum}</p>
    <Form methods={form} noValidate onSubmit={submit}>
      <div className="space-y-3"><div className="flex gap-2" aria-label="Jenis penyelesaian">{(["RETURN", "LOSS"] as const).map((kind) => { const selected = form.watch("kind") === kind; return <Button key={kind} type="button" variant={selected ? "secondary" : "outline"} className={cn(selected && "border-primary bg-primary/10 text-primary")} aria-pressed={selected} onClick={() => form.setValue("kind", kind)}>{transferResolutionKindLabels[kind]}</Button>; })}</div>
        <InputForm control={form.control} name="qty" label="Jumlah" type="number" min="0.01" max={maximum} step={entityType === "FG" ? 1 : 0.01} required error={form.formState.errors.qty} />
        <TextareaForm control={form.control} name="reason" label="Alasan" maxLength={500} required error={form.formState.errors.reason} />
        {form.formState.errors.root?.server?.message && <p role="alert" className="text-destructive">{form.formState.errors.root.server.message}</p>}
      </div>
      <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button><Button type="submit" disabled={pending}>{pending ? "Menyimpan..." : "Simpan"}</Button></DialogFooter>
    </Form>
  </DialogContent></Dialog>;
}
