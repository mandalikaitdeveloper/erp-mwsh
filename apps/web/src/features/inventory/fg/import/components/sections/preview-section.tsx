import { CheckCircle2, AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ImportMode } from "../../import.schema";

interface PreviewRow {
    code: string;
    name: string;
    gender: string | null;
    category: string | null;
    size: string | number;
    uom: string | null;
    errors: string[];
    warnings: string[];
}

interface PreviewSectionProps {
    data: { total: number; valid: number; invalid: number; rows: PreviewRow[] } | undefined;
    isLoading: boolean;
    mode: ImportMode;
    isPending: boolean;
    canExecute: boolean;
    onChangeMode: (mode: ImportMode) => void;
    onExecute: () => void;
    onBack: () => void;
}

export function PreviewSection({ data, isLoading, mode, isPending, canExecute, onChangeMode, onExecute, onBack }: PreviewSectionProps) {
    return (
        <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                        {data?.total} Baris ditemukan
                    </Badge>
                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                        {data?.valid} Valid
                    </Badge>
                    {data?.invalid && data.invalid > 0 ? (
                        <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full">
                            {data.invalid} Invalid
                        </Badge>
                    ) : null}
                </div>
                <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-md border border-slate-200">
                    <Button
                        variant={mode === "update" ? "default" : "ghost"}
                        size="sm"
                        onClick={() => onChangeMode("update")}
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
                        onClick={() => onChangeMode("skip")}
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
                    {isLoading ? (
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
                                {data?.rows?.map((row, i) => (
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
                <Button variant="ghost" onClick={onBack} className="font-bold text-slate-500 hover:bg-slate-100 rounded-md px-6">
                    Ganti File
                </Button>
                <Button
                    size="lg"
                    className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all"
                    onClick={onExecute}
                    disabled={isPending || !canExecute}
                >
                    Execute Import <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
            </div>
        </div>
    );
}
