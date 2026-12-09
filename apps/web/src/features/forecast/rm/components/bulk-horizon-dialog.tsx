import { useEffect, useState } from "react";
import { CalendarRange } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { RequestRmPlanningSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PERMISSIONS } from "@/shared/permissions";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

const schema = RequestRmPlanningSchema.pick({ item_ids: true, total_need_horizon: true }).required();
export function BulkHorizonDialog({ itemIds, initialHorizon = 2, materialName, startPeriod, open, onOpenChange, onSubmit }: {
  itemIds: string[]; open: boolean; onOpenChange: (open: boolean) => void;
  onSubmit: (horizon: number) => Promise<void>; initialHorizon?: number;
  materialName?: string; startPeriod?: { month: number; year: number };
}) {
  const { has } = usePermissions();
  const canAdjust = has(PERMISSIONS.forecastRm.adjust);
  const form = useForm<{ horizon: string }>({ defaultValues: { horizon: "2" } });
  const horizonValue = useWatch({ control: form.control, name: "horizon" });
  const selectedHorizon = Number(horizonValue);
  const validHorizon = /^\d+$/.test(horizonValue) && Number.isInteger(selectedHorizon) && selectedHorizon >= 1 && selectedHorizon <= 12;
  const endIndex = startPeriod ? startPeriod.month - 1 + selectedHorizon - 1 : 0;
  const range = startPeriod && validHorizon
    ? `${formatForecastPeriod(startPeriod.month, startPeriod.year)} – ${formatForecastPeriod(endIndex % 12 + 1, startPeriod.year + Math.floor(endIndex / 12))}`
    : null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (open) { form.reset({ horizon: String(initialHorizon) }); setError(""); } }, [open, form, initialHorizon]);
  const save = async () => {
    if (!canAdjust || pending) return;
    const raw = form.getValues("horizon").trim();
    const parsed = schema.safeParse({ item_ids: itemIds, total_need_horizon: raw === "" ? undefined : Number(raw) });
    if (!/^\d+$/.test(raw) || !parsed.success) { setError("Pilih 1–500 item unik dan horizon bulat 1–12 bulan."); return; }
    setPending(true); setError("");
    try { await onSubmit(parsed.data.total_need_horizon); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal menyimpan horizon."); }
    finally { setPending(false); }
  };
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}><DialogContent className="max-w-lg gap-5">
    <DialogHeader className="flex flex-row items-start gap-3"><div className="shrink-0 rounded-md bg-primary/10 p-2.5"><CalendarRange className="size-5 text-primary" /></div><div className="min-w-0 space-y-1"><DialogTitle className="text-base font-bold text-foreground">Horizon Total Need</DialogTitle><DialogDescription>{itemIds.length === 1 && materialName ? materialName : `${itemIds.length} item dipilih`} · horizon 1–12 bulan</DialogDescription></div></DialogHeader>
    <Form methods={form} className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="space-y-2"><Label htmlFor="rm-bulk-horizon" className="text-[10px] font-extrabold uppercase text-muted-foreground">Horizon (bulan)</Label>
      <Input id="rm-bulk-horizon" inputMode="numeric" {...form.register("horizon")} disabled={!canAdjust || pending} className="h-10 text-sm tabular-nums" aria-describedby="rm-horizon-help" />
      <div role="group" aria-label="Pilihan cepat horizon" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[2, 3, 6, 12].map(months => <Button key={months} type="button" size="sm" variant={selectedHorizon === months ? "default" : "outline"} aria-pressed={selectedHorizon === months} disabled={!canAdjust || pending} onClick={() => { form.setValue("horizon", String(months)); setError(""); }}>{months} bulan</Button>)}</div>
      <p id="rm-horizon-help" className="text-xs text-muted-foreground">Pilih jumlah bulan yang dijumlahkan ke Total Need. Angka kebutuhan bulanan tetap mengikuti sumber atau override.</p></div>
      <div className="space-y-1 rounded-md border border-border bg-muted/50 p-4"><p className="text-[10px] font-extrabold uppercase text-muted-foreground">Rentang kebutuhan</p><p className="text-sm font-bold text-foreground">{range ?? (validHorizon ? `${selectedHorizon} bulan dari periode tabel` : "Masukkan horizon 1–12 bulan")}</p><p className="text-xs text-muted-foreground">{itemIds.length === 1 ? "Berlaku hanya untuk material ini." : `Berlaku untuk ${itemIds.length} item yang dipilih.`}</p></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button><Can perm={PERMISSIONS.forecastRm.adjust}><Button type="submit" disabled={pending || itemIds.length === 0 || itemIds.length > 500}>{pending ? "Menyimpan…" : "Simpan horizon"}</Button></Can></div>
    </Form>
  </DialogContent></Dialog>;
}
