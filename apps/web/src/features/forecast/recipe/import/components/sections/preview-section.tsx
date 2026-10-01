import { useMemo, useState } from "react";
import type { RecipeImportModeDTO, ResponseFGRecipeImportPreviewDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { ArrowLeft, ArrowRight, CheckCircle2, Play, RefreshCw } from "lucide-react";

export function PreviewSection({ preview, mode, pending, onMode, onExecute, onRestart }: { preview: ResponseFGRecipeImportPreviewDTO; mode: RecipeImportModeDTO | null; pending: boolean; onMode: (mode: RecipeImportModeDTO) => void; onExecute: () => void; onRestart: () => void }) {
    const [page, setPage] = useState(1);
    const groupErrors = useMemo(() => new Map(preview.groups.map(group => [group.fg_code, group.errors])), [preview]);
    const orphanErrors = useMemo(() => new Map(preview.orphan_errors.map(issue => [issue.row_number, issue.message])), [preview]);
    const maxPage = Math.max(1, Math.ceil(preview.rows.length / 100));
    return <section className="space-y-4">
        <h2 className="text-base font-bold">2. Tinjau dan pilih mode</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{[["Total FG", preview.total_fg], ["Total baris", preview.total_rows], ["FG valid", preview.valid_fg], ["FG dilewati", preview.invalid_fg], ["Tanpa kode", preview.orphan_rows]].map(([label, count]) => <div key={label} className="rounded-md border border-border bg-muted/30 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold tabular-nums text-foreground">{count}</p></div>)}</div>
        <p className="text-sm text-muted-foreground">Jika satu baris bermasalah, seluruh kelompok FG tersebut dilewati.</p>
        <div className="max-h-[400px] overflow-auto rounded-md border relative">
            <Table className="[&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_th]:border-r [&_td]:border-r [&_th]:border-border [&_td]:border-border [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0 [&_td]:border-t">
                <TableHeader><TableRow>{["Baris CSV", "FG CODE", "RM BARCODE", "Quantity", "USE SIZE CALC", "Status", "Masalah"].map(label => <TableHead key={label} className="bg-muted">{label}</TableHead>)}</TableRow></TableHeader>
                <TableBody>{preview.rows.slice((page - 1) * 100, page * 100).map(row => {
                    const issues = groupErrors.get(row.fg_code) ?? row.errors;
                    const orphan = orphanErrors.get(row.row_number);
                    const skipped = issues.length > 0 || !!orphan;
                    return <TableRow key={row.row_number}><TableCell>{row.row_number}</TableCell><TableCell>{row.fg_code || "—"}</TableCell><TableCell>{row.rm_barcode || "—"}</TableCell><TableCell>{row.quantity_text}</TableCell><TableCell>{row.use_size_calc_text}</TableCell><TableCell>{skipped ? "Dilewati" : "Valid"}</TableCell><TableCell className="whitespace-normal">{orphan ?? issues.map(issue => `Baris ${issue.row_number}: ${issue.message}`).join("; ")}</TableCell></TableRow>;
                })}</TableBody>
            </Table>
        </div>
        <div className="flex items-center justify-between gap-3"><Button type="button" variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}><ArrowLeft className="size-4" aria-hidden />Sebelumnya</Button><span className="text-xs font-bold text-muted-foreground">Halaman {page} / {maxPage}</span><Button type="button" variant="outline" size="sm" disabled={page === maxPage} onClick={() => setPage(page + 1)}>Berikutnya<ArrowRight className="size-4" aria-hidden /></Button></div>
        {(preview.invalid_fg > 0 || preview.orphan_errors.length > 0) && (
            <div className="rounded-md border border-destructive/25 bg-destructive/5 p-4">
                <h3 className="mb-2 text-sm font-bold text-destructive">Detail Data Tidak Valid (Dilewati)</h3>
                <div className="max-h-60 overflow-y-auto">
                    <ul className="space-y-1 text-sm text-destructive">
                        {preview.groups.filter(group => group.errors.length > 0).map(group => (
                            <li key={group.fg_code}>
                                <span className="font-bold">{group.fg_code}</span>: {group.errors.map(issue => `Baris ${issue.row_number}: ${issue.message}`).join("; ")}
                            </li>
                        ))}
                        {preview.orphan_errors.map((issue, index) => (
                            <li key={`orphan-${index}`}>Baris {issue.row_number}: {issue.message}</li>
                        ))}
                    </ul>
                </div>
            </div>
        )}
        <div className="grid gap-3 md:grid-cols-2">
            <button type="button" className={`rounded-md border p-4 text-left transition-colors ${mode === "replace" ? "border-primary bg-primary/10 ring-1 ring-primary/20" : "border-border bg-card hover:bg-muted/50"}`} aria-pressed={mode === "replace"} onClick={() => onMode("replace")}><span className="flex items-center gap-2 text-sm font-bold"><CheckCircle2 className={`size-4 ${mode === "replace" ? "text-primary" : "text-muted-foreground"}`} aria-hidden />Ganti resep yang ada</span><p className="mt-2 text-sm text-muted-foreground">Mengganti seluruh bahan pada resep FG yang tercantum dalam file. Resep FG lain tetap tersimpan. Deskripsi mengikuti CSV.</p></button>
            <button type="button" className={`rounded-md border p-4 text-left transition-colors ${mode === "append" ? "border-primary bg-primary/10 ring-1 ring-primary/20" : "border-border bg-card hover:bg-muted/50"}`} aria-pressed={mode === "append"} onClick={() => onMode("append")}><span className="flex items-center gap-2 text-sm font-bold"><CheckCircle2 className={`size-4 ${mode === "append" ? "text-primary" : "text-muted-foreground"}`} aria-hidden />Tambahkan bahan ke resep yang ada</span><p className="mt-2 text-sm text-muted-foreground">Mempertahankan bahan sebelumnya dan menambahkan baris dari file di akhir. RM yang sama boleh muncul berulang. Deskripsi lama tetap tersimpan.</p></button>
        </div>
        <p className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">Mengunggah ulang sebagai file baru adalah operasi baru. Pada mode tambah, bahan dari file akan ditambahkan lagi.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" disabled={mode === null || preview.valid_fg === 0 || pending} onClick={onExecute}><Play className="size-4" aria-hidden />Mulai Import</Button><Button type="button" variant="outline" onClick={onRestart}><RefreshCw className="size-4" aria-hidden />Ganti File</Button></div>
    </section>;
}
