import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { RequestRmPlanningSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/shared/permissions";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";

const schema = RequestRmPlanningSchema.pick({ quantity: true }).required();
export function NeedOverrideDialog({ row, period, open, onOpenChange, onSubmit, onReset }: {
  row: ResponseForecastRmDTO;
  period: { month: number; year: number };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (quantity: number) => Promise<void>;
  onReset: () => Promise<void>;
}) {
  const month = row.planning?.monthly.find((item) => item.month === period.month && item.year === period.year);
  const { has } = usePermissions();
  const canAdjust = has(PERMISSIONS.forecastRm.adjust);
  const form = useForm<{ quantity: string }>({ defaultValues: { quantity: "" } });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => { if (open) { form.reset({ quantity: month ? String(month.effective_need) : "" }); setError(""); } }, [open, month, form]);
  const run = async (reset: boolean) => {
    if (!canAdjust || !month || month.locked || pending || (reset && month.override_need === null)) return;
    const raw = form.getValues("quantity").trim();
    const parsed = schema.safeParse({ quantity: raw === "" ? undefined : Number(raw) });
    if (!reset && (!/^\d+(\.\d{1,2})?$/.test(raw) || !parsed.success)) { setError("Kebutuhan wajib berupa angka nonnegatif, maksimal 2 desimal."); return; }
    setPending(true); setError("");
    try { if (reset) await onReset(); else if (parsed.success) await onSubmit(parsed.data.quantity); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal menyimpan kebutuhan."); }
    finally { setPending(false); }
  };
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}><DialogContent>
    <DialogHeader><DialogTitle>Ubah Kebutuhan RM</DialogTitle><DialogDescription>{row.rm_name} · {formatForecastPeriod(period.month, period.year)}</DialogDescription></DialogHeader>
    <p className="text-sm text-muted-foreground">Sumber: {month ? formatQty(month.source_need) : "Planning tidak tersedia"}</p>
    {month?.locked && <p role="status">Periode terkunci. Kebutuhan tidak dapat diubah.</p>}
    <Form methods={form} onSubmit={(event) => { event.preventDefault(); void run(false); }} className="space-y-4">
      <label htmlFor="rm-need-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">Kebutuhan efektif</label>
      <Input id="rm-need-quantity" inputMode="decimal" {...form.register("quantity")} disabled={!canAdjust || !month || month.locked || pending} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button>
        <Can perm={PERMISSIONS.forecastRm.adjust}>{month && month.override_need !== null && <Button type="button" variant="outline" disabled={month.locked || pending} onClick={() => void run(true)}>Reset override</Button>}<Button type="submit" disabled={!canAdjust || !month || month.locked || pending}>{pending ? "Menyimpan…" : "Simpan"}</Button></Can>
      </div>
    </Form>
  </DialogContent></Dialog>;
}
