import { CsvRulesAlert } from "@/components/import/csv-rules-alert";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import type { ResponseStockOpnameCountsPreviewDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useActionStockOpname, useStockOpname } from "../../use.stock-opname";

interface Props {
    slug: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onApplied: () => void;
}

export function StockOpnameUploadDialog({ slug, open, onOpenChange, onApplied }: Props) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { previewCounts, saveCounts } = useActionStockOpname();
    const { opname } = useStockOpname(undefined, slug);
    const returned = opname?.stock_domain === "ITEM" && opname.count_round > 1;
    const key = useRef("");
    const [reason, setReason] = useState("");
    const [reasonError, setReasonError] = useState(false);
    const [fileName, setFileName] = useState<string | null>(null);
    const [preview, setPreview] = useState<ResponseStockOpnameCountsPreviewDTO | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        key.current = crypto.randomUUID();
        setReason("");
        setReasonError(false);
        setFileName(null);
        setPreview(null);
        setErrorMessage(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    }, [open]);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setFileName(file.name);
        setErrorMessage(null);
        setPreview(null);

        try {
            const result = await previewCounts.mutateAsync({ slug, file });
            setPreview(result);
        } catch (err: unknown) {
            if (err instanceof ApiClientError && err.status === 413) {
                setErrorMessage("Ukuran file melebihi batas maksimum 1 MB.");
                return;
            }
            if (err instanceof ApiClientError) {
                setErrorMessage(err.message);
                return;
            }
            setErrorMessage("Gagal memproses file CSV. Periksa format file lalu coba lagi.");
        }
    };

    const handleApply = async () => {
        if (!preview || preview.valid.length === 0) return;
        if (returned && !reason.trim()) { setReasonError(true); return; }
        setErrorMessage(null);
        try {
            await saveCounts.mutateAsync({
                slug,
                body: preview.valid.every((row) => "line_id" in row)
                    ? { items: preview.valid.filter((row) => "line_id" in row).map(({ line_id, counted_qty }) => ({ line_id, counted_qty })), ...(returned ? { reason: reason.trim(), idempotency_key: key.current } : {}) }
                    : { items: preview.valid.filter((row) => "item_id" in row).map(({ item_id, entity_type, counted_qty }) => ({ item_id, entity_type, counted_qty })) },
            });
            onApplied();
            onOpenChange(false);
        } catch (err: unknown) {
            if (err instanceof ApiClientError) {
                setErrorMessage(err.message);
                return;
            }
            setErrorMessage("Gagal menerapkan hitungan CSV.");
        }
    };

    const isBusy = previewCounts.isPending || saveCounts.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <FileSpreadsheet className="size-5 text-primary" aria-hidden="true" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            Upload hitungan CSV
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            Pilih file CSV dari template (maksimal 1 MB, 2.000 baris) untuk dipreview sebelum diterapkan.
                        </DialogDescription>
                    </div>
                </DialogHeader>

                <div className="flex flex-col gap-4">
                    <Alert variant="warning">
                        <AlertTitle>Impor SKU lewat Excel</AlertTitle>
                        <AlertDescription className="text-xs">
                            <p>Di Excel, pilih Data &gt; Dapatkan Data &gt; Dari File &gt; Dari Teks/CSV. Pilih Jangan deteksi tipe data sebelum memuat agar SKU dan nol awal tetap terjaga.</p>
                            <p>Jangan membuka CSV dengan klik dua kali.</p>
                            <p>Jika nol awal hilang dan hasilnya cocok dengan SKU lain di opname ini, preview tidak dapat mendeteksi perubahan itu.</p>
                        </AlertDescription>
                    </Alert>
                    <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-muted/50 p-3">
                        <CsvRulesAlert />
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".csv,text/csv"
                            aria-label="Pilih file CSV"
                            className="hidden"
                            onChange={handleFileChange}
                        />
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {previewCounts.isPending ? (
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                            )}
                            Pilih file
                        </Button>
                        <span className="text-xs text-muted-foreground">
                            {fileName ?? "Belum ada file dipilih"}
                        </span>
                    </div>

                    {errorMessage && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                            <AlertTitle>Gagal memproses CSV</AlertTitle>
                            <AlertDescription>{errorMessage}</AlertDescription>
                        </Alert>
                    )}

                    {preview && returned && <div><Label htmlFor="upload-reason">Alasan koreksi *</Label><Textarea id="upload-reason" value={reason} onChange={(event) => { setReason(event.target.value); setReasonError(false); }} />{reasonError && <p role="alert" className="text-destructive">Alasan koreksi wajib diisi</p>}</div>}

                    {preview && (
                        <div className="flex flex-col gap-3">
                            <p className="text-xs font-semibold text-muted-foreground tabular-nums">
                                Preview: {preview.valid_count} baris valid | {preview.rejected.length} baris ditolak
                            </p>

                            {preview.rejected.length > 0 && (
                                <div className="max-h-60 overflow-auto rounded-md border border-border">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead className="w-20">Baris</TableHead>
                                                <TableHead className="w-36">Kode</TableHead>
                                                <TableHead>Alasan</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {preview.rejected.map((row) => (
                                                <TableRow key={`${row.line}-${"sku" in row ? row.sku : row.code}`}>
                                                    <TableCell className="font-mono text-xs tabular-nums">
                                                        {row.line}
                                                    </TableCell>
                                                    <TableCell className="font-mono text-xs font-bold">
                                                        {("sku" in row ? row.sku : row.code) || "—"}
                                                    </TableCell>
                                                    <TableCell className="text-xs text-destructive">
                                                        {row.reason}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isBusy}
                    >
                        Batal
                    </Button>
                    <Button
                        type="button"
                        variant="default"
                        disabled={!preview || preview.valid_count === 0 || isBusy}
                        onClick={() => void handleApply()}
                    >
                        {saveCounts.isPending ? (
                            <>
                                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                                Menerapkan...
                            </>
                        ) : (
                            "Terapkan"
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
