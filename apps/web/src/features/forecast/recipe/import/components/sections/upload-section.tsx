import { CsvRulesAlert } from "@/components/import/csv-rules-alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileCheck2, UploadCloud } from "lucide-react";
import { FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";

export function UploadSection({ file, pending, onFile, onUpload }: { file: File | null; pending: boolean; onFile: (file: File | null) => void; onUpload: () => void }) {
    return <section className="space-y-4">
        <div><h2 className="text-base font-bold text-foreground">1. Unggah CSV</h2><p className="text-sm text-muted-foreground">Gunakan template export atau file dengan header yang sesuai.</p></div>
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-primary/40 bg-primary/5 p-8 text-center" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); onFile(event.dataTransfer.files.item(0)); }}>
            <div className="rounded-full bg-primary/10 p-3 text-primary"><UploadCloud className="size-6" aria-hidden /></div>
            <div><label htmlFor="recipe-csv" className="cursor-pointer text-sm font-bold text-foreground">Pilih atau tarik file CSV ke sini</label><p className="mt-1 text-xs text-muted-foreground">CSV, maksimal 10 MiB</p></div>
            <CsvRulesAlert />
            <Input id="recipe-csv" type="file" accept=".csv,text/csv" onChange={event => onFile(event.target.files?.item(0) ?? null)} />
            {file && <p className="flex items-center gap-2 rounded-md border border-success/25 bg-success/10 px-3 py-2 text-sm font-bold text-success"><FileCheck2 className="size-4" aria-hidden />{file.name}</p>}
        </div>
        <p className="text-sm text-muted-foreground">Maksimal 10 MiB dan 50.000 baris. Header wajib: {FG_RECIPE_IMPORT_REQUIRED_HEADERS.join(", ")}. Quantity memakai titik desimal (maksimal 6 desimal); USE SIZE CALC memakai TRUE atau FALSE.</p>
        <p className="text-sm text-muted-foreground">Simpan FG CODE dan RM BARCODE sebagai teks agar angka nol di awal tetap tersimpan. Barcode RM harus sudah tersedia pada master RM.</p>
        <Button type="button" disabled={!file || pending} onClick={onUpload}><FileCheck2 className="size-4" aria-hidden />{pending ? "Memproses…" : "Lihat Preview"}</Button>
    </section>;
}
