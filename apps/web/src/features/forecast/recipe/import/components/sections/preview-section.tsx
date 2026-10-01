import { useMemo, useState } from "react";
import type { RecipeImportModeDTO, ResponseFGRecipeImportPreviewDTO } from "@erp/shared/forecast/recipe/import/import.schema";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

export function PreviewSection({ preview, mode, pending, onMode, onExecute, onRestart }: { preview: ResponseFGRecipeImportPreviewDTO; mode: RecipeImportModeDTO | null; pending: boolean; onMode: (mode: RecipeImportModeDTO) => void; onExecute: () => void; onRestart: () => void }) {
    const [page, setPage] = useState(1);
    const groupErrors = useMemo(() => new Map(preview.groups.map(group => [group.fg_code, group.errors])), [preview]);
    const orphanErrors = useMemo(() => new Map(preview.orphan_errors.map(issue => [issue.row_number, issue.message])), [preview]);
    const maxPage = Math.max(1, Math.ceil(preview.rows.length / 100));
    return <section className="space-y-4">
        <h2 className="text-base font-bold">2. Tinjau dan pilih mode</h2>
        <p>{preview.total_fg} FG · {preview.total_rows} baris · {preview.valid_fg} FG valid · {preview.invalid_fg} FG dilewati · {preview.orphan_rows} baris tanpa kode FG valid</p>
        <p className="text-sm text-muted-foreground">Jika satu baris bermasalah, seluruh kelompok FG tersebut dilewati.</p>
        <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
            <TableHeader><TableRow>{["Baris CSV", "FG CODE", "RM BARCODE", "Quantity", "USE SIZE CALC", "Status", "Masalah"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{preview.rows.slice((page - 1) * 100, page * 100).map(row => {
                const issues = groupErrors.get(row.fg_code) ?? row.errors;
                const orphan = orphanErrors.get(row.row_number);
                const skipped = issues.length > 0 || !!orphan;
                return <TableRow key={row.row_number}><TableCell>{row.row_number}</TableCell><TableCell>{row.fg_code || "—"}</TableCell><TableCell>{row.rm_barcode || "—"}</TableCell><TableCell>{row.quantity_text}</TableCell><TableCell>{row.use_size_calc_text}</TableCell><TableCell>{skipped ? "Dilewati" : "Valid"}</TableCell><TableCell className="whitespace-normal">{orphan ?? issues.map(issue => `Baris ${issue.row_number}: ${issue.message}`).join("; ")}</TableCell></TableRow>;
            })}</TableBody>
        </Table>
        <div className="flex items-center gap-3"><Button type="button" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button><span>{page} / {maxPage}</span><Button type="button" variant="outline" disabled={page === maxPage} onClick={() => setPage(page + 1)}>Berikutnya</Button></div>
        {preview.orphan_errors.length > 0 && <p className="text-sm text-destructive">Baris tanpa kelompok FG valid: {preview.orphan_errors.map(issue => issue.row_number).join(", ")}</p>}
        <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border border-border p-4"><Button type="button" variant={mode === "replace" ? "default" : "outline"} aria-pressed={mode === "replace"} onClick={() => onMode("replace")}>Ganti resep yang ada</Button><p className="mt-2 text-sm">Mengganti seluruh bahan pada resep FG yang tercantum dalam file. Resep FG lain tetap tersimpan. Deskripsi mengikuti CSV.</p></div>
            <div className="rounded-md border border-border p-4"><Button type="button" variant={mode === "append" ? "default" : "outline"} aria-pressed={mode === "append"} onClick={() => onMode("append")}>Tambahkan bahan ke resep yang ada</Button><p className="mt-2 text-sm">Mempertahankan bahan sebelumnya dan menambahkan baris dari file di akhir. RM yang sama boleh muncul berulang. Deskripsi lama tetap tersimpan.</p></div>
        </div>
        <p className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-warning">Mengunggah ulang sebagai file baru adalah operasi baru. Pada mode tambah, bahan dari file akan ditambahkan lagi.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" disabled={mode === null || preview.valid_fg === 0 || pending} onClick={onExecute}>Mulai Import</Button><Button type="button" variant="outline" onClick={onRestart}>Ganti File</Button></div>
    </section>;
}
