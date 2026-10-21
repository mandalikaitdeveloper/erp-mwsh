import { useEffect, useState } from "react";
import { PencilLine } from "lucide-react";
import { useForm } from "react-hook-form";
import { RequestRmPlanningSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PERMISSIONS } from "@/shared/permissions";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";
import { formatRmQuantity } from "../recommendation-state";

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
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
    <DialogContent className="max-w-lg gap-5">
      <DialogHeader className="flex flex-row items-start gap-3">
        <div className="shrink-0 rounded-md bg-primary/10 p-2.5"><PencilLine className="size-5 text-primary" /></div>
        <div className="min-w-0 space-y-1">
          <DialogTitle className="text-base font-bold text-foreground">Ubah Kebutuhan RM</DialogTitle>
          <DialogDescription className="text-sm">{row.rm_name} · {formatForecastPeriod(period.month, period.year)}</DialogDescription>
          <p className="text-[9px] text-muted-foreground">{row.rm_code ?? "Tanpa kode"}</p>
        </div>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/50 p-4">
        <div><p className="text-[10px] font-extrabold uppercase text-muted-foreground">Kebutuhan sumber</p><p className="mt-1 text-sm font-bold tabular-nums text-foreground">{month ? formatRmQuantity(month.source_need) : "Tidak tersedia"}</p></div>
        <div><p className="text-[10px] font-extrabold uppercase text-muted-foreground">Nilai saat ini</p><p className="mt-1 text-sm font-bold tabular-nums text-foreground">{month ? formatRmQuantity(month.effective_need) : "Tidak tersedia"}</p><p className="text-[9px] text-muted-foreground">{month?.override_need != null ? "Override manual" : "Mengikuti sumber"}</p></div>
      </div>
      {row.planning?.anchor?.role === "ANCHOR" && (
        <p className="rounded-md border border-info/25 bg-info/10 p-3 text-xs text-info">
          Override hanya mengubah anchor; member tidak berubah
        </p>
      )}
      {month?.locked && <p role="status" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">Periode terkunci. Kebutuhan tidak dapat diubah.</p>}
      <Form methods={form} onSubmit={(event) => { event.preventDefault(); void run(false); }} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="rm-need-quantity" className="text-[10px] font-extrabold uppercase text-muted-foreground">Kebutuhan efektif</Label>
          <Input id="rm-need-quantity" inputMode="decimal" aria-describedby="rm-need-help" {...form.register("quantity")} disabled={!canAdjust || !month || month.locked || pending} className="h-10 text-sm tabular-nums" />
          <p id="rm-need-help" className="text-xs text-muted-foreground">Berlaku hanya untuk material dan bulan ini. Gunakan angka tanpa pemisah ribuan; desimal memakai titik. Nilai 0 tetap menjadi override.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <Can perm={PERMISSIONS.forecastRm.adjust}>{month && month.override_need !== null && <Button type="button" variant="outline" disabled={month.locked || pending} onClick={() => void run(true)} className="mr-auto">Reset override</Button>}</Can>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button>
          <Can perm={PERMISSIONS.forecastRm.adjust}><Button type="submit" disabled={!canAdjust || !month || month.locked || pending}>{pending ? "Menyimpan…" : "Simpan"}</Button></Can>
        </div>
      </Form>
    </DialogContent>
  </Dialog>;
}
