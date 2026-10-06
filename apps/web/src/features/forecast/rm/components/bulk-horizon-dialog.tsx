import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { RequestRmPlanningSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/shared/permissions";

const schema = RequestRmPlanningSchema.pick({ rm_slugs: true, total_need_horizon: true }).required();
export function BulkHorizonDialog({ rmSlugs, open, onOpenChange, onSubmit }: {
  rmSlugs: string[]; open: boolean; onOpenChange: (open: boolean) => void;
  onSubmit: (horizon: number) => Promise<void>;
}) {
  const { has } = usePermissions();
  const canAdjust = has(PERMISSIONS.forecastRm.adjust);
  const form = useForm<{ horizon: string }>({ defaultValues: { horizon: "2" } });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (open) { form.reset({ horizon: "2" }); setError(""); } }, [open, form]);
  const save = async () => {
    if (!canAdjust || pending) return;
    const raw = form.getValues("horizon").trim();
    const parsed = schema.safeParse({ rm_slugs: rmSlugs, total_need_horizon: raw === "" ? undefined : Number(raw) });
    if (!/^\d+$/.test(raw) || !parsed.success) { setError("Pilih 1–500 RM unik dan horizon bulat 1–12 bulan."); return; }
    setPending(true); setError("");
    try { await onSubmit(parsed.data.total_need_horizon); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal menyimpan horizon."); }
    finally { setPending(false); }
  };
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}><DialogContent>
    <DialogHeader><DialogTitle>Horizon Total Need</DialogTitle><DialogDescription>{rmSlugs.length} RM dipilih. Tentukan horizon 1–12 bulan.</DialogDescription></DialogHeader>
    <Form methods={form} className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label htmlFor="rm-bulk-horizon" className="text-[10px] font-extrabold uppercase text-muted-foreground">Horizon (bulan)</label>
      <Input id="rm-bulk-horizon" inputMode="numeric" {...form.register("horizon")} disabled={!canAdjust || pending} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Batal</Button><Can perm={PERMISSIONS.forecastRm.adjust}><Button type="submit" disabled={pending || rmSlugs.length === 0 || rmSlugs.length > 500}>{pending ? "Menyimpan…" : "Simpan horizon"}</Button></Can></div>
    </Form>
  </DialogContent></Dialog>;
}
