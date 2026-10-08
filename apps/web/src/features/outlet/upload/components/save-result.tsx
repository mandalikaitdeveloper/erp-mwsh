import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ResponseOutletUploadDTO } from "@erp/shared/outlet/upload/upload.schema";

export function SaveResult({ result, label, onRestart }: { result: ResponseOutletUploadDTO; label: string; onRestart: () => void }) {
    return <Card className="border-success/25 shadow-none"><CardContent className="space-y-4 p-4 md:p-6">
        <div role="status" className="flex items-center gap-3"><CheckCircle2 className="size-7 shrink-0 text-success" aria-hidden /><h2 className="text-base font-bold text-foreground">{label} berhasil disimpan</h2></div>
        <p className="text-sm text-muted-foreground">Periode {String(result.month).padStart(2, "0")}/{result.year}: <strong className="text-foreground">{result.stored_rows.toLocaleString("id-ID")} baris tersimpan</strong>, {result.invalid_rows.toLocaleString("id-ID")} baris invalid dilewati.</p>
        <p className="text-sm text-muted-foreground">{result.replaced ? "Data bulan sebelumnya sudah diganti." : "Data bulanan baru sudah tersimpan."} Waktu simpan: {result.saved_at.toLocaleString("id-ID")}.</p>
        <Button type="button" onClick={onRestart}>Upload berikutnya</Button>
    </CardContent></Card>;
}
