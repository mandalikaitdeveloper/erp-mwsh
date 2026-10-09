import { useEffect, useState } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type RmBulkAction = "horizon" | "reset" | "hide" | "show";

export function BulkMaterialDialog<Row extends Pick<ResponseForecastRmDTO, "rm_slug" | "rm_name" | "rm_code">>({ action, rows, onClose, onChoose, fullScope = false, isLoading = false, isError = false, onRetry }: {
    action: RmBulkAction | null; rows: Row[];
    onClose: () => void; onChoose: (rows: Row[], action: RmBulkAction) => void;
    fullScope?: boolean; isLoading?: boolean; isError?: boolean; onRetry?: () => void;
}) {
    const [slugs, setSlugs] = useState<string[]>([]);
    const [search, setSearch] = useState("");
    useEffect(() => { setSlugs([]); setSearch(""); }, [action, rows]);
    const chosen = rows.filter(row => slugs.includes(row.rm_slug));
    const term = search.trim().toLowerCase();
    const visibleRows = rows.filter(row => !term || row.rm_name.toLowerCase().includes(term) || (row.rm_code ?? "").toLowerCase().includes(term));
    const allVisibleChosen = visibleRows.length > 0 && visibleRows.every(row => slugs.includes(row.rm_slug));
    return <Dialog open={action !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <DialogContent className="max-w-lg gap-4">
            <DialogHeader><DialogTitle className="text-base font-bold">{action === "reset" ? "Bulk Reset" : action === "hide" ? "Hide RM" : action === "show" ? "Tampilkan RM" : "Bulk horizon"}</DialogTitle><DialogDescription>{fullScope ? "Pilih material dari seluruh data sesuai kategori dan filter aktif, termasuk halaman lain." : "Pilih material dari halaman tabel ini."} Seleksi tabel tetap tersimpan.{(action === "hide" || action === "show") && " Hanya RM dengan WO periode ini yang dapat dipilih."}</DialogDescription></DialogHeader>
            {isLoading && <p role="status" className="text-sm text-muted-foreground">Memuat seluruh material…</p>}
            {isError && <div role="alert" className="flex items-center justify-between gap-2"><p className="text-sm text-destructive">Gagal memuat material.</p><Button variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button></div>}
            {action === "horizon" && <Input type="search" aria-label="Cari material berdasarkan nama atau barcode" placeholder="Cari nama material atau barcode…" value={search} disabled={isLoading || isError} onChange={event => setSearch(event.target.value)} />}
            {term && <p className="text-xs text-muted-foreground">Menampilkan {visibleRows.length} dari {rows.length} RM</p>}
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{chosen.length} dari {rows.length} RM dipilih</span><Button size="sm" variant="ghost" disabled={isLoading || isError || !visibleRows.length} onClick={() => setSlugs(previous => allVisibleChosen ? previous.filter(slug => !visibleRows.some(row => row.rm_slug === slug)) : [...new Set([...previous, ...visibleRows.map(row => row.rm_slug)])])}>{allVisibleChosen ? "Batal semua" : fullScope ? "Pilih semua" : "Pilih semua di halaman"}</Button></div>
            {!isLoading && !isError && !rows.length && <p className="text-sm text-muted-foreground">Tidak ada RM yang memenuhi syarat {fullScope ? "sesuai filter aktif" : "pada halaman ini"}.</p>}
            {!isLoading && !isError && rows.length > 0 && !visibleRows.length && <p className="text-sm text-muted-foreground">Tidak ada material yang cocok dengan pencarian.</p>}
            <div className="max-h-72 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {visibleRows.map(row => <label key={row.rm_slug} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-muted/50"><Checkbox disabled={isLoading || isError} checked={slugs.includes(row.rm_slug)} onCheckedChange={checked => setSlugs(previous => checked === true ? [...previous, row.rm_slug] : previous.filter(slug => slug !== row.rm_slug))} /><span className="min-w-0"><span className="block text-sm font-bold">{row.rm_name}</span><span className="block text-[9px] text-muted-foreground">{row.rm_code ?? "Tanpa kode"}</span></span></label>)}
            </div>
            {chosen.length > 500 && <p role="alert" className="text-sm text-destructive">Maksimal 500 RM per perubahan. Persempit filter atau pilih maksimal 500 RM.</p>}
            <div className="flex justify-end gap-2 border-t border-border pt-4"><Button variant="outline" onClick={onClose}>Batal</Button><Button disabled={isLoading || isError || !chosen.length || chosen.length > 500} onClick={() => { if (action) onChoose(chosen, action); }}>Lanjut</Button></div>
        </DialogContent>
    </Dialog>;
}
