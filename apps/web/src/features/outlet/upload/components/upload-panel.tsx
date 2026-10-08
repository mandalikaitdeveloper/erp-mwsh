import { useState } from "react";
import { useForm } from "react-hook-form";
import { FileJson, Loader2, Upload } from "lucide-react";
import { Form } from "@/components/ui/form/main";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Props = {
    label: string; file: File | null; busy: boolean; error: string | null;
    onFile: (file: File) => void; onPreview: () => Promise<void>;
};

export function UploadPanel({ label, file, busy, error, onFile, onPreview }: Props) {
    const form = useForm();
    const [dragging, setDragging] = useState(false);
    return (
        <Card className="shadow-none">
            <CardContent className="space-y-5 p-4 md:p-6">
                <Form methods={form} onSubmit={(event) => { event.preventDefault(); void onPreview(); }} className="space-y-5">
                    <div
                        className={cn("flex flex-col items-center gap-4 rounded-md border-2 border-dashed p-6 text-center sm:p-10", dragging ? "border-primary bg-primary/5" : "border-border bg-muted/20")}
                        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy && event.dataTransfer.files[0]) onFile(event.dataTransfer.files[0]); }}
                    >
                        <div className="rounded-full bg-primary/10 p-4 text-primary"><Upload className="size-8" aria-hidden /></div>
                        <div>
                            <label htmlFor="outlet-json-file" className="block text-base font-bold text-foreground">{dragging ? "Lepas file di sini" : `Pilih JSON ${label}`}</label>
                            <p id="outlet-json-help" className="mt-2 text-sm text-muted-foreground">Seret file ke sini atau pilih dari perangkat. Satu file untuk satu bulan.</p>
                        </div>
                        <Input id="outlet-json-file" type="file" accept=".json,application/json" disabled={busy}
                            aria-describedby="outlet-json-help outlet-json-limit" aria-invalid={!!error}
                            onChange={(event) => { const selected = event.target.files?.[0]; if (selected) onFile(selected); event.target.value = ""; }}
                            className="w-full bg-card" />
                        <p id="outlet-json-limit" className="text-xs text-muted-foreground">JSON · maksimal 10 MiB dan 50.000 baris</p>
                        {file && <p className="flex max-w-full items-center gap-2 text-sm font-bold text-foreground"><FileJson className="size-4 shrink-0" aria-hidden /><span className="break-all">{file.name}</span><span className="shrink-0 font-normal text-muted-foreground">({(file.size / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 2 })} MiB)</span></p>}
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                        <p className="font-bold text-foreground">Field wajib</p>
                        <code className="mt-1 block break-words text-xs">outlet_code, product_code, date, quantity</code>
                        <p className="mt-2">Tanggal YYYY-MM-DD dan quantity angka ≥ 0. Kode harus cocok dengan master ERP. Baris invalid akan dilewati.</p>
                        <p className="mt-2">Upload bulan yang sama mengganti seluruh data {label} bulan tersebut setelah Anda klik Simpan.</p>
                    </div>
                    {error && <div role="alert" className="rounded-md border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
                    <div className="flex justify-end"><Button type="submit" disabled={!file || busy}>{busy && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />} {busy ? "Memvalidasi JSON…" : "Lihat Preview"}</Button></div>
                </Form>
            </CardContent>
        </Card>
    );
}
