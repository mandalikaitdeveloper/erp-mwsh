import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FG_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/forecast/recipe/import/import.schema";

export function UploadSection({ file, pending, onFile, onUpload }: { file: File | null; pending: boolean; onFile: (file: File | null) => void; onUpload: () => void }) {
    return <section className="space-y-4">
        <h2 className="text-base font-bold">1. Unggah CSV</h2>
        <div className="rounded-md border border-dashed border-border p-6" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); onFile(event.dataTransfer.files.item(0)); }}>
            <label htmlFor="recipe-csv" className="text-sm font-bold">Pilih atau tarik file CSV ke sini</label>
            <Input id="recipe-csv" type="file" accept=".csv,text/csv" onChange={event => onFile(event.target.files?.item(0) ?? null)} />
            {file && <p className="text-sm">{file.name}</p>}
        </div>
        <p className="text-sm text-muted-foreground">Maksimal 10 MiB dan 50.000 baris. Header wajib: {FG_RECIPE_IMPORT_REQUIRED_HEADERS.join(", ")}. Quantity memakai titik desimal (maksimal 6 desimal); USE SIZE CALC memakai TRUE atau FALSE.</p>
        <p className="text-sm text-muted-foreground">Simpan FG CODE dan RM BARCODE sebagai teks agar angka nol di awal tetap tersimpan. Barcode RM harus sudah tersedia pada master RM.</p>
        <Button type="button" disabled={!file || pending} onClick={onUpload}>{pending ? "Memproses…" : "Lihat Preview"}</Button>
    </section>;
}
