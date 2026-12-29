import { useEffect, useState } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type RmBulkAction = "horizon" | "reset" | "hide" | "show";

export function BulkMaterialDialog<Row extends Pick<ResponseForecastRmDTO, "item_id" | "name" | "sku">>({ responsive, action, rows, onClose, onChoose, fullScope = false, isLoading = false, isError = false, onRetry }: {
    action: RmBulkAction | null; rows: Row[];
    onClose: () => void; onChoose: (rows: Row[], action: RmBulkAction) => void;
    responsive?: boolean; fullScope?: boolean; isLoading?: boolean; isError?: boolean; onRetry?: () => void;
}) {
    const [slugs, setSlugs] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    useEffect(() => { setSlugs([]); setSearch(""); }, [action, rows]);
    const chosen = rows.filter(row => slugs.includes(row.item_id));
    const term = search.trim().toLowerCase();
    const visibleRows = rows.filter(row => !term || row.name.toLowerCase().includes(term) || row.sku.toLowerCase().includes(term));
    const allVisibleChosen = visibleRows.length > 0 && visibleRows.every(row => slugs.includes(row.item_id));
    return <Dialog open={action !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <DialogContent className="max-w-lg gap-4">
            <DialogHeader><DialogTitle className="text-base font-bold">{action === "reset" ? (responsive ? "Hapus Forecast" : "Bulk Reset") : action === "hide" ? "Sembunyikan item" : action === "show" ? "Tampilkan item" : "Bulk horizon"}</DialogTitle><DialogDescription>{fullScope ? "Pilih item dari seluruh data sesuai kategori dan filter aktif, termasuk halaman lain." : "Pilih item dari halaman tabel ini."} Seleksi tabel tetap tersimpan.</DialogDescription></DialogHeader>
            {isLoading && <p role="status" className="text-sm text-muted-foreground">Memuat seluruh item…</p>}
            {isError && <div role="alert" className="flex items-center justify-between gap-2"><p className="text-sm text-destructive">Gagal memuat item.</p><Button variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button></div>}
            {fullScope && <Input type="search" aria-label="Cari item berdasarkan SKU atau nama" placeholder="Cari SKU atau nama item…" value={search} disabled={isLoading || isError} onChange={event => setSearch(event.target.value)} />}
            {term && <p className="text-xs text-muted-foreground">Menampilkan {visibleRows.length} dari {rows.length} item</p>}
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{chosen.length} dari {rows.length} item dipilih</span><Button size="sm" variant="ghost" disabled={isLoading || isError || !visibleRows.length} onClick={() => setSlugs(previous => allVisibleChosen ? previous.filter(slug => !visibleRows.some(row => row.item_id === slug)) : [...new Set([...previous, ...visibleRows.map(row => row.item_id)])])}>{allVisibleChosen ? "Batal semua" : fullScope ? "Pilih semua" : "Pilih semua di halaman"}</Button></div>
            {!isLoading && !isError && !rows.length && <p className="text-sm text-muted-foreground">Tidak ada item yang memenuhi syarat {fullScope ? "sesuai filter aktif" : "pada halaman ini"}.</p>}
            {!isLoading && !isError && rows.length > 0 && !visibleRows.length && <p className="text-sm text-muted-foreground">Tidak ada item yang cocok dengan pencarian.</p>}
            <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {visibleRows.map(row => <label key={row.item_id} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-muted/50"><Checkbox disabled={isLoading || isError} checked={slugs.includes(row.item_id)} onCheckedChange={checked => setSlugs(previous => checked === true ? [...previous, row.item_id] : previous.filter(slug => slug !== row.item_id))} /><span className="min-w-0"><span className="block text-sm font-bold">{row.name}</span><span className="block text-[9px] text-muted-foreground">{row.sku}</span></span></label>)}
            </div>
            {chosen.length > 500 && <p role="alert" className="text-sm text-destructive">Maksimal 500 item per perubahan. Persempit filter atau pilih maksimal 500 item.</p>}
            <div className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="outline" onClick={onClose}>Batal</Button><Button disabled={isLoading || isError || !chosen.length || chosen.length > 500} onClick={() => { if (action) onChoose(chosen, action); }}>Lanjut</Button></div>
        </DialogContent>
    </Dialog>;
}
