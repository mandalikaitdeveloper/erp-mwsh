import { useState, useEffect, useRef } from "react";
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, ArrowRight, ChevronLeft, Check, Info, Download } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useRMStockImportActions, useRMStockImportStatus } from "../use.import";
import type { ResponseRMStockImportDTO } from "../import.schema";

type Step = "upload" | "preview" | "execute" | "result";

function downloadTemplate(filename: string, header: string, sample: string) {
    const csv = `${header}
${sample}
`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function useRMLocations() {
    return useQuery(queryOptions({
        queryKey: ["master.warehouse.rm"],
        queryFn: () => apiFetch<{ data: { id: number; code: string; name: string }[] }>("/master/warehouse", { searchParams: { type: "RAW_MATERIAL", take: 500 } }),
        staleTime: 5 * 60 * 1000,
    }));
}

export function RMStockImportWizard() {
    usePageTitle("Import Stok RM");
    const navigate = useNavigate();
    const [step, setStep] = useState<Step>("upload");
    const [importId, setImportId] = useState<string | null>(null);
    const [locationId, setLocationId] = useState<number>(0);
    const [previewData, setPreviewData] = useState<ResponseRMStockImportDTO | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const { upload, execute } = useRMStockImportActions();
    const { data: statusData } = useRMStockImportStatus(importId ?? "", step === "execute" && !!importId);
    const { data: locData } = useRMLocations();
    const locations = locData?.data ?? [];

    const done = statusData?.state === "completed" || statusData?.state === "failed";
    const progress = statusData?.progress ?? 0;
    const result = statusData?.result;

    const [shown, setShown] = useState(0);
    const transitioned = useRef(false);

    useEffect(() => {
        if (step !== "execute") return;
        const id = setInterval(() => setShown((cur) => {
            const ceil = done ? 100 : Math.max(progress, Math.min(cur + 1, 90));
            if (cur >= ceil) return cur;
            return Math.min(ceil, cur + Math.max(1, Math.ceil((ceil - cur) / 8)));
        }), 100);
        return () => clearInterval(id);
    }, [step, done, progress]);

    useEffect(() => {
        if (done && shown >= 100 && !transitioned.current) {
            transitioned.current = true;
            setTimeout(() => setStep("result"), 600);
        }
    }, [done, shown]);

    const onUpload = async (file: File) => {
        const res = await upload.mutateAsync(file);
        setPreviewData(res); setImportId(res.import_id); setStep("preview");
    };

    const onExecute = async () => {
        if (!importId || !locationId) return;
        transitioned.current = false; setShown(0);
        await execute.mutateAsync({ import_id: importId, location_id: locationId });
        setStep("execute");
    };

    const steps = [{ id: "upload", label: "Upload" }, { id: "preview", label: "Preview" }, { id: "execute", label: "Proses" }, { id: "result", label: "Selesai" }] as const;

    return (
        <div className="flex flex-col gap-6 w-full py-4">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/inventory/rm/stock" })} className="font-bold text-muted-foreground hover:bg-muted rounded-md">
                    <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
                </Button>
                <h1 className="text-xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Import Stok RM</h1>
            </div>

            <div className="flex items-center justify-center w-full mb-4">
                {steps.map((s, i) => (
                    <div key={s.id} className="flex items-center">
                        <div className="flex flex-col items-center gap-2">
                            <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                                step === s.id ? "bg-primary text-primary-foreground scale-110 border-2 border-primary" :
                                steps.findIndex(x => x.id === step) > i ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground")}>
                                {steps.findIndex(x => x.id === step) > i ? <Check className="w-4 h-4" /> : i + 1}
                            </div>
                            <span className={cn("text-[10px] font-black uppercase tracking-widest", step === s.id ? "text-primary" : "text-muted-foreground")}>{s.label}</span>
                        </div>
                        {i < steps.length - 1 && <div className={cn("w-12 md:w-24 h-0.5 mx-2 -mt-6", steps.findIndex(x => x.id === step) > i ? "bg-emerald-500" : "bg-muted")} />}
                    </div>
                ))}
            </div>

            {step === "upload" && (
                <Card className={cn("border-dashed border-2 transition-all duration-200 rounded-md shadow-none", isDragging ? "border-primary bg-primary/5" : "border-border bg-muted/20")}
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                    onDrop={(e) => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onUpload(f); }}>
                    <CardContent className="flex flex-col items-center justify-center py-20 gap-6">
                        <div className={cn("p-5 rounded-full", isDragging ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                            <Upload className="w-12 h-12" />
                        </div>
                        <div className="text-center">
                            <h3 className="text-xl font-bold uppercase">Import Stok Raw Material</h3>
                            <p className="text-sm text-muted-foreground mt-2">CSV dengan header: BARCODE, CURRENT STOCK</p>
                        </div>
                        <input type="file" id="rm-stock-upload" className="hidden" accept=".csv,.xlsx" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); }} disabled={upload.isPending} />
                        <div className="flex flex-col items-center gap-3">
                            <Button size="lg" className="font-black uppercase px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" asChild disabled={upload.isPending}>
                                <label htmlFor="rm-stock-upload" className="cursor-pointer flex items-center">
                                    {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />} Pilih File
                                </label>
                            </Button>
                            <Button variant="ghost" size="sm" className="text-[11px] font-bold text-primary/70 hover:text-primary"
                                onClick={() => downloadTemplate("template-stok-rm.csv", "BARCODE,CURRENT STOCK", "8991234567890,100")}>
                                <Download className="h-3.5 w-3.5 mr-1.5" /> Unduh Template CSV
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "preview" && previewData && (
                <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                            <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black rounded-full">{previewData.total} Baris</Badge>
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 px-3 py-1 text-[10px] font-black rounded-full">{previewData.valid} Valid</Badge>
                            {previewData.invalid > 0 && <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 px-3 py-1 text-[10px] font-black rounded-full">{previewData.invalid} Invalid</Badge>}
                        </div>
                        <div className="flex items-center gap-2">
                            <label className="text-[10px] font-black uppercase text-muted-foreground">LOKASI TARGET:</label>
                            <select className="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium"
                                value={locationId} onChange={(e) => setLocationId(Number(e.target.value))}>
                                <option value={0} disabled>Pilih gudang...</option>
                                {locations.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}
                            </select>
                        </div>
                    </div>
                    <Card className="rounded-md border-border overflow-hidden shadow-none">
                        <CardContent className="p-0 max-h-[400px] overflow-auto">
                            <table className="w-full text-left border-collapse">
                                <thead className="sticky top-0 bg-muted/80 z-10 border-b border-border">
                                    <tr>{["Status", "Barcode", "Nama", "Kategori", "Satuan", "Qty", "Error"].map((h) => <th key={h} className="p-3 text-[9px] font-black uppercase text-muted-foreground">{h}</th>)}</tr>
                                </thead>
                                <tbody>
                                    {(previewData.preview ?? []).map((row, i) => (
                                        <tr key={i} className={cn("border-b border-border hover:bg-muted/30", row.errors.length > 0 && "bg-red-50/60")}>
                                            <td className={cn("p-3", row.errors.length > 0 && "border-l-2 border-l-red-400")}>{row.errors.length > 0 ? <AlertCircle className="w-4 h-4 text-red-500" /> : <CheckCircle2 className="w-4 h-4 text-emerald-500" />}</td>
                                            <td className="p-3 font-mono text-[10px]">{row.barcode}</td>
                                            <td className="p-3 text-sm font-bold text-foreground">{row.name}</td>
                                            <td className="p-3 text-xs text-muted-foreground">{row.category ?? "-"}</td>
                                            <td className="p-3 text-xs text-muted-foreground">{row.unit}</td>
                                            <td className="p-3 font-mono text-xs">{row.qty}</td>
                                            <td className="p-3">{row.errors.map((e, j) => <p key={j} className="text-[11px] font-medium text-red-600">• {e}</p>)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </CardContent>
                    </Card>
                    <div className="flex justify-between mt-4">
                        <Button variant="ghost" onClick={() => setStep("upload")} className="font-bold text-muted-foreground">Ganti File</Button>
                        <Button size="lg" className="font-black uppercase px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={onExecute} disabled={execute.isPending || previewData.valid === 0 || !locationId}>
                            Execute Import <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                    </div>
                </div>
            )}

            {step === "execute" && (
                <Card className="rounded-md border-border shadow-none bg-card">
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
                            <h3 className="text-lg font-bold uppercase">Sedang Memproses Import</h3>
                            <Progress value={shown} className="h-2 rounded-full bg-muted" />
                            <div className="flex justify-between text-[10px] font-black uppercase text-muted-foreground">
                                <span>Status: {statusData?.state}</span><span>{shown}%</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "result" && (
                <Card className="rounded-md border-border shadow-none bg-card overflow-hidden">
                    <CardHeader className="text-center pb-0 pt-10">
                        <div className="mx-auto p-5 bg-emerald-50 rounded-full w-fit mb-6 border border-emerald-100">
                            <CheckCircle2 className="w-12 h-12 text-emerald-600" />
                        </div>
                        <h2 className="text-2xl font-bold uppercase">Import Selesai!</h2>
                    </CardHeader>
                    <CardContent className="py-10">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {[
                                { label: "Total", value: result?.total, cls: "bg-muted border-border text-foreground" },
                                { label: "Diterapkan", value: result?.applied, cls: "bg-emerald-50 border-emerald-100 text-emerald-700" },
                                { label: "Tidak Berubah", value: result?.unchanged, cls: "bg-slate-50 border-slate-200 text-slate-700" },
                                { label: "Dilewati", value: result?.skipped, cls: "bg-amber-50 border-amber-100 text-amber-700" },
                            ].map((s) => (
                                <div key={s.label} className={`p-5 rounded-md border text-center ${s.cls}`}>
                                    <p className="text-[10px] font-black uppercase mb-2 opacity-70">{s.label}</p>
                                    <p className="text-3xl font-black">{s.value}</p>
                                </div>
                            ))}
                        </div>
                        {result?.warnings && result.warnings.length > 0 && (
                            <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-md">
                                <div className="flex items-center gap-2 mb-3"><Info className="w-4 h-4 text-amber-800" /><h4 className="text-[11px] font-black text-amber-900 uppercase">Peringatan</h4></div>
                                <div className="space-y-1 max-h-[120px] overflow-auto">{result.warnings.map((w, i) => <p key={i} className="text-xs text-amber-800">• {w}</p>)}</div>
                            </div>
                        )}
                    </CardContent>
                    <CardFooter className="flex justify-center pb-12 pt-4 bg-muted/30 border-t border-border">
                        <Button size="lg" className="font-black uppercase px-16 bg-foreground hover:bg-foreground/90 text-background shadow-none rounded-md"
                            onClick={() => navigate({ to: "/inventory/rm/stock" })}>
                            Tutup &amp; Kembali
                        </Button>
                    </CardFooter>
                </Card>
            )}
        </div>
    );
}
