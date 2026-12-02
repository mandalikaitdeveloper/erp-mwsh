import { CsvRulesAlert } from "@/components/import/csv-rules-alert";
import { useState, useEffect, useRef } from "react";
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, ArrowRight, ChevronLeft, Check, Info } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";
import { errorAtom } from "@/shared/store";
import { useRMImportActions, useRMImportPreview, useRMImportStatus } from "../use.import";
import { RM_IMPORT_HEADERS, type ImportMode } from "@erp/shared/inventory/rm/import/import.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";

type Step = "upload" | "preview" | "execute" | "result";

export function RMImportWizard() {
    const { has } = usePermissions();
    usePageTitle("Import Raw Material");
    const navigate = useNavigate();
    const [step, setStep] = useState<Step>("upload");
    const [importId, setImportId] = useState<string | null>(null);
    const [mode, setMode] = useState<ImportMode>("update");
    const [isDragging, setIsDragging] = useState(false);

    const setError = useSetAtom(errorAtom);
    const { preview, execute, invalidateRM } = useRMImportActions();
    const { data: previewData, isLoading: previewLoading } = useRMImportPreview(importId || "");
    const canExecute = has(PERMISSIONS.inventory.rmWrite) && (!previewData?.rows.some(row => row.errors.length === 0 && row.z_value != null) || has(PERMISSIONS.inventory.rmForecastWrite));
    const { data: statusData, done, failed, failedReason, progress, result } = useRMImportStatus(importId || "");

    const [shown, setShown] = useState(0);
    const transitioned = useRef(false);

    // A failed BullMQ job: surface the reason and drop back to preview so the
    // user can retry, instead of spinning on the progress ring forever.
    useEffect(() => {
        if (step === "execute" && failed) {
            setError({ message: failedReason || "Import gagal diproses di server" });
            setStep("preview");
        }
    }, [step, failed, failedReason, setError]);

    useEffect(() => {
        if (step !== "execute") return;
        const id = setInterval(() => {
            setShown((cur) => {
                const ceiling = done ? 100 : Math.max(progress, Math.min(cur + 1, 90));
                if (cur >= ceiling) return cur;
                return Math.min(ceiling, cur + Math.max(1, Math.ceil((ceiling - cur) / 8)));
            });
        }, 100);
        return () => clearInterval(id);
    }, [step, done, progress]);

    useEffect(() => {
        if (done && shown >= 100 && !transitioned.current) {
            transitioned.current = true;
            invalidateRM();
            const t = setTimeout(() => setStep("result"), 600);
            return () => clearTimeout(t);
        }
    }, [done, shown, invalidateRM]);

    const onUpload = async (e: React.ChangeEvent<HTMLInputElement> | File) => {
        const input = e instanceof File ? null : (e.target as HTMLInputElement);
        const file = e instanceof File ? e : e.target.files?.[0];
        if (!file) return;
        // BE GetUploadedFile accepts CSV only (a9f2ea2 CSV migration). Guard client-side.
        if (!file.name.toLowerCase().endsWith(".csv")) {
            setError({ message: "Format tidak didukung. Unggah file .csv." });
            if (input) input.value = "";
            return;
        }
        try {
            const res = await preview.mutateAsync(file);
            setImportId(res.import_id);
            setStep("preview");
        } catch {
            // onError already toasted; stay on upload + reset the native input so
            // re-selecting the same file re-fires onChange.
            if (input) input.value = "";
        }
    };

    const onExecute = async () => {
        if (!importId || !canExecute) return;
        transitioned.current = false;
        setShown(0);
        try {
            await execute.mutateAsync({ importId, mode });
            setStep("execute");
        } catch {
            // onError already toasted; stay on preview so the user can retry.
        }
    };

    const steps = [
        { id: "upload", label: "Upload" }, { id: "preview", label: "Preview" },
        { id: "execute", label: "Proses" }, { id: "result", label: "Selesai" },
    ] as const;

    return (
        <div className="flex flex-col gap-6 w-full py-4">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/inventory/rm" })} className="font-bold text-muted-foreground hover:bg-muted rounded-md">
                    <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
                </Button>
                <h1 className="text-xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Import Raw Material</h1>
            </div>

            {/* Step indicator */}
            <div className="flex items-center justify-center w-full mb-4">
                {steps.map((s, i) => (
                    <div key={s.id} className="flex items-center">
                        <div className="flex flex-col items-center gap-2">
                            <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                                step === s.id ? "bg-primary text-primary-foreground scale-110 border-2 border-primary" :
                                steps.findIndex(x => x.id === step) > i ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground")}>
                                {steps.findIndex(x => x.id === step) > i ? <Check className="w-4 h-4" /> : i + 1}
                            </div>
                            <span className={cn("text-[10px] font-black uppercase tracking-widest", step === s.id ? "text-primary" : "text-muted-foreground")}>{s.label}</span>
                        </div>
                        {i < steps.length - 1 && (
                            <div className={cn("w-12 md:w-24 h-0.5 mx-2 -mt-6", steps.findIndex(x => x.id === step) > i ? "bg-success" : "bg-muted")} />
                        )}
                    </div>
                ))}
            </div>

            {step === "upload" && (
                <Card className={cn("border-dashed border-2 transition-all duration-200 rounded-md shadow-none",
                    isDragging ? "border-primary bg-primary/5 scale-[1.01]" : "border-border bg-muted/20")}
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                    onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onUpload(f); }}>
                    <CardContent className="flex flex-col items-center justify-center py-20 gap-6">
                        <div className={cn("p-5 rounded-full transition-colors", isDragging ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                            <Upload className="w-12 h-12" />
                        </div>
                        <div className="text-center">
                            <h3 className="text-xl font-bold text-foreground uppercase tracking-tight">{isDragging ? "Lepas file di sini" : "Upload file master data"}</h3>
                            <p className="text-sm text-muted-foreground max-w-md mt-2">Seret dan lepas file CSV, atau klik tombol di bawah.</p>
                        </div>
                        <div className="flex flex-col items-center gap-4">
                            <CsvRulesAlert />
                            <input type="file" id="rm-file-upload" className="hidden" accept=".csv" onChange={onUpload} disabled={preview.isPending} />
                            <Button size="lg" className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" asChild disabled={preview.isPending}>
                                <label htmlFor="rm-file-upload" className="cursor-pointer flex items-center">
                                    {preview.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                                    Pilih File
                                </label>
                            </Button>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Format: CSV (Max 10MB)</p>
                            <p className="text-[10px] font-medium text-muted-foreground/70 max-w-md text-center">Kolom SUPPLIER diisi <span className="font-mono font-bold">kode supplier</span> yang sudah terdaftar (bukan nama).</p>
                            <p className="max-w-2xl text-center text-xs text-muted-foreground">Header CSV: {Object.values(RM_IMPORT_HEADERS).join(", ")}. Wajib: BARCODE, MATERIAL NAME, CATEGORY, UOM.</p>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "preview" && (
                <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">{previewData?.total} Baris</Badge>
                            <Badge variant="outline" className="bg-success/10 text-success border-success/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">{previewData?.valid} Valid</Badge>
                            {(previewData?.invalid ?? 0) > 0 && <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">{previewData?.invalid} Invalid</Badge>}
                        </div>
                        <div className="flex items-center gap-2 bg-muted p-1 rounded-md border border-border">
                            {(["update", "skip"] as const).map((m) => (
                                <Button key={m} variant={mode === m ? "default" : "ghost"} size="sm" onClick={() => setMode(m)}
                                    className={cn("text-[10px] font-black uppercase tracking-widest h-8 px-4 rounded-md shadow-none",
                                        mode === m ? "bg-card text-primary border border-primary/20 shadow-sm" : "text-muted-foreground")}>
                                    {m === "update" ? "Update Existing" : "Skip Existing"}
                                </Button>
                            ))}
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">Supplier Code dicocokkan dengan kode supplier yang sudah terdaftar. Geser tabel ke kanan untuk melihat harga, MOQ, Lead Time, Min Stock, Others, Z-value, dan hasil validasi.</p>
                    <Card className="rounded-md border-border overflow-hidden shadow-none">
                        <CardContent className="p-0 max-h-[500px] overflow-auto" role="region" aria-label="Preview seluruh kolom Import RM" tabIndex={0}>
                            {previewLoading ? (
                                <div className="flex flex-col items-center justify-center py-20 gap-3">
                                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                    <span className="text-sm font-medium text-muted-foreground">Divalidasi...</span>
                                </div>
                            ) : (
                                <table className="w-full min-w-[1400px] text-left border-collapse text-xs">
                                    <thead className="sticky top-0 bg-muted z-10 border-b border-border">
                                        <tr>
                                            {[
                                                "Status",
                                                "Slug",
                                                "Barcode",
                                                "Category",
                                                "Material Name",
                                                "UOM",
                                                "Supplier Code",
                                                "Harga (PRICE)",
                                                "MOQ",
                                                "Lead Time (Hari)",
                                                "Min Stock",
                                                "Others",
                                                "Z-value",
                                                "Validasi",
                                            ].map((h) => (
                                                <th key={h} className="p-2 text-[9px] font-black uppercase tracking-wide text-muted-foreground whitespace-nowrap">{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {previewData?.rows?.map((row, i) => {
                                            const hasError = row.errors?.length > 0;
                                            return (
                                                <tr key={i} className={cn("border-b border-border last:border-0 hover:bg-muted/30 transition-colors align-top", hasError && "bg-destructive/10")}>
                                                    <td className="p-2">{hasError ? <AlertCircle className="w-4 h-4 text-destructive" /> : <CheckCircle2 className="w-4 h-4 text-success" />}</td>
                                                    <td className="p-2 whitespace-nowrap">
                                                        {row.slug ? (
                                                            <span className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20">{row.slug}</span>
                                                        ) : (
                                                            <span className="text-success italic text-[10px]">baru</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 font-mono text-[10px] text-muted-foreground whitespace-nowrap">{row.barcode || "-"}</td>
                                                    <td className="p-2 text-muted-foreground whitespace-nowrap">{row.category || "-"}</td>
                                                    <td className="p-2 font-bold text-foreground">{row.name || "-"}</td>
                                                    <td className="p-2 text-muted-foreground uppercase whitespace-nowrap">{row.unit || "-"}</td>
                                                    <td className="p-2 whitespace-nowrap">
                                                        {row.supplier ? (
                                                            <span className="font-mono text-[10px] font-bold text-primary bg-primary/5 px-1.5 py-0.5 rounded-sm border border-primary/20">{row.supplier}</span>
                                                        ) : (
                                                            <span className="text-muted-foreground/40">-</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 text-right font-mono text-muted-foreground whitespace-nowrap">{row.price?.toLocaleString("id-ID", { maximumFractionDigits: UNIT_PRICE_DECIMALS }) ?? "-"}</td>
                                                    <td className="p-2 text-right font-mono text-muted-foreground whitespace-nowrap">{row.min_buy?.toLocaleString("id-ID") ?? "-"}</td>
                                                    <td className="p-2 text-right font-mono text-muted-foreground whitespace-nowrap">{row.lead_time != null ? `${row.lead_time}d` : "-"}</td>
                                                    <td className="p-2 text-right font-mono text-muted-foreground whitespace-nowrap">{row.min_stock?.toLocaleString("id-ID") ?? "-"}</td>
                                                    <td className="p-2 whitespace-nowrap text-muted-foreground">{row.is_others === undefined ? "—" : row.is_others ? "Ya" : "Tidak"}</td>
                                                    <td className="p-2 text-right font-mono text-muted-foreground whitespace-nowrap">{row.z_value?.toLocaleString("id-ID") ?? "—"}</td>
                                                    <td className="p-2 max-w-[200px]">
                                                        {row.errors?.map((e: string, j: number) => <p key={`e${j}`} className="text-[10px] text-destructive font-medium leading-tight mb-1">• {e}</p>)}
                                                        {row.warnings?.map((w: string, j: number) => <p key={`w${j}`} className="text-[10px] text-warning font-medium leading-tight mb-1">• {w}</p>)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </CardContent>
                    </Card>
                    <div className="flex justify-between items-center mt-4">
                        <Button variant="ghost" onClick={() => setStep("upload")} className="font-bold text-muted-foreground hover:bg-muted px-6">Ganti File</Button>
                        <Button size="lg" className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={onExecute} disabled={execute.isPending || !previewData?.valid || !canExecute}>
                            Execute Import <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                    </div>
                    {!canExecute && <p role="status" className="mt-3 text-xs text-muted-foreground">Eksekusi membutuhkan izin Tambah/edit Raw Material. File dengan Z-value juga membutuhkan izin Edit parameter forecast RM.</p>}
                </div>
            )}

            {step === "execute" && (
                <Card className="animate-in zoom-in-95 rounded-md border-border shadow-none bg-card">
                    <CardContent className="flex flex-col items-center justify-center py-20 gap-8">
                        <div className="relative">
                            <div className="w-20 h-20 rounded-full border-4 border-muted flex items-center justify-center">
                                <Loader2 className="w-10 h-10 text-primary animate-spin" />
                            </div>
                            <div className="absolute -bottom-2 -right-2 bg-card rounded-full p-1 border border-border">
                                <div className="bg-primary/10 rounded-full p-1.5 text-[10px] font-black text-primary">{shown}%</div>
                            </div>
                        </div>
                        <div className="text-center w-full max-w-sm space-y-4">
                            <h3 className="text-lg font-bold text-foreground uppercase tracking-tight">Sedang Memproses Import</h3>
                            <p className="text-sm text-muted-foreground">Mohon jangan tutup halaman ini.</p>
                            <Progress value={shown} className="h-2 rounded-full bg-muted" />
                            <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                <span>Status: {statusData?.state}</span><span>{shown}% Selesai</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "result" && (
                <Card className="animate-in fade-in slide-in-from-top-4 rounded-md border-border shadow-none bg-card overflow-hidden">
                    <CardHeader className="text-center pb-0 pt-10">
                        <div className="mx-auto p-5 bg-success/10 rounded-full w-fit mb-6 border border-success/25">
                            <CheckCircle2 className="w-12 h-12 text-success" />
                        </div>
                        <h2 className="text-2xl font-bold text-foreground uppercase tracking-tight">Import Selesai!</h2>
                        <p className="text-sm text-muted-foreground mt-1 font-medium">Berhasil memproses seluruh baris data.</p>
                    </CardHeader>
                    <CardContent className="py-10">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {[
                                { label: "Total", value: result?.total, cls: "bg-muted border-border text-foreground" },
                                { label: "Dibuat", value: result?.created, cls: "bg-success/10 border-success/25 text-success" },
                                { label: "Diupdate", value: result?.updated, cls: "bg-info/10 border-info/25 text-info" },
                                { label: "Skipped", value: result?.skipped, cls: "bg-warning/10 border-warning/25 text-warning" },
                            ].map((stat) => (
                                <div key={stat.label} className={`p-5 rounded-md border text-center ${stat.cls}`}>
                                    <p className="text-[10px] font-black uppercase tracking-widest mb-2 opacity-70">{stat.label}</p>
                                    <p className="text-3xl font-black">{stat.value}</p>
                                </div>
                            ))}
                        </div>
                        {result?.warnings && result.warnings.length > 0 && (
                            <div className="mt-8 p-5 bg-warning/10 border border-warning/25 rounded-md">
                                <div className="flex items-center gap-2 mb-4">
                                    <Info className="w-4 h-4 text-warning" />
                                    <h4 className="text-[11px] font-black text-warning uppercase tracking-widest">Peringatan ({result.warnings.length})</h4>
                                </div>
                                <div className="space-y-2 max-h-[150px] overflow-auto">
                                    {result.warnings.map((w, i) => <p key={i} className="text-xs text-warning font-medium">• {w}</p>)}
                                </div>
                            </div>
                        )}
                    </CardContent>
                    <CardFooter className="flex justify-center pb-12 pt-4 bg-muted/30 border-t border-border">
                        <Button size="lg" className="font-black uppercase tracking-widest px-16 bg-foreground hover:bg-foreground/90 text-background shadow-none rounded-md"
                            onClick={() => navigate({ to: "/inventory/rm" })}>
                            Tutup &amp; Kembali
                        </Button>
                    </CardFooter>
                </Card>
            )}
        </div>
    );
}
