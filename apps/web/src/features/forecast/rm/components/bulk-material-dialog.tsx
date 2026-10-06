import { useEffect, useState } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type RmBulkAction = "horizon" | "reset" | "hide" | "show";

export function BulkMaterialDialog({ action, rows, onClose, onChoose }: {
    action: RmBulkAction | null; rows: ResponseForecastRmDTO[];
    onClose: () => void; onChoose: (rows: ResponseForecastRmDTO[], action: RmBulkAction) => void;
}) {
    const [slugs, setSlugs] = useState<string[]>([]);
    useEffect(() => { setSlugs([]); }, [action, rows]);
    const chosen = rows.filter(row => slugs.includes(row.rm_slug));
    return <Dialog open={action !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <DialogContent className="max-w-lg gap-4">
            <DialogHeader><DialogTitle className="text-base font-bold">{action === "reset" ? "Bulk Reset" : action === "hide" ? "Hide RM" : action === "show" ? "Tampilkan RM" : "Bulk horizon"}</DialogTitle><DialogDescription>Pilih material dari halaman tabel ini. Seleksi tabel tetap tersimpan.{(action === "hide" || action === "show") && " Hanya RM dengan WO periode ini yang dapat dipilih."}</DialogDescription></DialogHeader>
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{chosen.length} dari {rows.length} RM dipilih</span><Button size="sm" variant="ghost" onClick={() => setSlugs(chosen.length === rows.length ? [] : rows.map(row => row.rm_slug))}>{chosen.length === rows.length ? "Batal semua" : "Pilih semua di halaman"}</Button></div>
            {!rows.length && <p className="text-sm text-muted-foreground">Tidak ada RM yang memenuhi syarat pada halaman ini.</p>}
            <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {rows.map(row => <label key={row.rm_slug} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-muted/50"><Checkbox checked={slugs.includes(row.rm_slug)} onCheckedChange={checked => setSlugs(previous => checked === true ? [...previous, row.rm_slug] : previous.filter(slug => slug !== row.rm_slug))} /><span className="min-w-0"><span className="block text-sm font-bold">{row.rm_name}</span><span className="block text-[9px] text-muted-foreground">{row.rm_code ?? "Tanpa kode"}</span></span></label>)}
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="outline" onClick={onClose}>Batal</Button><Button disabled={!chosen.length || chosen.length > 500} onClick={() => { if (action) onChoose(chosen, action); }}>Lanjut</Button></div>
        </DialogContent>
    </Dialog>;
}
