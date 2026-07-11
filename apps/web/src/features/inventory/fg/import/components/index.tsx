import { useState, useEffect, useRef } from "react";
import {
    Upload,
    FileText,
    CheckCircle2,
    AlertCircle,
    Loader2,
    ArrowRight,
    ChevronLeft,
    Check,
    Info
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { usePageTitle } from "@/components/providers/page-title";

import { Card, CardHeader, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { useFGImportActions, useFGImportPreview, useFGImportStatus } from "../use.import";
import type { ImportMode } from "../import.schema";

type Step = "upload" | "preview" | "execute" | "result";

export function FGImportWizard() {
    usePageTitle("Import Finished Goods");
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);
    const [step, setStep] = useState<Step>("upload");
    const [importId, setImportId] = useState<string | null>(null);
    const [mode, setMode] = useState<ImportMode>("update");
    const [isDragging, setIsDragging] = useState(false);

    const { preview, execute, invalidateFG } = useFGImportActions();
    const { data: previewData, isLoading: previewLoading } = useFGImportPreview(importId || "");
    const { data: statusData, done, progress, result } = useFGImportStatus(importId || "");

    // Progress yang dianimasikan: merangkak halus walau backend lapor jarang, biar tak loncat 0→selesai.
    const [shown, setShown] = useState(0);
    const transitioned = useRef(false);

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

    // Pindah ke hasil hanya setelah bar benar-benar terisi penuh + jeda singkat.
    useEffect(() => {
        if (done && shown >= 100 && !transitioned.current) {
            transitioned.current = true;
            invalidateFG();
            const t = setTimeout(() => setStep("result"), 600);
            return () => clearTimeout(t);
        }
    }, [done, shown, invalidateFG]);

    const onUpload = async (e: React.ChangeEvent<HTMLInputElement> | File) => {
        const selectedFile = e instanceof File ? e : e.target.files?.[0];
        // Reset the native input so re-selecting the same file after a failed
        // preview still fires onChange.
        if (!(e instanceof File)) e.target.value = "";
        if (!selectedFile) return;
        // BE GetUploadedFile accepts CSV only (a9f2ea2 CSV migration) — reject other
        // formats client-side so dropped/picked non-CSV files don't round-trip into a 400.
        if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
            setError({ message: "Format tidak didukung. Unggah file CSV." });
            return;
        }
        try {
            const res = await preview.mutateAsync(selectedFile);
            setImportId(res.import_id);
            setStep("preview");
        } catch {
            // Error surfaced via the preview mutation's onError toast; stay on
            // the upload step so the user can pick a different file.
        }
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        const droppedFile = e.dataTransfer.files?.[0];
        if (droppedFile) {
            onUpload(droppedFile);
        }
    };

    const onExecute = async () => {
        if (!importId) return;
        transitioned.current = false;
        setShown(0);
        try {
            await execute.mutateAsync({ importId, mode });
            setStep("execute");
        } catch {
            // Error surfaced via the execute mutation's onError toast; stay on
            // the preview step (e.g. 409 import in-progress / expired preview).
        }
    };

    const renderHeader = () => {
        const steps = [
            { id: "upload", label: "Upload" },
            { id: "preview", label: "Preview" },
            { id: "execute", label: "Proses" },
            { id: "result", label: "Selesai" },
        ] as const;

        return (
            <div className="flex items-center justify-center w-full mb-8">
                {steps.map((s, i) => (
                    <div key={s.id} className="flex items-center">
                        <div className="flex flex-col items-center gap-2">
                            <div className={cn(
                                "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                                step === s.id ? "bg-primary text-white scale-110 shadow-none border-2 border-primary" : 
                                steps.findIndex(x => x.id === step) > i ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400"
                            )}>
                                {steps.findIndex(x => x.id === step) > i ? <Check className="w-4 h-4" /> : i + 1}
                            </div>
                            <span className={cn(
                                "text-[10px] font-black uppercase tracking-widest",
                                step === s.id ? "text-primary" : "text-slate-400"
                            )}>{s.label}</span>
                        </div>
                        {i < steps.length - 1 && (
                            <div className={cn(
                                "w-12 md:w-24 h-0.5 mx-2 -mt-6",
                                steps.findIndex(x => x.id === step) > i ? "bg-emerald-500" : "bg-slate-100"
                            )} />
                        )}
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="flex flex-col gap-6 w-full py-4">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/inventory/fg" })} className="font-bold text-slate-500 hover:bg-slate-100 rounded-md transition-all">
                    <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
                </Button>
                <div>
                    <h1 className="text-xl font-bold tracking-tight text-slate-800 uppercase bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Import Finished Goods</h1>
                </div>
            </div>

            {renderHeader()}

            {step === "upload" && (
                <Card 
                    className={cn(
                        "border-dashed border-2 transition-all duration-200 bg-slate-50/30 rounded-md shadow-none",
                        isDragging ? "border-primary bg-primary/5 scale-[1.01]" : "border-slate-200"
                    )}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    <CardContent className="flex flex-col items-center justify-center py-20 gap-6">
                        <div className={cn(
                            "p-5 rounded-full transition-colors duration-200",
                            isDragging ? "bg-primary text-white" : "bg-primary/10 text-primary"
                        )}>
                            <Upload className="w-12 h-12" />
                        </div>
                        <div className="text-center">
                            <h3 className="text-xl font-bold text-slate-800 uppercase tracking-tight">
                                {isDragging ? "Lepas file di sini" : "Upload file master data"}
                            </h3>
                            <p className="text-sm text-slate-500 max-w-md mt-2">
                                Seret dan lepas file CSV Anda di sini, atau klik tombol di bawah untuk memilih file.
                            </p>
                        </div>
                        <div className="flex flex-col items-center gap-4">
                            <input
                                type="file"
                                id="file-upload"
                                className="hidden"
                                accept=".csv"
                                onChange={onUpload}
                                disabled={preview.isPending}
                            />
                            <Button size="lg" className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all" asChild disabled={preview.isPending}>
                                <label htmlFor="file-upload" className="cursor-pointer flex items-center">
                                    {preview.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                                    Pilih File
                                </label>
                            </Button>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Format: CSV (Max 10MB)</p>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "preview" && (
                <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                                {previewData?.total} Baris ditemukan
                            </Badge>
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                                {previewData?.valid} Valid
                            </Badge>
                            {previewData?.invalid && previewData.invalid > 0 ? (
                                <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                                    {previewData.invalid} Invalid
                                </Badge>
                            ) : null}
                        </div>
                        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-md border border-slate-200">
                            <Button 
                                variant={mode === "update" ? "default" : "ghost"} 
                                size="sm" 
                                onClick={() => setMode("update")}
                                className={cn(
                                    "text-[10px] font-black uppercase tracking-widest h-8 px-4 rounded-md transition-all shadow-none",
                                    mode === "update" ? "bg-white text-primary border border-primary/20 shadow-sm" : "text-slate-500"
                                )}
                            >
                                Update Existing
                            </Button>
                            <Button 
                                variant={mode === "skip" ? "default" : "ghost"} 
                                size="sm" 
                                onClick={() => setMode("skip")}
                                className={cn(
                                    "text-[10px] font-black uppercase tracking-widest h-8 px-4 rounded-md transition-all shadow-none",
                                    mode === "skip" ? "bg-white text-primary border border-primary/20 shadow-sm" : "text-slate-500"
                                )}
                            >
                                Skip Existing
                            </Button>
                        </div>
                    </div>

                    <Card className="rounded-md border-slate-200 overflow-hidden shadow-none">
                        <CardContent className="p-0 max-h-[500px] overflow-auto">
                            {previewLoading ? (
                                <div className="flex flex-col items-center justify-center py-20 gap-3">
                                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                    <span className="text-sm font-medium text-slate-400">Divalidasi...</span>
                                </div>
                            ) : (
                                <table className="w-full text-left border-collapse">
                                    <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                                        <tr>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Status</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Kode</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Nama</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Gender</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Kategori</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Ukuran</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">UOM</th>
                                            <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">Error</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {previewData?.rows?.map((row, i) => (
                                            <tr key={i} className={cn(
                                                "border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors",
                                                row.errors.length > 0 && "bg-red-50/30"
                                            )}>
                                                <td className="p-3">
                                                    {row.errors.length > 0 ? (
                                                        <AlertCircle className="w-4 h-4 text-red-500" />
                                                    ) : (
                                                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                                    )}
                                                </td>
                                                <td className="p-3 font-mono text-[10px] font-bold text-slate-500 whitespace-nowrap">{row.code}</td>
                                                <td className="p-3 text-sm font-bold text-slate-800 tracking-tight">{row.name}</td>
                                                <td className="p-3 text-xs text-slate-500 uppercase whitespace-nowrap">{row.gender || "—"}</td>
                                                <td className="p-3 text-xs text-slate-500 capitalize">{row.category ?? "—"}</td>
                                                <td className="p-3 text-xs font-bold text-slate-600 uppercase tracking-tighter">{row.size}</td>
                                                <td className="p-3 text-xs text-slate-500 uppercase">{row.uom ?? "—"}</td>
                                                <td className="p-3 max-w-[200px]">
                                                    {row.errors.map((err, j) => (
                                                        <p key={`e${j}`} className="text-[10px] text-red-600 font-medium leading-tight mb-1">• {err}</p>
                                                    ))}
                                                    {row.warnings.map((w, j) => (
                                                        <p key={`w${j}`} className="text-[10px] text-amber-600 font-medium leading-tight mb-1">• {w}</p>
                                                    ))}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </CardContent>
                    </Card>

                    <div className="flex justify-between items-center mt-4">
                        <Button variant="ghost" onClick={() => setStep("upload")} className="font-bold text-slate-500 hover:bg-slate-100 rounded-md px-6">
                            Ganti File
                        </Button>
                        <Button 
                            size="lg" 
                            className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all" 
                            onClick={onExecute}
                            disabled={execute.isPending || !previewData?.valid}
                        >
                            Execute Import <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                    </div>
                </div>
            )}

            {step === "execute" && (
                <Card className="animate-in zoom-in-95 rounded-md border-slate-200 shadow-none bg-white">
                    <CardContent className="flex flex-col items-center justify-center py-20 gap-8">
                        <div className="relative">
                            <div className="w-20 h-20 rounded-full border-4 border-slate-100 flex items-center justify-center">
                                <Loader2 className="w-10 h-10 text-primary animate-spin" />
                            </div>
                            <div className="absolute -bottom-2 -right-2 bg-white rounded-full p-1 border border-slate-100">
                                <div className="bg-primary/10 rounded-full p-1.5 text-[10px] font-black text-primary">
                                    {shown}%
                                </div>
                            </div>
                        </div>
                        <div className="text-center w-full max-w-sm space-y-4">
                            <h3 className="text-lg font-bold text-slate-800 uppercase tracking-tight">Sedang Memproses Import</h3>
                            <p className="text-sm text-slate-500">
                                Mohon jangan tutup halaman ini. Sistem sedang memasukkan data ke dalam database.
                            </p>
                            <Progress value={shown} className="h-2 rounded-full bg-slate-100" />
                            <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
                                <span>Status: {statusData?.state}</span>
                                <span>{shown}% Selesai</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {step === "result" && (
                <Card className="animate-in fade-in slide-in-from-top-4 rounded-md border-slate-200 shadow-none bg-white overflow-hidden">
                    <CardHeader className="text-center pb-0 pt-10">
                        <div className="mx-auto p-5 bg-emerald-50 rounded-full w-fit mb-6 border border-emerald-100">
                            <CheckCircle2 className="w-12 h-12 text-emerald-600" />
                        </div>
                        <h2 className="text-2xl font-bold text-slate-800 uppercase tracking-tight">Import Selesai!</h2>
                        <p className="text-sm text-slate-500 mt-1 font-medium">Berhasil memproses seluruh baris data ke sistem.</p>
                    </CardHeader>
                    <CardContent className="py-10">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="p-5 bg-slate-50 rounded-md border border-slate-100 text-center transition-all hover:bg-white hover:shadow-sm">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Total</p>
                                <p className="text-3xl font-black text-slate-800">{result?.total}</p>
                            </div>
                            <div className="p-5 bg-emerald-50 rounded-md border border-emerald-100 text-center transition-all hover:bg-emerald-100/50 hover:shadow-sm">
                                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 mb-2">Dibuat</p>
                                <p className="text-3xl font-black text-emerald-700">{result?.created}</p>
                            </div>
                            <div className="p-5 bg-blue-50 rounded-md border border-blue-100 text-center transition-all hover:bg-blue-100/50 hover:shadow-sm">
                                <p className="text-[10px] font-black uppercase tracking-widest text-blue-700 mb-2">Diupdate</p>
                                <p className="text-3xl font-black text-blue-700">{result?.updated}</p>
                            </div>
                            <div className="p-5 bg-amber-50 rounded-md border border-amber-100 text-center transition-all hover:bg-amber-100/50 hover:shadow-sm">
                                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 mb-2">Skipped</p>
                                <p className="text-3xl font-black text-amber-700">{result?.skipped}</p>
                            </div>
                        </div>

                        {result?.warnings && result.warnings.length > 0 && (
                            <div className="mt-8 p-5 bg-amber-50 border border-amber-200 rounded-md">
                                <div className="flex items-center gap-2 mb-4">
                                    <div className="p-1 bg-amber-200/50 rounded-md">
                                        <Info className="w-4 h-4 text-amber-800" />
                                    </div>
                                    <h4 className="text-[11px] font-black text-amber-900 uppercase tracking-widest">Peringatan Sistem ({result.warnings.length})</h4>
                                </div>
                                <div className="space-y-2 max-h-[150px] overflow-auto pr-2 custom-scrollbar">
                                    {result.warnings.map((w, i) => (
                                        <p key={i} className="text-xs text-amber-800 font-medium leading-relaxed">• {w}</p>
                                    ))}
                                </div>
                            </div>
                        )}
                    </CardContent>
                    <CardFooter className="flex justify-center pb-12 pt-4 bg-slate-50/50 border-t border-slate-100">
                        <Button size="lg" className="font-black uppercase tracking-widest px-16 bg-slate-800 hover:bg-slate-900 text-white shadow-none rounded-md transition-all" onClick={() => navigate({ to: "/inventory/fg" })}>
                            Tutup & Kembali
                        </Button>
                    </CardFooter>
                </Card>
            )}
        </div>
    );
}
