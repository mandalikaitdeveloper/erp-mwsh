import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { ResponseOutletUploadPreviewDTO } from "@erp/shared/outlet/upload/upload.schema";

export function PreviewSummary({ preview, label }: { preview: ResponseOutletUploadPreviewDTO; label: string }) {
    const summary = preview.summary;
    const metrics = [
        ["Baris sumber", summary.total_rows], ["Baris valid", summary.valid_rows],
        ["Baris invalid", summary.invalid_rows], ["Baris tersimpan", summary.stored_rows],
        ["Outlet", summary.outlet_count], ["Produk", summary.product_count],
    ] as const;
    return <Card className="shadow-none"><CardContent className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-base font-bold text-foreground">Preview {label} · {String(preview.month).padStart(2, "0")}/{preview.year}</h2>
                <p className="mt-1 break-all text-sm text-muted-foreground">{preview.original_filename}</p></div>
            <p className="text-xs text-muted-foreground">Sesi berakhir {preview.expires_at.toLocaleString("id-ID")}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {metrics.map(([name, value]) => <div key={name} className="rounded-md border border-border bg-muted/30 p-3">
                <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{name}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{value.toLocaleString("id-ID")}</dd>
            </div>)}
        </dl>
        <p className="text-sm text-muted-foreground">Total quantity: <strong className="tabular-nums text-foreground">{summary.total_quantity.toLocaleString("id-ID")}</strong>. Baris valid dengan outlet, produk, dan tanggal sama dijumlahkan sebelum disimpan.</p>
        {summary.invalid_rows > 0 && <p role="status" className="rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-foreground">{summary.invalid_rows.toLocaleString("id-ID")} baris invalid akan dilewati. Hanya {summary.stored_rows.toLocaleString("id-ID")} baris hasil validasi yang disimpan.</p>}
        {preview.replaces_existing && <div role="status" className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning/10 p-3 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /><p><strong>Data bulan ini sudah ada.</strong> Simpan akan mengganti seluruh data {label} periode {String(preview.month).padStart(2, "0")}/{preview.year}, termasuk menghapus baris lama yang tidak ada di file baru.</p>
        </div>}
    </CardContent></Card>;
}
